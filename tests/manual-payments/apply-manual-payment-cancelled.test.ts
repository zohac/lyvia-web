import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { applyManualPaymentCancelled } from '../../app/features/manual-payments/domain/apply-manual-payment-cancelled'
import { consultationAppointment } from './fixtures'

describe('manual-payments — applyManualPaymentCancelled', () => {
  test('marque la séance impayée', () => {
    const appointments = [consultationAppointment({ id: 'a1', paymentStatus: 'paid' })]
    const ok = applyManualPaymentCancelled(appointments, 'a1')
    assert.equal(ok, true)
    assert.equal(appointments[0].paymentStatus, 'unpaid')
  })

  test('renvoie false si la séance est absente', () => {
    const appointments = [consultationAppointment({ id: 'a1', paymentStatus: 'paid' })]
    const ok = applyManualPaymentCancelled(appointments, 'nope')
    assert.equal(ok, false)
    assert.equal(appointments[0].paymentStatus, 'paid')
  })
})
