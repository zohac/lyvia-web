import type { ProviderAppointmentListItem } from '../../calendar/api/calendar.contract'
import type { AppointmentPaymentItem } from '../api/manual-payment.contract'
import { setAppointmentPaymentStatus } from './appointment-payment-status'

export interface ApplyManualPaymentCancelledInput {
  /** Liste des séances du calendrier (celle que lit le tiroir). */
  appointments: ProviderAppointmentListItem[]
  /** Séance ouverte dans le tiroir, dont le paiement a été annulé. */
  appointmentId: string
  /** Liste des paiements de cette séance (celle que lit le tiroir). */
  payments: AppointmentPaymentItem[]
  /** `paymentId` de la réponse 200. */
  paymentId: string
  /** `cancelledAt` de la réponse 200. */
  cancelledAt: string
}

export interface ApplyManualPaymentCancelledResult {
  appointmentUpdated: boolean
  paymentUpdated: boolean
}

/**
 * `phs-3-web` — l'annulation d'un paiement manuel (réponse 200) est écrite
 * **localement, en une seule fois**, sans relecture de la page (`AGENTS.md`
 * §11.6) :
 *
 *  1. la séance repasse à `unpaid` — « Enregistrer un paiement » redevient
 *     disponible et la ligne du calendrier repasse à « À payer » ;
 *  2. la ligne de paiement reçoit le `cancelledAt` de la réponse — elle reste
 *     visible, marquée « Annulé le … », et ne propose plus son annulation.
 *
 * Les deux écritures vivaient l'une dans une fonction pure testée, l'autre en
 * ligne dans `calendar.vue` (que le harnais ne monte pas) : la moitié non
 * exécutée pouvait disparaître sans qu'un seul test rougisse. Elles sont ici,
 * et exécutées par `tests/manual-payments/apply-manual-payment-cancelled.test.ts`.
 *
 * Le paiement cherché est celui de la réponse : une ligne d'une autre séance
 * n'est jamais touchée.
 */
export function applyManualPaymentCancelled(
  input: ApplyManualPaymentCancelledInput
): ApplyManualPaymentCancelledResult {
  const appointmentUpdated = setAppointmentPaymentStatus(
    input.appointments,
    input.appointmentId,
    'unpaid'
  )

  const payment = input.payments.find(item => item.id === input.paymentId)
  if (payment) payment.cancelledAt = input.cancelledAt

  return { appointmentUpdated, paymentUpdated: Boolean(payment) }
}
