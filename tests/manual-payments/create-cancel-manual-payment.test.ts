import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { ApiFetchError } from '../../app/services/api/api-error'
import { CANCEL_PAYMENT_REASON_MAX_LENGTH } from '../../app/features/manual-payments/api/manual-payment.contract'
import { createCancelManualPayment } from '../../app/features/manual-payments/createCancelManualPayment'

function failingMachine(error: Error) {
  return createCancelManualPayment({
    cancel: async () => { throw error },
    notify: () => {}
  })
}

describe('manual-payments — createCancelManualPayment', () => {
  test('motif vide : aucun appel réseau', async () => {
    let calls = 0
    const machine = createCancelManualPayment({
      cancel: async () => {
        calls++
        return { paymentId: 'p1', cancelledAt: '2026-11-29T10:00:00.000Z' }
      },
      notify: () => {}
    })
    machine.reason.value = '   '
    const result = await machine.submit('p1')
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(machine.fieldErrors.value.reason ?? '', /obligatoire/)
  })

  test('double clic ignoré (un seul appel)', async () => {
    let calls = 0
    let resolve: (v: { paymentId: string, cancelledAt: string }) => void = () => {}
    const machine = createCancelManualPayment({
      cancel: () => new Promise((r) => {
        resolve = r
        calls++
      }),
      notify: () => {}
    })
    machine.reason.value = 'erreur de saisie'
    const first = machine.submit('p1')
    const second = await machine.submit('p1')
    assert.equal(second.ok, false)
    resolve({ paymentId: 'p1', cancelledAt: '2026-11-29T10:00:00.000Z' })
    const firstResult = await first
    assert.equal(firstResult.ok, true)
    assert.equal(calls, 1)
  })

  test('succès renvoie la réponse 200', async () => {
    const machine = createCancelManualPayment({
      cancel: async () => ({ paymentId: 'p1', cancelledAt: '2026-11-29T10:00:00.000Z' }),
      notify: () => {}
    })
    machine.reason.value = '  erreur de saisie  '
    const result = await machine.submit('p1')
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.response.cancelledAt, '2026-11-29T10:00:00.000Z')
  })

  test('code nommé → message français', async () => {
    const machine = createCancelManualPayment({
      cancel: async () => { throw new ApiFetchError({ code: 'PAYMENT_ALREADY_CANCELLED', message: 'x', statusCode: 422 }) },
      notify: () => {}
    })
    machine.reason.value = 'motif'
    const result = await machine.submit('p1')
    assert.equal(result.ok, false)
    assert.match(machine.errorMessage.value ?? '', /déjà annulé/)
  })

  test('saving repasse à false après erreur', async () => {
    const machine = createCancelManualPayment({
      cancel: async () => { throw new Error('boom') },
      notify: () => {}
    })
    machine.reason.value = 'motif'
    await machine.submit('p1')
    assert.equal(machine.saving.value, false)
  })

  test('chaque code d’erreur nommé a son message français', async () => {
    const cases: Array<[string, RegExp]> = [
      ['PAYMENT_NOT_FOUND', /Paiement introuvable/],
      ['PAYMENT_NOT_CANCELLABLE', /Seul un paiement manuel peut être annulé/],
      ['PAYMENT_ALREADY_CANCELLED', /déjà annulé/],
      ['CANCELLATION_REASON_REQUIRED', /motif d’annulation est obligatoire/],
      ['FORBIDDEN', /Accès non autorisé/],
      ['VALIDATION_ERROR', /informations saisies sont invalides/]
    ]

    for (const [code, pattern] of cases) {
      const machine = failingMachine(new ApiFetchError({ statusCode: 422, code, message: 'API english message' }))
      machine.reason.value = 'motif'
      await machine.submit('p1')
      assert.match(machine.errorMessage.value ?? '', pattern, `message attendu pour ${code}`)
      assert.equal(
        /API english message/.test(machine.errorMessage.value ?? ''),
        false,
        `aucun anglais de l’API ne doit fuir (${code})`
      )
    }
  })

  test('un 401 sans code connu donne le message de session expirée', async () => {
    const machine = failingMachine(new ApiFetchError({
      statusCode: 401,
      code: 'UNKNOWN_ERROR',
      message: 'Unauthorized'
    }))
    machine.reason.value = 'motif'
    await machine.submit('p1')
    assert.match(machine.errorMessage.value ?? '', /session a expiré/)
  })

  test('un motif au-delà de la borne API ne part pas', async () => {
    let calls = 0
    const machine = createCancelManualPayment({
      cancel: async () => {
        calls++
        return { paymentId: 'p1', cancelledAt: '2026-11-29T10:00:00.000Z' }
      },
      notify: () => {}
    })
    machine.reason.value = 'a'.repeat(CANCEL_PAYMENT_REASON_MAX_LENGTH + 1)

    const result = await machine.submit('p1')

    assert.equal(result.ok, false)
    assert.equal(calls, 0, 'aucun appel réseau au-delà de la borne du DTO')
    assert.match(
      machine.fieldErrors.value.reason ?? '',
      new RegExp(String(CANCEL_PAYMENT_REASON_MAX_LENGTH))
    )
  })
})
