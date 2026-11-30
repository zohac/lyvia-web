import type { PaymentStatus } from './client-payments.contract'

export type ProviderPaymentClient = {
  firstname: string
  lastname: string
  stage: 'lead' | 'active'
}

export type PaymentSource = 'stripe' | 'manual'
export type PaymentMethod = 'bank_transfer' | 'cheque' | 'cash' | null

/**
 * State of the Stripe / hors Stripe filter of the practitioner payments list.
 *
 * `null` means "Toutes": no `source` query parameter is sent at all (see
 * `buildListProviderPaymentsQuery`), never `source=all`.
 */
export type PaymentSourceFilter = PaymentSource | null

export type ProviderPaymentListItem = {
  id: string
  status: PaymentStatus
  amountCents: number
  platformFeeCents: number
  stripeFeeCents: number | null
  // Null while the actual Stripe fee is unknown (HF18): never an exact net computed with a 0 fee.
  // A manual payment always has net = amountCents (fees are zero by constraint).
  netAmountCents: number | null
  currency: string
  receiptUrl: string | null
  createdAt: string
  clientProfileId: string
  client: ProviderPaymentClient
  source: PaymentSource
  method: PaymentMethod
  receivedAt: string | null
  cancelledAt: string | null
}

export type ProviderPaymentsPage = {
  limit: number
  nextCursor: string | null
}

export type ListProviderPaymentsResponse = {
  payments: ProviderPaymentListItem[]
  page: ProviderPaymentsPage
}
