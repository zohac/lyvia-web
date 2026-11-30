import type { ProviderCalendarPaymentStatus } from '../../calendar/api/calendar.contract'

/**
 * `phs-3-web` — la remontée locale d'un paiement manuel à la séance.
 *
 * `applyManualPaymentPaid` (phs-2) et `applyManualPaymentCancelled` (phs-3) ne
 * diffèrent que par le statut visé : la règle « trouver la séance puis écrire
 * son `paymentStatus` » vit ici, une seule fois (`AGENTS.md` §11.6 : une paire
 * quasi identique ne doit pas être relue comme deux histoires indépendantes).
 *
 * Générique (`phs-7-web`) : la fiche cliente remonte elle aussi un paiement
 * manuel, sur `ProviderClientDetailAppointment` — même union de statuts, même
 * règle d'écriture, pas une seconde copie.
 *
 * Mutation sur l'élément de la liste : la liste triée et les vues semaine/mois
 * partagent le même objet, donc la ligne et le tiroir changent sans refetch.
 *
 * @returns `true` si la séance a été trouvée (et son statut écrit).
 */
export function setAppointmentPaymentStatus<
  T extends { id: string, paymentStatus: ProviderCalendarPaymentStatus }
>(
  appointments: T[],
  appointmentId: string,
  status: ProviderCalendarPaymentStatus
): boolean {
  const appointment = appointments.find(item => item.id === appointmentId)
  if (!appointment) return false
  appointment.paymentStatus = status
  return true
}
