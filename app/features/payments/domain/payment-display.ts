import type { PaymentStatus } from '../api/client-payments.contract'
import type { PaymentSource } from '../api/provider-payments.contract'

export type PaymentStatusDisplay = {
  label: string
  tone: 'neutral' | 'success' | 'danger'
}

/**
 * Status shown for a payment line — the ONE resolution every consumer uses
 * (`PaymentLine`, `ProviderPaymentsSection`, the client panel).
 *
 * A cancelled manual payment keeps `status = 'succeeded'` (`phs-1-api`
 * decision b): `cancelledAt` is the only marker, and it outranks the status —
 * a cancelled line must never read « Payé ».
 */
export function resolvePaymentStatusDisplay(payment: {
  status: PaymentStatus
  cancelledAt?: string | null
}): PaymentStatusDisplay {
  if (isCancelledPayment(payment)) return { label: 'Annulé', tone: 'danger' }
  return getPaymentStatusDisplay(payment.status)
}

export function getPaymentStatusDisplay(status: PaymentStatus): PaymentStatusDisplay {
  switch (status) {
    case 'pending':
      return { label: 'En attente', tone: 'neutral' }
    case 'succeeded':
      return { label: 'Payé', tone: 'success' }
    case 'failed':
      return { label: 'Échoué', tone: 'danger' }
  }
}

/**
 * How the "Vous recevez" (net) cell of a payment must read.
 *
 * - `absent`: the payload does not carry the net at all (client-facing listing,
 *   HF18) — the line is not displayed, platform fees stay hidden;
 * - `unknown`: the Stripe fee is not known yet (HF18) — "—", never an exact net
 *   computed with a 0 fee;
 * - `net`: the amount to display;
 * - `cancelled`: the payment was recorded then cancelled. It stays listed (the
 *   practitioner must see it) but it receives nothing, so it is never announced
 *   as a cash-in.
 *
 * A manual payment has fees at 0 by constraint, so its net is its amount —
 * never "—". This lives here, once, so the client sheet (`PaymentLine`) and the
 * finance table (`ProviderPaymentsSection`) cannot disagree about it.
 */
export type PaymentNetDisplay
  = | { kind: 'absent' }
    | { kind: 'unknown' }
    | { kind: 'net', cents: number }
    | { kind: 'cancelled' }

export function resolvePaymentNetDisplay(payment: {
  amountCents: number
  netAmountCents?: number | null
  source?: PaymentSource
  cancelledAt?: string | null
}): PaymentNetDisplay {
  if (payment.cancelledAt) return { kind: 'cancelled' }
  if (payment.source === 'manual') {
    return { kind: 'net', cents: payment.netAmountCents ?? payment.amountCents }
  }
  if (payment.netAmountCents === undefined) return { kind: 'absent' }
  if (payment.netAmountCents === null) return { kind: 'unknown' }
  return { kind: 'net', cents: payment.netAmountCents }
}

/** True when the payment was recorded then cancelled (status stays `succeeded`). */
export function isCancelledPayment(payment: { cancelledAt?: string | null }): boolean {
  return Boolean(payment.cancelledAt)
}
