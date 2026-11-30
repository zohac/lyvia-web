export interface RecordManualPaymentCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export function buildRecordManualPaymentCall(appointmentId: string): RecordManualPaymentCall {
  return { path: `/provider/appointments/${appointmentId}/manual-payment`, options: { method: 'POST', withAuth: true } }
}

export interface ListAppointmentPaymentsCall {
  path: string
  options: { method: 'GET', withAuth: true }
}

export function buildListAppointmentPaymentsCall(appointmentId: string): ListAppointmentPaymentsCall {
  return { path: `/provider/appointments/${appointmentId}/payments`, options: { method: 'GET', withAuth: true } }
}

export interface CancelManualPaymentCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export function buildCancelManualPaymentCall(paymentId: string): CancelManualPaymentCall {
  return { path: `/provider/payments/${paymentId}/cancel`, options: { method: 'POST', withAuth: true } }
}

export interface RecordManualProgramPaymentCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export function buildRecordManualProgramPaymentCall(): RecordManualProgramPaymentCall {
  return { path: '/provider/payments/program', options: { method: 'POST', withAuth: true } }
}

// Aucun builder pour `GET /provider/pricing/consultations` : les tarifs de
// consultation sont déjà chargés par `useProviderCalendar`
// (`listMyConsultationPricePlans`, `app/features/pricing/services/`), et une
// seconde copie du chemin n'aurait aucun appelant — `phs-2-web` n'ajoute pas de
// route morte pour satisfaire un contrôle de contrat. Le contrôle résout cette
// route depuis son vrai consommateur (`scripts/contract-check-openapi-manual-payments.mjs`).
