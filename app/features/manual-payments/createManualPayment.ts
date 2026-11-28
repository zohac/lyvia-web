import { ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import type { ManualPaymentMethod, RecordManualPaymentRequest, RecordManualPaymentResponse } from './api/manual-payment.contract'
import { eurosToCents, todayIsoDate, dateToIsoUtc } from './domain/euros-to-cents'

export interface CreateManualPaymentDependencies {
  record: (body: RecordManualPaymentRequest) => Promise<RecordManualPaymentResponse>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
  prefillAmountCents: number | null
}

/**
 * `phs-2-web` (CAP-1) — machine d'état du formulaire de paiement manuel d'une
 * séance. Calque `createVatFranchise` / `createNotificationPreferences` pour la
 * forme (`saving` / `errorMessage` / `fieldErrors`), mais ici on soumet un
 * formulaire plutôt que de basculer un booléen.
 *
 * Règles :
 *  1. `saving` refuse un second envoi pendant la requête.
 *  2. Le succès vient de la réponse 200, jamais d'une relecture (AGENTS §11.6) :
 *     la machine n'appelle `record` qu'une fois et renvoie la réponse.
 *  3. Chaque code d'erreur nommé de l'API a son message en français ; l'inconnu
 *     retombe sur un message neutre. Aucun anglais de l'API ne fuit.
 *  4. La validation du montant (décimales, > 0) se fait côté client avant
 *     l'appel réseau ; un montant invalide ne produit aucune requête.
 */
export function createManualPayment(deps: CreateManualPaymentDependencies) {
  const saving = ref(false)
  const errorMessage = ref<string | null>(null)
  const fieldErrors = ref<Record<string, string>>({})
  const success = ref(false)

  const method = ref<ManualPaymentMethod>('bank_transfer')
  const receivedAt = ref<string>(todayIsoDate())
  const amountEuros = ref<string>(
    deps.prefillAmountCents != null ? (deps.prefillAmountCents / 100).toFixed(2).replace('.', ',') : ''
  )
  const reference = ref<string>('')
  const providerNote = ref<string>('')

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
      default:
        return null
    }
  }

  async function submit(): Promise<{ ok: true, response: RecordManualPaymentResponse } | { ok: false }> {
    if (saving.value) return { ok: false }

    errorMessage.value = null
    fieldErrors.value = {}

    // Validation client du montant avant tout appel réseau.
    const cents = eurosToCents(amountEuros.value)
    if (cents === null) {
      errorMessage.value = 'Montant invalide. Utilisez le format 12,50.'
      return { ok: false }
    }
    if (cents < 1) {
      errorMessage.value = 'Le montant doit être supérieur à zéro.'
      return { ok: false }
    }

    saving.value = true
    try {
      const body: RecordManualPaymentRequest = {
        method: method.value,
        receivedAt: dateToIsoUtc(receivedAt.value),
        amountCents: cents,
        reference: reference.value.trim() === '' ? null : reference.value.trim(),
        providerNote: providerNote.value.trim() === '' ? null : providerNote.value.trim()
      }
      const response = await deps.record(body)
      success.value = true
      return { ok: true, response }
    } catch (e: unknown) {
      const code = e instanceof ApiFetchError ? e.apiError.code : undefined
      const message = namedMessage(code)
        ?? (code === 'VALIDATION_ERROR'
          ? 'Les informations saisies sont invalides. Veuillez vérifier le formulaire.'
          : 'Impossible d’enregistrer le paiement. Veuillez réessayer.')
      errorMessage.value = message
      if (e instanceof ApiFetchError) {
        const details = e.apiError.details ?? {}
        const normalized: Record<string, string> = {}
        for (const [key, value] of Object.entries(details)) {
          normalized[key] = String(value)
        }
        fieldErrors.value = normalized
      }
      deps.notify({ title: message, color: 'error' })
      return { ok: false }
    } finally {
      saving.value = false
    }
  }

  function reset(): void {
    saving.value = false
    errorMessage.value = null
    fieldErrors.value = {}
    success.value = false
    method.value = 'bank_transfer'
    receivedAt.value = todayIsoDate()
    amountEuros.value = deps.prefillAmountCents != null
      ? (deps.prefillAmountCents / 100).toFixed(2).replace('.', ',')
      : ''
    reference.value = ''
    providerNote.value = ''
  }

  return {
    saving,
    errorMessage,
    fieldErrors,
    success,
    method,
    receivedAt,
    amountEuros,
    reference,
    providerNote,
    submit,
    reset
  }
}
