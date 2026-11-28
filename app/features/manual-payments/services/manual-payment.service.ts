import { apiFetch } from '../../../services/api/apiFetch'

import type { RecordManualPaymentRequest, RecordManualPaymentResponse } from '../api/manual-payment.contract'
import { buildRecordManualPaymentCall } from '../api/manual-payment.request'

export async function recordManualPayment(
  appointmentId: string,
  body: RecordManualPaymentRequest
): Promise<RecordManualPaymentResponse> {
  const call = buildRecordManualPaymentCall(appointmentId)
  return await apiFetch<RecordManualPaymentResponse>(call.path, {
    method: call.options.method,
    withAuth: call.options.withAuth,
    body
  })
}
