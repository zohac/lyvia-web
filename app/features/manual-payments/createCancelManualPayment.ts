import { ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import {
  CANCEL_PAYMENT_REASON_MAX_LENGTH,
  type CancelManualPaymentResponse
} from './api/manual-payment.contract'

export interface CreateCancelManualPaymentDependencies {
  cancel: (paymentId: string, reason: string) => Promise<CancelManualPaymentResponse>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
  /** Longueur maximale du motif, alignée sur le DTO API (`maxLength: 500`). */
  maxLength?: number
}

/**
 * `phs-3-web` (CAP-3) — machine d'état de l'annulation d'un paiement manuel.
 * Calque `createManualPayment` : `saving` / `errorMessage` / `fieldErrors` + garde
 * contre le double envoi. Le motif est obligatoire (trimé, non vide, borné).
 *
 * Le succès vient de la réponse 200 : la machine n'appelle `cancel` qu'une fois
 * et renvoie la réponse ; elle ne relit rien.
 */
export function createCancelManualPayment(deps: CreateCancelManualPaymentDependencies) {
  const maxLength = deps.maxLength ?? CANCEL_PAYMENT_REASON_MAX_LENGTH
  const saving = ref(false)
  const errorMessage = ref<string | null>(null)
  const fieldErrors = ref<Record<string, string>>({})

  const reason = ref<string>('')

  function namedMessage(code: string | undefined): string | null {
    switch (code) {
      case 'PAYMENT_NOT_FOUND':
        return 'Paiement introuvable.'
      case 'PAYMENT_NOT_CANCELLABLE':
        return 'Seul un paiement manuel peut être annulé.'
      case 'PAYMENT_ALREADY_CANCELLED':
        return 'Ce paiement est déjà annulé.'
      case 'CANCELLATION_REASON_REQUIRED':
        return 'Le motif d’annulation est obligatoire.'
      case 'FORBIDDEN':
        return 'Accès non autorisé.'
      case 'INVALID_REFRESH_TOKEN':
      case 'UNAUTHORIZED':
        return 'Votre session a expiré. Veuillez vous reconnecter.'
      default:
        return null
    }
  }

  function validateReason(): string | null {
    const trimmed = reason.value.trim()
    if (trimmed.length === 0) {
      fieldErrors.value.reason = 'Le motif d’annulation est obligatoire.'
      return null
    }
    if (trimmed.length > maxLength) {
      fieldErrors.value.reason = `Le motif ne peut pas dépasser ${maxLength} caractères.`
      return null
    }
    return trimmed
  }

  async function submit(paymentId: string): Promise<{ ok: true, response: CancelManualPaymentResponse } | { ok: false }> {
    if (saving.value) return { ok: false }
    if (!paymentId) return { ok: false }

    errorMessage.value = null
    fieldErrors.value = {}

    const trimmed = validateReason()
    if (trimmed === null) return { ok: false }

    saving.value = true
    try {
      const response = await deps.cancel(paymentId, trimmed)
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
            : 'Impossible d’annuler le paiement. Veuillez réessayer.'))
      errorMessage.value = message
      deps.notify({ title: message, color: 'error' })
      return { ok: false }
    } finally {
      saving.value = false
    }
  }

  function reset(): void {
    errorMessage.value = null
    fieldErrors.value = {}
    reason.value = ''
  }

  return {
    saving,
    errorMessage,
    fieldErrors,
    reason,
    submit,
    reset
  }
}
