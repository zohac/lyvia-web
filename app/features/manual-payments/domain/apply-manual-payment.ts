import type { ProviderAppointmentListItem } from '../../calendar/api/calendar.contract'
import { setAppointmentPaymentStatus } from './appointment-payment-status'

/**
 * `phs-2-web` — un paiement manuel enregistré (réponse 200) marque la séance
 * `paid` **localement** : aucune relecture complète de la page après succès
 * (`AGENTS.md` §11.6, « Un succès de mutation ne se lit pas dans la relecture »).
 *
 * La mutation porte sur l'élément trouvé dans le tableau de la liste. Les vues
 * semaine/mois, le tiroir et les filtres lisent le **même objet** (la liste
 * triée et la liste filtrée sont des `slice()`/`filter()` de cette liste, pas
 * des copies), donc la ligne passe à « Payé » sans refetch. L'écriture
 * elle-même vit dans `setAppointmentPaymentStatus`, partagée avec l'annulation.
 *
 * Fonction pure et testée (`tests/manual-payments/apply-manual-payment.test.ts`)
 * précisément parce qu'aucun test ne monte `app/pages/provider/calendar.vue` :
 * la remontée à la liste doit être EXÉCUTÉE par un test, pas seulement lue.
 *
 * @returns `true` si la séance a été trouvée (et marquée payée).
 */
export function applyManualPaymentPaid(
  appointments: ProviderAppointmentListItem[],
  appointmentId: string
): boolean {
  return setAppointmentPaymentStatus(appointments, appointmentId, 'paid')
}
