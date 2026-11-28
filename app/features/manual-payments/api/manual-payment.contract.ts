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
