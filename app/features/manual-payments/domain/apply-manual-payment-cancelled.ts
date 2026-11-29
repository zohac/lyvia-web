import type { ProviderAppointmentListItem } from '../../calendar/api/calendar.contract'

/**
 * `phs-3-web` — l'annulation d'un paiement manuel (réponse 200) fait repasser
 * la séance à `unpaid` **localement**, sans relecture complète de la page
 * (AGENTS §11.6). La ligne de paiement, elle, reste visible et marquée
 * annulée dans le tiroir (son `cancelledAt` vient de la réponse).
 *
 * Fonction pure et testée, comme `applyManualPaymentPaid`.
 *
 * @returns `true` si la séance a été trouvée (et marquée impayée).
 */
export function applyManualPaymentCancelled(
  appointments: ProviderAppointmentListItem[],
  appointmentId: string
): boolean {
  const appointment = appointments.find(item => item.id === appointmentId)
  if (!appointment) return false
  appointment.paymentStatus = 'unpaid'
  return true
}
