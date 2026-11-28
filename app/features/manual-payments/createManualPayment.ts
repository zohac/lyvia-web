import { ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import type { ManualPaymentMethod, RecordManualPaymentRequest, RecordManualPaymentResponse } from './api/manual-payment.contract'
import {
  centsToEuros,
  dateToIsoUtc,
  eurosToCents,
  isAfterCivilDate,
  isValidCivilDate,
  todayIsoDate
} from './domain/euros-to-cents'

export interface CreateManualPaymentDependencies {
  record: (body: RecordManualPaymentRequest) => Promise<RecordManualPaymentResponse>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
  prefillAmountCents: number | null
  /** Date civile du jour (`YYYY-MM-DD`) — injectable pour rendre les tests déterministes. */
  today?: () => string
}

/**
 * `phs-2-web` (CAP-1) — machine d'état du formulaire de paiement manuel d'une
 * séance. Calque `createVatFranchise` / `createNotificationPreferences` pour la
 * forme (`saving` / `errorMessage` / `fieldErrors`), mais ici on soumet un
 * formulaire plutôt que de basculer un booléen.
 *
 * Règles :
 *  1. `saving` refuse un second envoi pendant la requête (le second clic est
 *     ignoré, sans second appel réseau).
 *  2. Le succès vient de la réponse 200, jamais d'une relecture (AGENTS §11.6) :
 *     la machine n'appelle `record` qu'une fois et renvoie la réponse.
 *  3. Chaque code d'erreur nommé de l'API a son message en français ; l'inconnu
 *     retombe sur un message neutre. **Aucune chaîne de l'API n'est affichée** :
 *     `details` n'est plus recopié dans `fieldErrors` (une `constraints` de
 *     class-validator est en anglais et fuirait sous le champ).
 *  4. Le montant (format, décimales, > 0) ET la date (civile réelle, pas dans le
 *     futur) sont validés côté client avant l'appel réseau ; une saisie
 *     invalide ne produit aucune requête et pose un message sous le champ.
 *  5. `reset()` ne touche pas `saving` : une requête en vol garde la propriété
 *     du formulaire jusqu'à son `finally`, sinon un reset rouvrirait le bouton
 *     au milieu d'un envoi.
 *  6. `setPrefill()` applique le tarif de la séance quand il arrive après
 *     l'ouverture (les tarifs sont chargés en parallèle du calendrier) sans
 *     écraser une saisie déjà modifiée par la praticienne.
 */
export function createManualPayment(deps: CreateManualPaymentDependencies) {
  const today = deps.today ?? todayIsoDate
  const saving = ref(false)
  const errorMessage = ref<string | null>(null)
  const fieldErrors = ref<Record<string, string>>({})

  const method = ref<ManualPaymentMethod>('bank_transfer')
  const receivedAt = ref<string>(today())
  const reference = ref<string>('')
  const providerNote = ref<string>('')

  let prefillCents = deps.prefillAmountCents
  function amountFromPrefill(cents: number | null): string {
    return cents == null ? '' : centsToEuros(cents)
  }

  const amountEuros = ref<string>(amountFromPrefill(prefillCents))

  function namedMessage(code: string | undefined): string | null {
    switch (code) {
      case 'VAT_FRANCHISE_NOT_DECLARED':
        return 'Aucune déclaration de franchise en base de TVA n’est active.'
      case 'APPOINTMENT_NOT_MANUALLY_PAYABLE':
        return 'Cette séance ne peut pas être réglée manuellement.'
      case 'APPOINTMENT_ALREADY_PAID':
        return 'Cette séance est déjà réglée.'
      case 'INVALID_PAYMENT_AMOUNT':
        return 'Le montant doit être supérieur à zéro.'
      case 'APPOINTMENT_NOT_FOUND':
        return 'Séance introuvable.'
      case 'FORBIDDEN':
        return 'Accès non autorisé.'
      case 'INVALID_REFRESH_TOKEN':
        return 'Votre session a expiré. Veuillez vous reconnecter.'
      default:
        return null
    }
  }

  /** Valide le montant saisi ; pose le message sous le champ en cas d'échec. */
  function validateAmount(): number | null {
    const cents = eurosToCents(amountEuros.value)
    if (cents === null) {
      fieldErrors.value.amountCents = 'Montant invalide. Utilisez le format 12,50.'
      return null
    }
    if (cents < 1) {
      fieldErrors.value.amountCents = 'Le montant doit être supérieur à zéro.'
      return null
    }
    return cents
  }

  /** Valide la date d'encaissement ; pose le message sous le champ en cas d'échec. */
  function validateReceivedAt(): string | null {
    const value = receivedAt.value
    if (!isValidCivilDate(value)) {
      fieldErrors.value.receivedAt = 'Indiquez une date d’encaissement valide.'
      return null
    }
    if (isAfterCivilDate(value, today())) {
      fieldErrors.value.receivedAt = 'La date d’encaissement ne peut pas être dans le futur.'
      return null
    }
    return value
  }

  async function submit(): Promise<{ ok: true, response: RecordManualPaymentResponse } | { ok: false }> {
    if (saving.value) return { ok: false }

    errorMessage.value = null
    fieldErrors.value = {}

    // Validation client avant tout appel réseau : une saisie invalide ne part pas.
    const cents = validateAmount()
    const date = validateReceivedAt()
    if (cents === null || date === null) return { ok: false }

    saving.value = true
    try {
      const body: RecordManualPaymentRequest = {
        method: method.value,
        receivedAt: dateToIsoUtc(date),
        amountCents: cents,
        reference: reference.value.trim() === '' ? null : reference.value.trim(),
        providerNote: providerNote.value.trim() === '' ? null : providerNote.value.trim()
      }
      const response = await deps.record(body)
      return { ok: true, response }
    } catch (e: unknown) {
      const code = e instanceof ApiFetchError ? e.apiError.code : undefined
      const sessionExpired = code === 'INVALID_REFRESH_TOKEN' || code === 'UNAUTHORIZED'
        || (e instanceof ApiFetchError && e.apiError.statusCode === 401)
      const message = sessionExpired
        ? 'Votre session a expiré. Veuillez vous reconnecter.'
        : (namedMessage(code)
          ?? (code === 'VALIDATION_ERROR'
            ? 'Les informations saisies sont invalides. Veuillez vérifier le formulaire.'
            : 'Impossible d’enregistrer le paiement. Veuillez réessayer.'))
      errorMessage.value = message
      deps.notify({ title: message, color: 'error' })
      return { ok: false }
    } finally {
      saving.value = false
    }
  }

  /** Applique le tarif de la séance sans écraser une saisie modifiée. */
  function setPrefill(cents: number | null): void {
    const previous = amountFromPrefill(prefillCents)
    prefillCents = cents
    if (amountEuros.value.trim() === '' || amountEuros.value === previous) {
      amountEuros.value = amountFromPrefill(cents)
    }
  }

  function reset(): void {
    errorMessage.value = null
    fieldErrors.value = {}
    method.value = 'bank_transfer'
    receivedAt.value = today()
    amountEuros.value = amountFromPrefill(prefillCents)
    reference.value = ''
    providerNote.value = ''
  }

  return {
    saving,
    errorMessage,
    fieldErrors,
    method,
    receivedAt,
    amountEuros,
    reference,
    providerNote,
    submit,
    setPrefill,
    reset
  }
}
