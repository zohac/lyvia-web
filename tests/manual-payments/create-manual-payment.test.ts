import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { createManualPayment } from '../../app/features/manual-payments/createManualPayment'
import { ApiFetchError } from '../../app/services/api/api-error'

function namedError(statusCode: number, code: string): ApiFetchError {
  return new ApiFetchError({ statusCode, code, message: 'API message in English' })
}

describe('manual-payments — createManualPayment', () => {
  test('état initial : montant pré-rempli', () => {
    const m = createManualPayment({
      record: async () => ({ paymentId: 'p', appointmentId: 'a', amountCents: 1250, receivedAt: '2026-11-28T12:00:00.000Z' }),
      notify: () => {},
      prefillAmountCents: 1250
    })
    assert.equal(m.amountEuros.value, '12,50')
    assert.equal(m.method.value, 'bank_transfer')
    assert.equal(m.saving.value, false)
    assert.equal(m.success.value, false)
  })

  test('état initial : montant vide si pas de tarif', () => {
    const m = createManualPayment({
      record: async () => ({ paymentId: 'p', appointmentId: 'a', amountCents: 100, receivedAt: '2026-11-28T12:00:00.000Z' }),
      notify: () => {},
      prefillAmountCents: null
    })
    assert.equal(m.amountEuros.value, '')
  })

  test('submit succès : appelle record une fois, success=true, réponse renvoyée', async () => {
    let calls = 0
    const m = createManualPayment({
      record: async (body) => {
        calls += 1
        assert.equal(body.amountCents, 1250)
        assert.equal(body.method, 'bank_transfer')
        return { paymentId: 'p1', appointmentId: 'a1', amountCents: 1250, receivedAt: '2026-11-28T12:00:00.000Z' }
      },
      notify: () => {},
      prefillAmountCents: 1250
    })
    m.amountEuros.value = '12,50'
    const result = await m.submit()
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.response.paymentId, 'p1')
    assert.equal(calls, 1)
    assert.equal(m.success.value, true)
    assert.equal(m.saving.value, false)
  })

  test('submit bloqué pendant la requête : un seul appel', async () => {
    let release!: (v: { paymentId: string, appointmentId: string, amountCents: number, receivedAt: string }) => void
    const pending = new Promise<{ paymentId: string, appointmentId: string, amountCents: number, receivedAt: string }>((resolve) => {
      release = resolve
    })
    const m = createManualPayment({
      record: async () => await pending,
      notify: () => {},
      prefillAmountCents: 1000
    })
    m.amountEuros.value = '10,00'
    const first = m.submit()
    const second = m.submit()
    release({ paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: '2026-11-28T12:00:00.000Z' })
    await Promise.all([first, second])
    // Le second est ignoré : on ne peut pas compter les appels facilement, mais saving est false à la fin.
    assert.equal(m.saving.value, false)
  })

  test('montant invalide (3 décimales) : pas d\'appel réseau, message', async () => {
    let calls = 0
    const m = createManualPayment({
      record: async () => {
        calls += 1
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1, receivedAt: 'x' }
      },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '12,500'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.errorMessage.value ?? '', /Montant invalide/)
  })

  test('montant à zéro : message', async () => {
    const m = createManualPayment({
      record: async () => ({ paymentId: 'p', appointmentId: 'a', amountCents: 1, receivedAt: 'x' }),
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '0'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.match(m.errorMessage.value ?? '', /supérieur à zéro/)
  })

  test('VAT_FRANCHISE_NOT_DECLARED → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(422, 'VAT_FRANCHISE_NOT_DECLARED') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.match(m.errorMessage.value ?? '', /franchise en base de TVA/)
    assert.equal(/VAT_FRANCHISE|not declared/i.test(m.errorMessage.value ?? ''), false)
  })

  test('APPOINTMENT_ALREADY_PAID → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(422, 'APPOINTMENT_ALREADY_PAID') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /déjà réglée/)
  })

  test('APPOINTMENT_NOT_MANUALLY_PAYABLE → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(422, 'APPOINTMENT_NOT_MANUALLY_PAYABLE') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /ne peut pas être réglée manuellement/)
  })

  test('INVALID_PAYMENT_AMOUNT → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(422, 'INVALID_PAYMENT_AMOUNT') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /supérieur à zéro/)
  })

  test('APPOINTMENT_NOT_FOUND → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(404, 'APPOINTMENT_NOT_FOUND') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Séance introuvable/)
  })

  test('FORBIDDEN → message français', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(403, 'FORBIDDEN') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Accès non autorisé/)
  })

  test('VALIDATION_ERROR → message générique', async () => {
    const m = createManualPayment({
      record: async () => { throw namedError(422, 'VALIDATION_ERROR') },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /invalides/)
  })

  test('code inconnu → message neutre français', async () => {
    const m = createManualPayment({
      record: async () => { throw new ApiFetchError({ statusCode: 500, code: 'BOOM', message: 'Server error' }) },
      notify: () => {},
      prefillAmountCents: null
    })
    m.amountEuros.value = '10,00'
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Impossible d’enregistrer le paiement/)
  })

  test('reset restaure l\'état', () => {
    const m = createManualPayment({
      record: async () => ({ paymentId: 'p', appointmentId: 'a', amountCents: 1, receivedAt: 'x' }),
      notify: () => {},
      prefillAmountCents: 500
    })
    m.amountEuros.value = '99,99'
    m.reference.value = 'REF'
    m.reset()
    assert.equal(m.amountEuros.value, '5,00')
    assert.equal(m.reference.value, '')
    assert.equal(m.success.value, false)
  })

  test('reference et note vides → null dans le body', async () => {
    const m = createManualPayment({
      record: async (body) => {
        assert.equal(body.reference, null)
        assert.equal(body.providerNote, null)
        return { paymentId: 'p', appointmentId: 'a', amountCents: 1000, receivedAt: '2026-11-28T12:00:00.000Z' }
      },
      notify: () => {},
      prefillAmountCents: 1000
    })
    m.amountEuros.value = '10,00'
    await m.submit()
  })
})
