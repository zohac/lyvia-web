import { ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import type { VatFranchiseState } from './api/vat-franchise.contract'

export interface CreateVatFranchiseDependencies {
  get: () => Promise<VatFranchiseState>
  declare: () => Promise<VatFranchiseState>
  revoke: () => Promise<VatFranchiseState>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
}

/**
 * `phs-1-web` (CAP-7) — machine d'état de la déclaration de franchise en base
 * de TVA.
 *
 * Elle est née de `createNotificationPreferences` (même forme : `loading` /
 * `saving` / `errorMessage` + une valeur optimiste relue depuis la réponse),
 * mais ce n'est **pas** une copie : elle porte les gardes que sa devancière
 * n'a pas, parce qu'ici un mensonge d'état est un mensonge de déclaration
 * fiscale.
 *
 *  1. `saving` refuse un second toggle ET un `load()` concurrent — deux
 *     machines n'ont pas la même vérité en vol.
 *  2. `loading` refuse un toggle : une valeur optimiste posée avant la
 *     première lecture serait ensuite écrasée par la réponse du GET.
 *  3. Une seule lecture peut être en vol (`readInFlight`) : un double clic sur
 *     « Réessayer » ne peut pas laisser un GET tardif écraser une mutation
 *     terminée entre-temps.
 *  4. Un toggle inchangé (`value === active`) ne produit aucun appel réseau.
 *  5. Le rollback restaure **les deux** champs (`active` et `declaredAt`) : ne
 *     restaurer que le booléen laisserait la date d'une déclaration annulée.
 *  6. Les codes d'erreur nommés de l'API ont chacun leur message (aucun
 *     anglais de l'API ne fuit) ; l'inconnu retombe sur un message neutre.
 *     Une mutation échouée se signale en ligne ET en toast (le message reste
 *     près de l'état qu'elle n'a pas changé) ; une lecture échouée se signale
 *     en ligne seulement, parce qu'elle remplace déjà toute la surface : un
 *     toast y doublerait la même phrase.
 *
 * `stateLoaded` distingue « l'état est connu » de « la lecture a échoué » : la
 * page s'en sert pour ne pas présenter une case décochée quand on ignore
 * l'état réel, tout en gardant la carte visible quand seule la mutation a
 * échoué (la date déjà connue ne doit pas disparaître sur un 409).
 *
 * Preuve : `tests/vat-franchise/create-vat-franchise.test.ts` (machine) et
 * `tests/vat-franchise/vat-franchise-page-behaviour.test.ts` (page montée).
 */
export function createVatFranchise(deps: CreateVatFranchiseDependencies) {
  const loading = ref(true)
  const saving = ref(false)
  const errorMessage = ref<string | null>(null)
  const active = ref(false)
  const declaredAt = ref<string | null>(null)
  const stateLoaded = ref(false)
  /**
   * Verrou de lecture, distinct de `loading` (qui vaut `true` au départ pour
   * que le premier rendu ne présente pas un état qu'on n'a pas encore lu).
   * Sans lui, un double clic sur « Réessayer » lance deux GET : le second,
   * plus lent, écraserait une mutation terminée entre-temps.
   */
  let readInFlight = false

  function codeOf(error: unknown): string | undefined {
    return error instanceof ApiFetchError ? error.apiError.code : undefined
  }

  async function load(): Promise<void> {
    if (saving.value || readInFlight) return
    readInFlight = true
    loading.value = true
    errorMessage.value = null
    try {
      const response = await deps.get()
      active.value = response.active
      declaredAt.value = response.declaredAt
      stateLoaded.value = true
    } catch (e: unknown) {
      // L'état reste inconnu : `stateLoaded` reste faux, la page masque la case.
      // Un refus nommé garde SON message (un profil manquant n'est pas une panne
      // passagère) ; le reste retombe sur le message de lecture.
      errorMessage.value = namedMessage(codeOf(e))
        ?? 'Impossible de charger l’état de la déclaration. Veuillez réessayer.'
    } finally {
      readInFlight = false
      loading.value = false
    }
  }

  async function setDeclared(value: boolean): Promise<void> {
    if (saving.value) return
    if (loading.value) return
    if (value === active.value) return
    const previous = { active: active.value, declaredAt: declaredAt.value }
    // optimiste
    active.value = value
    if (!value) declaredAt.value = null
    saving.value = true
    errorMessage.value = null
    try {
      const response = value ? await deps.declare() : await deps.revoke()
      active.value = response.active
      declaredAt.value = response.declaredAt
      stateLoaded.value = true
    } catch (e: unknown) {
      active.value = previous.active
      declaredAt.value = previous.declaredAt
      const message = namedMessage(codeOf(e))
        ?? (value
          ? 'Impossible d’enregistrer la déclaration. Veuillez réessayer.'
          : 'Impossible de retirer la déclaration. Veuillez réessayer.')
      errorMessage.value = message
      deps.notify({ title: message, color: 'error' })
    } finally {
      saving.value = false
    }
  }

  return {
    loading,
    saving,
    errorMessage,
    active,
    declaredAt,
    stateLoaded,
    load,
    setDeclared
  }
}

/**
 * Message dédié d'un code d'erreur nommé de l'API, ou `null` si le code n'est
 * pas de ceux que l'on sait expliquer (le message dépend alors du contexte :
 * lecture, déclaration, retrait). Aucun message de l'API n'est affiché brut :
 * l'anglais du serveur ne doit pas fuiter dans l'interface.
 */
function namedMessage(code: string | undefined): string | null {
  switch (code) {
    case 'VAT_FRANCHISE_ALREADY_DECLARED':
      return 'Vous avez déjà déclaré être en franchise en base de TVA.'
    case 'VAT_FRANCHISE_NOT_DECLARED':
      return 'Aucune déclaration de franchise en base de TVA n’est active.'
    case 'PROVIDER_PROFILE_NOT_FOUND':
      return 'Profil praticienne introuvable.'
    default:
      return null
  }
}
