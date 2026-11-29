import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { ApiFetchError } from '../../app/services/api/api-error'
import { createCancelManualPayment } from '../../app/features/manual-payments/createCancelManualPayment'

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
})
