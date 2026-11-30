import { apiFetch } from '../../../services/api/apiFetch'

import type {
  CancelManualPaymentRequest,
  CancelManualPaymentResponse,
  ListAppointmentPaymentsResponse,
  RecordManualPaymentRequest,
  RecordManualPaymentResponse,
  RecordManualProgramPaymentRequest,
  RecordManualProgramPaymentResponse
} from '../api/manual-payment.contract'
import {
  buildCancelManualPaymentCall,
  buildListAppointmentPaymentsCall,
  buildRecordManualPaymentCall,
  buildRecordManualProgramPaymentCall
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

export async function recordManualProgramPayment(
  body: RecordManualProgramPaymentRequest
): Promise<RecordManualProgramPaymentResponse> {
  const call = buildRecordManualProgramPaymentCall()
  return await apiFetch<RecordManualProgramPaymentResponse>(call.path, {
    method: call.options.method,
    withAuth: call.options.withAuth,
    body
  })
}
