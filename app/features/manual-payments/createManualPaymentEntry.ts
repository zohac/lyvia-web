import { ref } from 'vue'

import type {
  ListProviderClientsResponse,
  ProviderClientDetailProfile,
  ProviderClientDetailResponse,
  ProviderClientListItem
} from '../clients/api/clients.contract'
import { mapProviderClientDetailErrorToMessage, mapProviderClientsErrorToMessage } from '../clients/api/clients-error'
import {
  selectUnpaidConsultations,
  toManualPaymentAppointment,
  type ManualPaymentAppointment
} from './domain/unpaid-consultations'

export type ManualPaymentEntryStep = 'client' | 'consultation'

export interface CreateManualPaymentEntryDependencies {
  searchClients: (query: string) => Promise<ListProviderClientsResponse>
  loadClient: (clientProfileId: string) => Promise<ProviderClientDetailResponse>
  /** Délai de recherche avant l'appel serveur, en ms. `0` en test. */
  searchDelayMs?: number
  /**
   * Planification d'un rappel différé. Injecté pour que les tests n'aient
   * **aucun timer** à attendre : ils passent une fonction qui exécute tout de
   * suite, ou qui capture le rappel pour le déclencher à la demande.
   */
  schedule?: (callback: () => void, delayMs: number) => unknown
  /** Annulation du rappel rendu par `schedule`. */
  cancelSchedule?: (handle: unknown) => void
}

const DEFAULT_SEARCH_DELAY_MS = 350

/**
 * `phs-7-web` (Finance) — la machine du parcours « choisir une cliente, puis
 * une consultation impayée, puis la modale de paiement ».
 *
 * Trois règles, chacune née d'un défaut réel :
 *
 *  1. **Dernière requête gagnante.** Une recherche de cliente qui répond après
 *     une saisie plus récente ne doit pas remplacer la liste : le jeton de
 *     requête donne la liste à la DERNIÈRE saisie (même garde que
 *     `createAppointmentPaymentsList`).
 *  2. **Aucune consultation payable n'est un état, pas une erreur.** La
 *     praticienne lit « Aucune consultation impayée à encaisser » et revient au
 *     choix de la cliente — la modale ne s'ouvre pas sur une liste vide.
 *  3. **La liste vient du serveur.** Le parcours Finance ne filtre pas des
 *     clientes déjà chargées ailleurs : il interroge `GET /provider/clients`
 *     avec `q`, comme la page Clientes.
 *
 * Fonction pure et testée (`tests/manual-payments/create-manual-payment-entry.test.ts`) :
 * aucun test ne monte `app/pages/provider/finance.vue`.
 */
