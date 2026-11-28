import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { createManualPayment } from '../../app/features/manual-payments/createManualPayment'
import { ApiFetchError } from '../../app/services/api/api-error'

const TODAY = '2026-11-28'

function namedError(statusCode: number, code: string, details?: Record<string, unknown>): ApiFetchError {
  return new ApiFetchError({ statusCode, code, message: 'API message in English', details })
}

function machine(overrides: Partial<Parameters<typeof createManualPayment>[0]> = {}) {
  return createManualPayment({
    record: async () => ({ paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: '2026-11-28T12:00:00.000Z' }),
    notify: () => {},
    prefillAmountCents: null,
    today: () => TODAY,
    ...overrides
  })
}

describe('manual-payments — createManualPayment', () => {
  test('état initial : montant pré-rempli depuis le tarif', () => {
    const m = machine({ prefillAmountCents: 1250 })
    assert.equal(m.amountEuros.value, '12,50')
    assert.equal(m.method.value, 'bank_transfer')
    assert.equal(m.receivedAt.value, TODAY)
    assert.equal(m.saving.value, false)
  })

  test('état initial : montant vide si pas de tarif', () => {
    const m = machine()
    assert.equal(m.amountEuros.value, '')
  })

  test('submit succès : un seul appel, réponse renvoyée, saving retombé', async () => {
    let calls = 0
    const m = machine({
      prefillAmountCents: 1250,
      record: async (body) => {
        calls += 1
        assert.equal(body.amountCents, 1250)
        assert.equal(body.method, 'bank_transfer')
        assert.equal(body.receivedAt, '2026-11-28T12:00:00.000Z')
        return { paymentId: 'p1', appointmentId: 'a1', amountCents: 1250, receivedAt: '2026-11-28T12:00:00.000Z' }
      }
    })
    const result = await m.submit()
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.response.paymentId, 'p1')
    assert.equal(calls, 1)
    assert.equal(m.saving.value, false)
    assert.equal(m.errorMessage.value, null)
  })

  test('second envoi pendant la requête : ignoré, un seul appel réseau', async () => {
    let calls = 0
    let release!: (value: { paymentId: string, appointmentId: string, amountCents: number, receivedAt: string }) => void
    const pending = new Promise<{ paymentId: string, appointmentId: string, amountCents: number, receivedAt: string }>((resolve) => {
      release = resolve
    })
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => {
        calls += 1
        return await pending
      }
    })
    const first = m.submit()
    const second = m.submit()
    release({ paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: TODAY })
    const [firstResult, secondResult] = await Promise.all([first, second])
    assert.equal(calls, 1, 'le second clic ne doit produire aucun second appel')
    assert.equal(firstResult.ok, true)
    assert.equal(secondResult.ok, false)
    assert.equal(m.saving.value, false)
  })

  test('montant invalide (3 décimales) : pas d’appel, message sous le champ', async () => {
    let calls = 0
    const m = machine({
      record: async () => {
        calls += 1
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1, receivedAt: TODAY }
      }
    })
    m.amountEuros.value = '12,500'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.amountCents ?? '', /Montant invalide/)
    assert.equal(m.errorMessage.value, null)
  })

  test('montant vide : pas d’appel, message sous le champ', async () => {
    let calls = 0
    const m = machine({
      record: async () => {
        calls += 1
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1, receivedAt: TODAY }
      }
    })
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.amountCents ?? '', /Montant invalide/)
  })

  test('montant à zéro : message sous le champ', async () => {
    const m = machine()
    m.amountEuros.value = '0'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.match(m.fieldErrors.value.amountCents ?? '', /supérieur à zéro/)
  })

  test('date civile inexistante (2026-02-30) : pas d’appel, message sous le champ', async () => {
    let calls = 0
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => {
        calls += 1
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: TODAY }
      }
    })
    m.receivedAt.value = '2026-02-30'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.receivedAt ?? '', /date d’encaissement valide/)
  })

  test('date d’encaissement dans le futur : refusée sans appel réseau', async () => {
    let calls = 0
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => {
        calls += 1
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: TODAY }
      }
    })
    m.receivedAt.value = '2026-11-29'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.receivedAt ?? '', /ne peut pas être dans le futur/)
  })

  test('VAT_FRANCHISE_NOT_DECLARED → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(422, 'VAT_FRANCHISE_NOT_DECLARED') }
    })
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.match(m.errorMessage.value ?? '', /franchise en base de TVA/)
    assert.equal(/VAT_FRANCHISE|not declared|API message/i.test(m.errorMessage.value ?? ''), false)
  })

  test('APPOINTMENT_ALREADY_PAID → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(422, 'APPOINTMENT_ALREADY_PAID') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /déjà réglée/)
  })

  test('APPOINTMENT_NOT_MANUALLY_PAYABLE → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(422, 'APPOINTMENT_NOT_MANUALLY_PAYABLE') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /ne peut pas être réglée manuellement/)
  })

  test('INVALID_PAYMENT_AMOUNT → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(422, 'INVALID_PAYMENT_AMOUNT') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /supérieur à zéro/)
  })

  test('APPOINTMENT_NOT_FOUND → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(404, 'APPOINTMENT_NOT_FOUND') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Séance introuvable/)
  })

  test('FORBIDDEN → message français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(403, 'FORBIDDEN') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Accès non autorisé/)
  })

  test('VALIDATION_ERROR → message générique français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw namedError(422, 'VALIDATION_ERROR') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /invalides/)
  })

  test('un 422 de class-validator ne fuit pas ses contraintes anglaises sous le champ', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => {
        throw namedError(422, 'VALIDATION_ERROR', {
          validationErrors: [{
            property: 'amountCents',
            constraints: { isInt: 'amountCents must be an integer number' }
          }]
        })
      }
    })
    await m.submit()
    assert.deepEqual(m.fieldErrors.value, {}, 'les messages de l’API ne sont pas des messages de champ du web')
    assert.equal(/must be an integer|amountCents must/i.test(m.errorMessage.value ?? ''), false)
  })

  test('code inconnu (5xx) → message neutre français', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw new ApiFetchError({ statusCode: 500, code: 'BOOM', message: 'Server error' }) }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Impossible d’enregistrer le paiement/)
  })

  test('session expirée (401) → message de reconnexion, pas « réessayer »', async () => {
    const m = machine({
      prefillAmountCents: 1000,
      record: async () => { throw new ApiFetchError({ statusCode: 401, code: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' }) }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /session a expiré/)
  })

  test('un échec notifie UNE fois avec le message affiché ; un succès ne notifie pas', async () => {
    const notices: Array<{ title?: string }> = []
    const failing = machine({
      prefillAmountCents: 1000,
      notify: notice => notices.push(notice),
      record: async () => { throw namedError(422, 'APPOINTMENT_ALREADY_PAID') }
    })
    await failing.submit()
    assert.equal(notices.length, 1)
    assert.equal(notices[0]?.title, failing.errorMessage.value)
    assert.equal(notices[0]?.title, 'Cette séance est déjà réglée.')

    const successful = machine({
      prefillAmountCents: 1000,
      notify: notice => notices.push(notice)
    })
    await successful.submit()
    assert.equal(notices.length, 1, 'un succès ne produit aucun toast d’erreur')
  })

  test('reset restaure le formulaire sans toucher au tarif pré-rempli', () => {
    const m = machine({ prefillAmountCents: 500 })
    m.amountEuros.value = '99,99'
    m.reference.value = 'REF'
    m.providerNote.value = 'note'
    m.fieldErrors.value = { amountCents: 'erreur' }
    m.reset()
    assert.equal(m.amountEuros.value, '5,00')
    assert.equal(m.reference.value, '')
    assert.equal(m.providerNote.value, '')
    assert.deepEqual(m.fieldErrors.value, {})
  })

  test('setPrefill remplit un champ vide puis n’écrase plus une saisie modifiée', () => {
    const m = machine()
    m.setPrefill(6000)
    assert.equal(m.amountEuros.value, '60,00')
    m.amountEuros.value = '45,00'
    m.setPrefill(6000)
    assert.equal(m.amountEuros.value, '45,00', 'une saisie modifiée n’est jamais écrasée')
  })

  test('setPrefill suit le tarif quand la saisie n’a pas été touchée', () => {
    const m = machine({ prefillAmountCents: 6000 })
    assert.equal(m.amountEuros.value, '60,00')
    m.setPrefill(6500)
    assert.equal(m.amountEuros.value, '65,00')
  })

  test('reference et note vides → null dans le body ; saisies → valeurs nettoyées', async () => {
    const bodies: unknown[] = []
    const m = machine({
      prefillAmountCents: 1000,
      record: async (body) => {
        bodies.push(body)
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: TODAY }
      }
    })
    await m.submit()
    m.reference.value = '  VIR-2026-11  '
    m.providerNote.value = '  virement reçu  '
    await m.submit()
    assert.deepEqual(bodies[0], {
      method: 'bank_transfer',
      receivedAt: '2026-11-28T12:00:00.000Z',
      amountCents: 1000,
      reference: null,
      providerNote: null
    })
    assert.deepEqual(bodies[1], {
      method: 'bank_transfer',
      receivedAt: '2026-11-28T12:00:00.000Z',
      amountCents: 1000,
      reference: 'VIR-2026-11',
      providerNote: 'virement reçu'
    })
  })
})
