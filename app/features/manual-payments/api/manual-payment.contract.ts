// Miroir du contrat API `RecordManualConsultationPaymentDto` /
// `RecordManualConsultationPaymentResponseDto` (openapi.yaml). Vérifié par
// `scripts/contract-check-openapi-manual-payments.mjs` : les membres de
// `RecordManualPaymentRequest` / `RecordManualPaymentResponse` sont comparés aux
// champs du DTO (présence, champs requis, nullabilité des champs facultatifs) et
// les clés de `MANUAL_PAYMENT_METHOD_LABELS` à l'énumération `method`.

export type ManualPaymentMethod = 'bank_transfer' | 'cheque' | 'cash'

export type RecordManualPaymentRequest = {
  method: ManualPaymentMethod
  receivedAt: string // ISO 8601 UTC
  amountCents: number
  reference?: string | null
  providerNote?: string | null
}

export type RecordManualPaymentResponse = {
  paymentId: string
  appointmentId: string
  amountCents: number
  receivedAt: string
}

export const MANUAL_PAYMENT_METHOD_LABELS: Record<ManualPaymentMethod, string> = {
  bank_transfer: 'Virement',
  cheque: 'Chèque',
  cash: 'Espèces'
}

// --- Annulation d'un paiement manuel (phs-3-web) -----------------------------

export type CancelManualPaymentRequest = {
  reason: string
}

export type CancelManualPaymentResponse = {
  paymentId: string
  cancelledAt: string
}

// --- Lecture des paiements d'une séance (phs-3-web) --------------------------

export type AppointmentPaymentSource = 'stripe' | 'manual'

/** Mode d'encaissement d'un paiement manuel ; `null` pour un paiement Stripe. */
export type AppointmentPaymentMethod = ManualPaymentMethod | null

export type AppointmentPaymentItem = {
  id: string
  source: AppointmentPaymentSource
  method: AppointmentPaymentMethod
  amountCents: number
  receivedAt: string | null
  cancelledAt: string | null
  status: 'pending' | 'succeeded' | 'failed'
}

export type ListAppointmentPaymentsResponse = {
  payments: AppointmentPaymentItem[]
}