export function createManualPaymentEntry(deps: CreateManualPaymentEntryDependencies) {
  const schedule = deps.schedule ?? ((callback: () => void, delayMs: number) => setTimeout(callback, delayMs))
  const cancelSchedule = deps.cancelSchedule ?? ((handle: unknown) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>)
  })
  const searchDelayMs = deps.searchDelayMs ?? DEFAULT_SEARCH_DELAY_MS

  const step = ref<ManualPaymentEntryStep>('client')
  const clientQuery = ref('')
  const clients = ref<ProviderClientListItem[]>([])
  const clientsPending = ref(false)
  const clientsErrorMessage = ref<string | null>(null)

  const selectedClient = ref<ProviderClientDetailProfile | null>(null)
  const consultations = ref<ManualPaymentAppointment[]>([])
  const consultationsPending = ref(false)
  const consultationsErrorMessage = ref<string | null>(null)
  const noUnpaidMessage = ref<string | null>(null)

  const selectedConsultation = ref<ManualPaymentAppointment | null>(null)
  const paymentOpen = ref(false)

  let searchToken = 0
  let clientToken = 0
  let pendingSearch: unknown = null
  let hasPendingSearch = false

  function clearSearchTimeout(): void {
    if (!hasPendingSearch) return
    cancelSchedule(pendingSearch)
    pendingSearch = null
    hasPendingSearch = false
  }

  async function searchClients(): Promise<void> {
    // Un clic sur « Rechercher » ne doit pas laisser un rappel de frappe partir
    // juste après : la même recherche partirait deux fois.
    clearSearchTimeout()
    const token = ++searchToken
    const query = clientQuery.value.trim()
    clientsPending.value = true
    clientsErrorMessage.value = null

    try {
      const response = await deps.searchClients(query)
      if (token !== searchToken) return
      clients.value = response.items
    } catch (err: unknown) {
      if (token !== searchToken) return
      clients.value = []
      clientsErrorMessage.value = mapProviderClientsErrorToMessage(err)
    } finally {
      if (token === searchToken) clientsPending.value = false
    }
  }

  /**
   * Saisie : la recherche part après le délai. Le rappel est planifié par la
   * dépendance injectée, donc un test n'attend jamais un vrai timer.
   */
  function setClientQuery(value: string): void {
    clientQuery.value = value
    // Une seule recherche en attente : chaque frappe annule la précédente, sinon
    // « Dupont » enverrait six requêtes identiques.
    clearSearchTimeout()
    pendingSearch = schedule(() => {
      cancelSchedule(pendingSearch)
      pendingSearch = null
      hasPendingSearch = false
      void searchClients()
    }, searchDelayMs)
    hasPendingSearch = true
  }

  async function openClient(client: ProviderClientListItem): Promise<void> {
    const token = ++clientToken
    consultationsPending.value = true
    consultationsErrorMessage.value = null
    noUnpaidMessage.value = null

    try {
      const detail = await deps.loadClient(client.clientProfileId)
      if (token !== clientToken) return

      const unpaid = selectUnpaidConsultations(detail.appointments)
        .map(appointment => toManualPaymentAppointment(appointment, detail.client))

      selectedClient.value = detail.client
      consultations.value = unpaid

      if (unpaid.length === 0) {
        step.value = 'client'
        noUnpaidMessage.value = 'Aucune consultation impayée à encaisser.'
        return
      }

      step.value = 'consultation'
    } catch (err: unknown) {
      if (token !== clientToken) return
      consultations.value = []
      consultationsErrorMessage.value = mapProviderClientDetailErrorToMessage(err)
    } finally {
      if (token === clientToken) consultationsPending.value = false
    }
  }

  function backToClients(): void {
    clearSearchTimeout()
    clientToken += 1
    step.value = 'client'
    selectedClient.value = null
    consultations.value = []
    consultationsPending.value = false
    consultationsErrorMessage.value = null
    noUnpaidMessage.value = null
    selectedConsultation.value = null
    paymentOpen.value = false
  }

  function openPayment(consultation: ManualPaymentAppointment): void {
    selectedConsultation.value = consultation
    paymentOpen.value = true
  }

  function closePayment(): void {
    paymentOpen.value = false
    selectedConsultation.value = null
  }

  /**
   * Succès lu sur la réponse 200 de la modale : la ligne disparaît localement,
   * sans relecture. S'il ne reste plus rien à encaisser, on revient au choix de
   * la cliente plutôt que d'afficher une liste vide.
   */
  function markCollected(appointmentId: string): void {
    consultations.value = consultations.value.filter(consultation => consultation.id !== appointmentId)
    closePayment()
    if (consultations.value.length === 0) {
      step.value = 'client'
      noUnpaidMessage.value = 'Aucune consultation impayée à encaisser.'
    }
  }

  function reset(): void {
    searchToken += 1
    clientToken += 1
    clearSearchTimeout()
    step.value = 'client'
    clientQuery.value = ''
    clients.value = []
    clientsPending.value = false
    clientsErrorMessage.value = null
    selectedClient.value = null
    consultations.value = []
    consultationsPending.value = false
    consultationsErrorMessage.value = null
    noUnpaidMessage.value = null
    selectedConsultation.value = null
    paymentOpen.value = false
  }

  return {
    step,
    clientQuery,
    clients,
    clientsPending,
    clientsErrorMessage,
    selectedClient,
    consultations,
    consultationsPending,
    consultationsErrorMessage,
    noUnpaidMessage,
    selectedConsultation,
    paymentOpen,
    searchClients,
    setClientQuery,
    openClient,
    backToClients,
    openPayment,
    closePayment,
    markCollected,
    reset
  }
}

export type ManualPaymentEntry = ReturnType<typeof createManualPaymentEntry>
