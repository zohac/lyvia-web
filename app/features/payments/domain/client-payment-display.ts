/**
 * Client-facing formatting of a payment line — one implementation, rendered by
 * `ClientPaymentsPanel`.
 *
 * Why a module (and not inline `Intl` in the panel): a manual payment must show
 * its collection method and **never** a receipt, a cancelled payment must read
 * « Annulé » with its cancellation date and stay out of the totals, and a
 * Stripe payment must keep its receipt link. The panel used to decide all of
 * that inline, so nothing could prove it.
 *
 * Sources of truth reused, never duplicated:
 * - the status label and tone: `getPaymentStatusDisplay` (`payment-display.ts`);
 * - the cancellation marker: `isCancelledPayment` — a cancelled manual payment
 *   keeps `status = 'succeeded'` (`phs-1-api` decision b), `cancelledAt` is the
 *   only signal;
 * - the collection method label: `paymentMethodLabel` (`phs-3-web`);
 * - the currency and the date: `formatCurrency` and `formatPaymentDate`.
 */
import { formatCurrency } from '../../analytics/helpers/format-kpi'
import { formatPaymentDate } from '../../clients/domain/clients'
import { paymentMethodLabel } from '../../manual-payments/api/manual-payment.contract'
import type { ClientPaymentListItem } from '../api/client-payments.contract'
import { isCancelledPayment, resolvePaymentStatusDisplay, type PaymentStatusDisplay } from './payment-display'

export type ClientPaymentReceipt
  = | { kind: 'link', url: string }
    | { kind: 'unavailable' }
    | { kind: 'none' }

export type ClientPaymentLine = {
  id: string
  status: PaymentStatusDisplay
  isCancelled: boolean
  amount: string
  /** Collection method of a manual payment; `null` for Stripe (nothing shown). */
  methodLabel: string | null
  /** Payment date: `receivedAt` when the API provides one, `createdAt` otherwise (both sources). */
  paymentDate: string
  /** Date of the cancellation, when the payment was cancelled. */
  cancelledDate: string | null
  receipt: ClientPaymentReceipt
}

/**
 * Receipt of a payment follows **its source**, not the presence of a URL: a
 * manual payment never gets a link, even if the API some day returned one.
 */
export function resolveClientPaymentReceipt(
  payment: Pick<ClientPaymentListItem, 'source' | 'receiptUrl'>
): ClientPaymentReceipt {
  if (payment.source !== 'stripe') return { kind: 'none' }
  if (payment.receiptUrl) return { kind: 'link', url: payment.receiptUrl }
  return { kind: 'unavailable' }
}

/**
 * Status of the line, delegated to the domain's single resolution (a cancelled
 * payment outranks its status and must never read « Payé »).
 */
export function resolveClientPaymentStatus(
  payment: Pick<ClientPaymentListItem, 'status' | 'cancelledAt'>
): PaymentStatusDisplay {
  return resolvePaymentStatusDisplay(payment)
}

/** Collection method of the line: Stripe shows nothing, a manual payment its mode. */
export function resolveClientPaymentMethodLabel(
  payment: Pick<ClientPaymentListItem, 'source' | 'method'>
): string | null {
  if (payment.source !== 'manual') return null
  return paymentMethodLabel(payment)
}

/** A real cash-in: succeeded and not cancelled. */
export function isClientPaymentCashIn(
  payment: Pick<ClientPaymentListItem, 'status' | 'cancelledAt'>
): boolean {
  return payment.status === 'succeeded' && !payment.cancelledAt
}

export function toClientPaymentLine(payment: ClientPaymentListItem): ClientPaymentLine {
  return {
    id: payment.id,
    status: resolveClientPaymentStatus(payment),
    isCancelled: isCancelledPayment(payment),
    amount: formatCurrency(payment.amountCents),
    methodLabel: resolveClientPaymentMethodLabel(payment),
    paymentDate: formatPaymentDate(payment.receivedAt ?? payment.createdAt),
    cancelledDate: payment.cancelledAt ? formatPaymentDate(payment.cancelledAt) : null,
    receipt: resolveClientPaymentReceipt(payment)
  }
}

export type ClientPaymentsSummary = {
  /** Sum of the real cash-ins — a cancelled line never inflates it. */
  totalLabel: string
  /** Date of the most recent real cash-in, or `null` when there is none. */
  lastPaymentDate: string | null
}

export function summarizeClientPayments(payments: ClientPaymentListItem[]): ClientPaymentsSummary {
  const cashIns = payments.filter(isClientPaymentCashIn)

  const totalCents = cashIns.reduce((sum, payment) => sum + payment.amountCents, 0)
  const totalLabel = formatCurrency(totalCents)

  if (cashIns.length === 0) return { totalLabel, lastPaymentDate: null }

  const mostRecent = cashIns.reduce((latest, payment) => {
    const date = payment.receivedAt ?? payment.createdAt
    return new Date(date).getTime() > new Date(latest).getTime() ? date : latest
  }, cashIns[0]!.receivedAt ?? cashIns[0]!.createdAt)

  return { totalLabel, lastPaymentDate: formatPaymentDate(mostRecent) }
}
