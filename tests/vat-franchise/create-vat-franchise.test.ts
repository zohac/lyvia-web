import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

import { createVatFranchise } from '../../app/features/vat-franchise/createVatFranchise'
import { ApiFetchError } from '../../app/services/api/api-error'

describe('createVatFranchise', () => {
  test('load reads the initial state', async () => {
    const vat = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    assert.equal(vat.active.value, true)
    assert.equal(vat.declaredAt.value, '2026-11-28T10:00:00.000Z')
    assert.equal(vat.loading.value, false)
  })

  test('load failure sets errorMessage', async () => {
    const vat = createVatFranchise({
      get: async () => { throw new Error('boom') },
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    assert.match(vat.errorMessage.value ?? '', /Impossible/)
  })

  test('une lecture en échec ne double pas le message d’un toast', async () => {
    // Règle : la lecture échouée remplace toute la surface, le message en ligne
    // suffit. Un toast y ajouterait la même phrase une deuxième fois.
    const notifications: string[] = []
    const vat = createVatFranchise({
      get: async () => {
        throw new ApiFetchError({ statusCode: 404, code: 'PROVIDER_PROFILE_NOT_FOUND', message: 'not found' })
      },
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: (n) => { if (n.title) notifications.push(n.title) }
    })
    await vat.load()
    assert.equal(notifications.length, 0)
  })

  test('declare success persists server value', async () => {
    const vat = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    await vat.setDeclared(true)
    assert.equal(vat.active.value, true)
    assert.equal(vat.declaredAt.value, '2026-11-28T10:00:00.000Z')
    assert.equal(vat.saving.value, false)
  })

  test('revoke success persists server value', async () => {
    const vat = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    await vat.setDeclared(false)
    assert.equal(vat.active.value, false)
    assert.equal(vat.declaredAt.value, null)
    assert.equal(vat.saving.value, false)
  })

  test('declare failure rolls back and notifies with named code', async () => {
    const notifications: string[] = []
    const vat = createVatFranchise({
      // État réel de l'API pour « non déclarée » : `declaredAt` vaut `null`
      // (`TypeOrmVatFranchiseService.getState`). Une date sur `active: false`
      // n'existe pas et ne prouverait rien.
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => {
        throw new ApiFetchError({ statusCode: 409, code: 'VAT_FRANCHISE_ALREADY_DECLARED', message: 'already' })
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: (n) => { if (n.title) notifications.push(n.title) }
    })
    await vat.load()
    await vat.setDeclared(true)
    assert.equal(vat.active.value, false)
    assert.equal(vat.declaredAt.value, null)
    assert.ok(notifications.some(n => /déjà déclaré/.test(n)))
    assert.match(vat.errorMessage.value ?? '', /déjà déclaré/)
  })

  test('revoke failure rolls back and notifies', async () => {
    const notifications: string[] = []
    const vat = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      revoke: async () => {
        throw new ApiFetchError({ statusCode: 409, code: 'VAT_FRANCHISE_NOT_DECLARED', message: 'not' })
      },
      notify: (n) => { if (n.title) notifications.push(n.title) }
    })
    await vat.load()
    await vat.setDeclared(false)
    assert.equal(vat.active.value, true)
    assert.equal(vat.declaredAt.value, '2026-11-28T10:00:00.000Z')
    assert.ok(notifications.some(n => /Aucune déclaration/.test(n)))
  })

  test('setDeclared sets saving during the call', { timeout: 5000 }, async () => {
    let resolveFn!: (v: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((res) => {
      resolveFn = res
    })
    const vat = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => pending,
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    const declaring = vat.setDeclared(true)
    assert.equal(vat.saving.value, true)
    resolveFn({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })
    await declaring
    assert.equal(vat.saving.value, false)
  })

  test('a second setDeclared while saving is ignored', { timeout: 5000 }, async () => {
    let calls = 0
    let resolveFn!: (v: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((res) => {
      resolveFn = res
    })
    const vat = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => {
        calls += 1
        return await pending
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()

    const first = vat.setDeclared(true)
    const second = vat.setDeclared(false)
    resolveFn({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })
    await Promise.all([first, second])

    assert.equal(calls, 1)
    assert.equal(vat.active.value, true)
  })

  test('un toggle inchangé ne produit aucun appel', async () => {
    let declares = 0
    let revokes = 0
    const vat = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => {
        declares += 1
        return { active: true, declaredAt: null }
      },
      revoke: async () => {
        revokes += 1
        return { active: false, declaredAt: null }
      },
      notify: () => {}
    })
    await vat.load()

    await vat.setDeclared(true)

    assert.equal(declares, 0, 'cocher une case déjà cochée n’appelle rien')
    assert.equal(revokes, 0)
    assert.equal(vat.active.value, true)
  })

  test('load est refusé pendant une mutation en vol', { timeout: 5000 }, async () => {
    let gets = 0
    let release!: (value: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((resolve) => {
      release = resolve
    })
    const vat = createVatFranchise({
      get: async () => {
        gets += 1
        return { active: false, declaredAt: null }
      },
      declare: async () => await pending,
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    const declaring = vat.setDeclared(true)

    await vat.load()

    assert.equal(gets, 1, 'la relecture attend que la mutation soit finie')
    assert.equal(vat.saving.value, true)
    release({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })
    await declaring
  })

  test('un second load pendant une lecture en vol est ignoré', { timeout: 5000 }, async () => {
    let gets = 0
    let release!: (value: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((resolve) => {
      release = resolve
    })
    const vat = createVatFranchise({
      get: async () => {
        gets += 1
        return await pending
      },
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })

    const first = vat.load()
    const second = vat.load()
    release({ active: false, declaredAt: null })
    await Promise.all([first, second])

    assert.equal(gets, 1, 'un double clic sur « Réessayer » ne lance qu’une lecture')
  })

  test('setDeclared est refusé pendant la lecture initiale', async () => {
    let declares = 0
    const vat = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => {
        declares += 1
        return { active: true, declaredAt: null }
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    // `load()` n'a pas encore été appelée : `loading` vaut `true` au départ,
    // donc aucune valeur optimiste ne peut être écrasée par la première lecture.
    assert.equal(vat.loading.value, true)
    await vat.setDeclared(true)
    assert.equal(declares, 0)
    assert.equal(vat.active.value, false)
  })

  test('loading est vrai pendant la lecture et stateLoaded ne l’est qu’après un succès', { timeout: 5000 }, async () => {
    let release!: (value: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((resolve) => {
      release = resolve
    })
    const vat = createVatFranchise({
      get: async () => await pending,
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    assert.equal(vat.stateLoaded.value, false)
    const reading = vat.load()
    assert.equal(vat.loading.value, true)
    release({ active: false, declaredAt: null })
    await reading
    assert.equal(vat.loading.value, false)
    assert.equal(vat.stateLoaded.value, true)
  })

  test('un 404 à la déclaration dit « Profil praticienne introuvable »', async () => {
    const vat = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => {
        throw new ApiFetchError({ statusCode: 404, code: 'PROVIDER_PROFILE_NOT_FOUND', message: 'not found' })
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await vat.load()
    await vat.setDeclared(true)
    assert.equal(vat.errorMessage.value, 'Profil praticienne introuvable.')
  })

  test('un code inconnu retombe sur le message du geste, jamais sur l’anglais de l’API', async () => {
    const declaring = createVatFranchise({
      get: async () => ({ active: false, declaredAt: null }),
      declare: async () => {
        throw new ApiFetchError({ statusCode: 500, code: 'UNKNOWN_ERROR', message: 'Internal Server Error' })
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })
    await declaring.load()
    await declaring.setDeclared(true)
    assert.equal(declaring.errorMessage.value, 'Impossible d’enregistrer la déclaration. Veuillez réessayer.')

    const revoking = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => {
        throw new ApiFetchError({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal Server Error' })
      },
      notify: () => {}
    })
    await revoking.load()
    await revoking.setDeclared(false)
    assert.equal(revoking.errorMessage.value, 'Impossible de retirer la déclaration. Veuillez réessayer.')
  })

  test('une lecture nommée garde son message et laisse l’état inconnu', async () => {
    const notifications: string[] = []
    const vat = createVatFranchise({
      get: async () => {
        throw new ApiFetchError({ statusCode: 404, code: 'PROVIDER_PROFILE_NOT_FOUND', message: 'not found' })
      },
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: (n) => { if (n.title) notifications.push(n.title) }
    })

    await vat.load()

    assert.equal(vat.errorMessage.value, 'Profil praticienne introuvable.')
    assert.equal(vat.stateLoaded.value, false, 'l’état reste inconnu : la page ne rend pas la case')
    assert.equal(vat.loading.value, false)
  })

  test('une lecture en panne réseau donne le message de lecture, sans anglais', async () => {
    const vat = createVatFranchise({
      get: async () => { throw new Error('offline') },
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: () => {}
    })

    await vat.load()

    assert.equal(vat.errorMessage.value, 'Impossible de charger l’état de la déclaration. Veuillez réessayer.')
    assert.equal(vat.stateLoaded.value, false)
  })

  test('après un succès, stateLoaded reste vrai même si une mutation échoue', async () => {
    const vat = createVatFranchise({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      declare: async () => ({ active: true, declaredAt: null }),
      revoke: async () => {
        throw new ApiFetchError({ statusCode: 409, code: 'VAT_FRANCHISE_NOT_DECLARED', message: 'not' })
      },
      notify: () => {}
    })
    await vat.load()
    await vat.setDeclared(false)

    assert.equal(vat.stateLoaded.value, true, 'la carte ne doit pas disparaître sur un 409')
    assert.equal(vat.active.value, true)
    assert.equal(vat.declaredAt.value, '2026-11-28T10:00:00.000Z')
  })
})
