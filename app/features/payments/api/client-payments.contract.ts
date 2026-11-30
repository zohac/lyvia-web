import type { PaymentMethod, PaymentSource } from './provider-payments.contract'

export type PaymentStatus = 'pending' | 'succeeded' | 'failed'

/**
 * Miroir de `ClientPaymentListItemDto` / `GetPaymentDetailResponseDto`
 * (`phs-6-api`, `phs-6-web`). Les quatre champs hors Stripe sont **requis** au
 * contrat : `source`, `method` (null pour Stripe), `receivedAt` (date
 * d'encaissement d'un paiement manuel, null pour Stripe) et `cancelledAt`
 * (seul marqueur d'une annulation — le statut reste `succeeded`).
 *
 * Vérifié par `scripts/contract-check-openapi-client-payments.mjs` : renommer
 * un de ces champs côté API, ou ajouter un champ privé au DTO, fait sortir le
 * contrôle en 1.
 */
export type ClientPaymentListItem = {
  id: string
  status: PaymentStatus
  amountCents: number
  currency: string
  receiptUrl: string | null
  createdAt: string
  source: PaymentSource
  method: PaymentMethod
  receivedAt: string | null
  cancelledAt: string | null
}

export type ClientPaymentsPage = {
  limit: number
  nextCursor: string | null
}

export type ListClientPaymentsResponse = {
  payments: ClientPaymentListItem[]
  page: ClientPaymentsPage
}
