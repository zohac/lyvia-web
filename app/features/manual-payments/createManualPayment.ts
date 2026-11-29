import { ref } from 'vue'
import type { Ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import type { ManualPaymentMethod, RecordManualPaymentRequest, RecordManualPaymentResponse, RecordManualProgramPaymentResponse } from './api/manual-payment.contract'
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

export interface CreateManualProgramPaymentDependencies {
  record: (fields: { method: ManualPaymentMethod, receivedAt: string, amountCents: number, reference: string | null, providerNote: string | null }) => Promise<RecordManualProgramPaymentResponse>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
  prefillAmountCents: number | null
  /** Date civile du jour (`YYYY-MM-DD`) — injectable pour rendre les tests déterministes. */
  today?: () => string
}

export interface ManualPaymentFormDependencies<TResponse> {
  record: (fields: { method: ManualPaymentMethod, receivedAt: string, amountCents: number, reference: string | null, providerNote: string | null }) => Promise<TResponse>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
  prefillAmountCents: number | null
  namedMessage: (code: string | undefined) => string | null
  today?: () => string
}

/**
 * L'état d'un formulaire de paiement manuel, indépendamment de son sujet
 * (séance ou programme).
 *
 * `phs-5-web` en a besoin pour que les **deux** modales partagent un seul corps
 * de formulaire (`components/molecules/ManualPaymentFormFields.vue`) : c'est la
 * machine qui reste la source de vérité des champs, la molécule ne fait que les
 * rendre. Recopier le formulaire aurait fait diverger les deux écrans — le
 * modal de séance portait déjà un `fullscreen` mobile que la copie programme
 * n'avait pas.
 */
export interface ManualPaymentFormState {
  saving: Ref<boolean>
  errorMessage: Ref<string | null>
  fieldErrors: Ref<Record<string, string>>
  method: Ref<ManualPaymentMethod>
  receivedAt: Ref<string>
  amountEuros: Ref<string>
  reference: Ref<string>
  providerNote: Ref<string>
}

function namedMessageAppointment(code: string | undefined): string | null {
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

function namedMessageProgram(code: string | undefined): string | null {
  switch (code) {
    case 'VAT_FRANCHISE_NOT_DECLARED':
      return 'Aucune déclaration de franchise en base de TVA n’est active.'
    case 'INVALID_PAYMENT_AMOUNT':
      return 'Le montant doit être supérieur à zéro.'
    case 'PROGRAM_NOT_FOUND':
      return 'Programme introuvable.'
    case 'PROGRAM_NOT_ACTIVE':
      return 'Ce programme n’est pas actif.'
    case 'CLIENT_NOT_FOUND':
      return 'Cliente introuvable.'
    case 'PROGRAM_SUBSCRIPTION_ALREADY_PAID':
      return 'Ce programme est déjà réglé pour cette cliente.'
    case 'PROGRAM_SUBSCRIPTION_CONFLICT':
      return 'Cette cliente a déjà un abonnement actif à ce programme.'
    case 'FORBIDDEN':
      return 'Accès non autorisé.'
    case 'INVALID_REFRESH_TOKEN':
      return 'Votre session a expiré. Veuillez vous reconnecter.'
    default:
      return null
  }
}

/**
 * Noyau commun du formulaire de paiement manuel (`phs-2-web` CAP-1, partagé
 * avec `phs-5-web` CAP-2). Calque `createVatFranchise` /
 * `createNotificationPreferences` pour la forme (`saving` / `errorMessage` /
 * `fieldErrors`), mais ici on soumet un formulaire plutôt que de basculer un
 * booléen.
 *
 * Règles :
 *  1. `saving` refuse un second envoi pendant la requête (le second clic est
 *     ignoré, sans second appel réseau).
 *  2. Le succès vient de la réponse 200, jamais d'une relecture (AGENTS §11.6) :
 *     la machine n'appelle `record` qu'une fois et renvoie la réponse.
 *  3. Chaque code d'erreur nommé de l'API a son message en français ; l'inconnu
 *     retombe sur un message neutre. **Aucune chaîne de l'API n'est affichée** :
 *     `details` n'est pas recopié dans `fieldErrors` (une `constraints` de
 *     class-validator est en anglais et fuirait sous le champ).
 *  4. Le montant (format, décimales, > 0) ET la date (civile réelle, pas dans le
 *     futur) sont validés côté client avant l'appel réseau ; une saisie
 *     invalide ne produit aucune requête et pose un message sous le champ.
 *  5. `reset()` ne touche pas `saving` : une requête en vol garde la propriété
 *     du formulaire jusqu'à son `finally`, sinon un reset rouvrirait le bouton
 *     au milieu d'un envoi.
 *  6. `setPrefill()` applique le tarif du sujet (séance, programme) quand il
 *     arrive après l'ouverture (les tarifs sont chargés en parallèle du
 *     calendrier) sans écraser une saisie déjà modifiée par la praticienne.
 */
export function createManualPaymentForm<TResponse>(deps: ManualPaymentFormDependencies<TResponse>) {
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

  async function submit(): Promise<{ ok: true, response: TResponse } | { ok: false }> {
    if (saving.value) return { ok: false }

    errorMessage.value = null
    fieldErrors.value = {}

    const cents = validateAmount()
    const date = validateReceivedAt()
    if (cents === null || date === null) return { ok: false }

    saving.value = true
    try {
      const response = await deps.record({
        method: method.value,
        receivedAt: dateToIsoUtc(date),
        amountCents: cents,
        reference: reference.value.trim() === '' ? null : reference.value.trim(),
        providerNote: providerNote.value.trim() === '' ? null : providerNote.value.trim()
      })
      return { ok: true, response }
    } catch (e: unknown) {
      const code = e instanceof ApiFetchError ? e.apiError.code : undefined
      const sessionExpired = code === 'INVALID_REFRESH_TOKEN' || code === 'UNAUTHORIZED'
        || (e instanceof ApiFetchError && e.apiError.statusCode === 401)
      const message = sessionExpired
        ? 'Votre session a expiré. Veuillez vous reconnecter.'
        : (deps.namedMessage(code)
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

export function createManualPayment(deps: CreateManualPaymentDependencies) {
  return createManualPaymentForm<RecordManualPaymentResponse>({
    record: deps.record,
    notify: deps.notify,
    prefillAmountCents: deps.prefillAmountCents,
    namedMessage: namedMessageAppointment,
    today: deps.today
  })
}

export function createManualProgramPayment(deps: CreateManualProgramPaymentDependencies) {
  return createManualPaymentForm<RecordManualProgramPaymentResponse>({
    record: deps.record,
    notify: deps.notify,
    prefillAmountCents: deps.prefillAmountCents,
    namedMessage: namedMessageProgram,
    today: deps.today
  })
}
