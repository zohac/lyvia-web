import { apiFetch } from '../../../services/api/apiFetch'

import type {
  AppointmentPaymentItem,
  CancelManualPaymentRequest,
  CancelManualPaymentResponse,
  ListAppointmentPaymentsResponse,
  RecordManualPaymentRequest,
  RecordManualPaymentResponse
} from '../api/manual-payment.contract'
import {
  buildCancelManualPaymentCall,
  buildListAppointmentPaymentsCall,
  buildRecordManualPaymentCall
} from '../api/manual-payment.request'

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

export async function listAppointmentPayments(
  appointmentId: string
): Promise<ListAppointmentPaymentsResponse> {
  const call = buildListAppointmentPaymentsCall(appointmentId)
  return await apiFetch<ListAppointmentPaymentsResponse>(call.path, {
    method: call.options.method,
    withAuth: call.options.withAuth
  })
}

export async function cancelManualPayment(
  paymentId: string,
  body: CancelManualPaymentRequest
): Promise<CancelManualPaymentResponse> {
  const call = buildCancelManualPaymentCall(paymentId)
  return await apiFetch<CancelManualPaymentResponse>(call.path, {
    method: call.options.method,
    withAuth: call.options.withAuth,
    body
  })
}

// Re-export pour le typage des composants.
export type { AppointmentPaymentItem }
