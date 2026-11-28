export interface RecordManualPaymentCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export interface ListConsultationPricePlansCall {
  path: string
  options: { method: 'GET', withAuth: true }
}

export function buildRecordManualPaymentCall(appointmentId: string): RecordManualPaymentCall {
  return { path: `/provider/appointments/${appointmentId}/manual-payment`, options: { method: 'POST', withAuth: true } }
}

export function buildListConsultationPricePlansCall(): ListConsultationPricePlansCall {
  return { path: '/provider/pricing/consultations', options: { method: 'GET', withAuth: true } }
}
