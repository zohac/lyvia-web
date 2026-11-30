/**
 * Preview of the client payments shown on the dashboard (`pages/client/dashboard.vue`).
 *
 * The dashboard used to apply its own rule — `status === 'succeeded'` — so a
 * cancelled payment counted as money received, its dot read green and its date
 * came from `createdAt`. That is the "second machine" of AGENTS §11.6: the
 * panel and the dashboard must share one resolution.
 *
 * Everything here is pure and reused from the existing domain:
 * - a real cash-in is `isClientPaymentCashIn` (succeeded **and** not cancelled);
 * - the dot tone comes from `resolvePaymentStatusDisplay` (`cancelledAt`
 *   outranks `status`);
 * - dates and amounts come from `formatPaymentDate` / `formatCurrency`.
 */
import { formatCurrency } from '../../analytics/helpers/format-kpi'
import { formatPaymentDate } from '../../clients/domain/clients'
import type { ClientPaymentListItem } from '../api/client-payments.contract'
import { isClientPaymentCashIn, resolveClientPaymentStatus } from './client-payment-display'
import { isCancelledPayment, type PaymentStatusDisplay } from './payment-display'

export type ClientPaymentPreviewLine = {
  id: string
  /** Collection date of a manual payment, creation date of a Stripe one. */
  date: string
  amount: string
  /** Dot tone of the line; a cancelled payment is never `success`. */
  tone: PaymentStatusDisplay['tone']
  cancelled: boolean
}

export function toClientPaymentPreviewLine(payment: ClientPaymentListItem): ClientPaymentPreviewLine {
  const status = resolveClientPaymentStatus(payment)
  return {
    id: payment.id,
    date: formatPaymentDate(payment.receivedAt ?? payment.createdAt),
    amount: formatCurrency(payment.amountCents),
    tone: status.tone,
    cancelled: isCancelledPayment(payment)
  }
}

export function toClientPaymentPreviewLines(payments: ClientPaymentListItem[]): ClientPaymentPreviewLine[] {
  return payments.map(toClientPaymentPreviewLine)
}

export type ClientPaymentsSummaryInput = {
  pending: boolean
  errorMessage: string | null
  payments: ClientPaymentListItem[]
}

/** Summary label of the « Paiements » block, counting real cash-ins only. */
export function resolveClientPaymentsSummaryLabel(input: ClientPaymentsSummaryInput): string {
  if (input.pending) return 'Chargement...'
  if (input.errorMessage) return 'Erreur'
  if (input.payments.length === 0) return 'Aucun paiement'

  const cashIns = input.payments.filter(isClientPaymentCashIn)
  if (cashIns.length === 0) return 'Aucun paiement effectué'

  const total = cashIns.reduce((sum, payment) => sum + payment.amountCents, 0)
  return `${cashIns.length} paiement${cashIns.length > 1 ? 's' : ''} · ${formatCurrency(total)}`
}
