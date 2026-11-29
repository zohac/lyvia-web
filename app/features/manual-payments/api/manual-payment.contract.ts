// Miroir du contrat API (openapi.yaml) : `RecordManualConsultationPaymentDto` /
// `RecordManualConsultationPaymentResponseDto`, `CancelManualPaymentDto` /
// `CancelManualPaymentResponseDto`, `ListAppointmentPaymentsResponseDto` /
// `AppointmentPaymentItemDto`. Vérifié par
// `scripts/contract-check-openapi-manual-payments.mjs` : les membres des types
// écrits et lus sont comparés aux champs des DTO (présence, champs requis,
// nullabilité des champs facultatifs, bornes), les clés de
// `MANUAL_PAYMENT_METHOD_LABELS` et les littéraux de `source`/`status` à leurs
// énumérations.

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

// --- Paiement manuel d'un programme (phs-5-web) ------------------------------

export type RecordManualProgramPaymentRequest = {
  programId: string
  clientProfileId: string
  method: ManualPaymentMethod
  receivedAt: string // ISO 8601 UTC
  amountCents: number
  reference?: string | null
  providerNote?: string | null
}

export type RecordManualProgramPaymentResponse = {
  paymentId: string
  programSubscriptionId: string
  amountCents: number
  receivedAt: string
}

export const MANUAL_PAYMENT_METHOD_LABELS: Record<ManualPaymentMethod, string> = {
  bank_transfer: 'Virement',
  cheque: 'Chèque',
  cash: 'Espèces'
}

// --- Annulation d'un paiement manuel (phs-3-web) -----------------------------

/**
 * Longueur maximale du motif, **une seule source** : le DTO API
 * (`CancelManualPaymentDto.reason.maxLength`), le champ de saisie et la
 * validation de la machine la lisent ici. Le script de contrat vérifie que
 * cette constante vaut bien la borne du DTO.
 */
export const CANCEL_PAYMENT_REASON_MAX_LENGTH = 500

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

/**
 * Libellé d'un paiement dans le tiroir et dans la confirmation d'annulation.
 *
 * **Une seule implémentation** : le tiroir et le modal lisaient chacun leur
 * copie, avec deux replis qui se contredisaient (le modal nommait « Espèces »
 * un mode nul ou inconnu, le tiroir « Hors Stripe »).
 */
export function paymentMethodLabel(
  payment: { source?: 'stripe' | 'manual' | null, method?: ManualPaymentMethod | null }
): string {
  if (payment.source === 'stripe') return 'Stripe'
  return payment.method ? MANUAL_PAYMENT_METHOD_LABELS[payment.method] : 'Hors Stripe'
}
