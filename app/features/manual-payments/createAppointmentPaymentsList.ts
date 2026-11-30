import { ref } from 'vue'

import type { AppointmentPaymentItem, ListAppointmentPaymentsResponse } from './api/manual-payment.contract'

export interface CreateAppointmentPaymentsListDependencies {
  list: (appointmentId: string) => Promise<ListAppointmentPaymentsResponse>
  /** Message affiché quand la lecture échoue. Jamais un texte de l'API. */
  errorMessage?: string
}

const DEFAULT_ERROR_MESSAGE = 'Impossible de charger les paiements.'

/**
 * `phs-3-web` — liste des paiements de la séance ouverte dans le tiroir.
 *
 * Deux règles, chacune née d'un défaut réel :
 *
 *  1. **Propriété de la réponse.** Une réponse tardive pour une séance déjà
 *     refermée ne doit pas s'afficher sous la séance ouverte : le tiroir
 *     montrerait les lignes d'une autre séance, et « Annuler le paiement »
 *     pointerait le paiement d'une autre séance. Le compteur de requêtes donne
 *     la liste à la DERNIÈRE sélection (même garde que `createContentsList`,
 *     `AGENTS.md` §11.6).
 *  2. **Un échec n'est pas une absence.** Une lecture qui échoue (401, 404,
 *     réseau) vidait la liste, et le tiroir affirmait « Aucun paiement
 *     enregistré. » — la praticienne pouvait croire que son paiement n'avait
 *     jamais été noté et le saisir une seconde fois. L'échec a son propre
 *     message.
 *
 * Fonction pure et testée (`tests/manual-payments/create-appointment-payments-list.test.ts`) :
 * aucun test ne monte `app/pages/provider/calendar.vue`.
 */
export function createAppointmentPaymentsList(deps: CreateAppointmentPaymentsListDependencies) {
  const payments = ref<AppointmentPaymentItem[]>([])
  const loading = ref(false)
  const errorMessage = ref<string | null>(null)

  let requestToken = 0

  async function load(appointmentId: string): Promise<void> {
    const token = ++requestToken
    loading.value = true
    errorMessage.value = null

    try {
      const response = await deps.list(appointmentId)
      // Une réponse qui n'appartient plus à la sélection courante est ignorée :
      // elle ne remplace ni la liste, ni l'état de chargement.
      if (token !== requestToken) return
      payments.value = response.payments
    } catch {
      if (token !== requestToken) return
      payments.value = []
      errorMessage.value = deps.errorMessage ?? DEFAULT_ERROR_MESSAGE
    } finally {
      if (token === requestToken) loading.value = false
    }
  }

  return {
    payments,
    loading,
    errorMessage,
    load
  }
}
