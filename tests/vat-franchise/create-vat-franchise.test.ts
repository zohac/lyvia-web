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

  test('load failure with named code notifies', async () => {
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
    assert.match(vat.errorMessage.value ?? '', /Impossible/)
    assert.ok(notifications.some(n => /Impossible de charger/.test(n)))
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
      get: async () => ({ active: false, declaredAt: '2026-11-27T10:00:00.000Z' }),
      declare: async () => {
        throw new ApiFetchError({ statusCode: 409, code: 'VAT_FRANCHISE_ALREADY_DECLARED', message: 'already' })
      },
      revoke: async () => ({ active: false, declaredAt: null }),
      notify: (n) => { if (n.title) notifications.push(n.title) }
    })
    await vat.load()
    await vat.setDeclared(true)
    assert.equal(vat.active.value, false)
    assert.equal(vat.declaredAt.value, '2026-11-27T10:00:00.000Z')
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

  test('setDeclared sets saving during the call', async () => {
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

  test('a second setDeclared while saving is ignored', async () => {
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
})
