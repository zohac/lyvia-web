import { ref } from 'vue'
import { ApiFetchError } from '../../services/api/api-error'

import type { VatFranchiseState } from './api/vat-franchise.contract'

export interface CreateVatFranchiseDependencies {
  get: () => Promise<VatFranchiseState>
  declare: () => Promise<VatFranchiseState>
  revoke: () => Promise<VatFranchiseState>
  notify: (notice: { title?: string, description?: string, color?: 'error' | 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'neutral' }) => void
}

function messageForCode(code: string | undefined, declaring: boolean): string {
  switch (code) {
    case 'VAT_FRANCHISE_ALREADY_DECLARED':
      return 'Vous avez déjà déclaré être en franchise en base de TVA.'
    case 'VAT_FRANCHISE_NOT_DECLARED':
      return 'Aucune déclaration de franchise en base de TVA n’est active.'
    case 'PROVIDER_PROFILE_NOT_FOUND':
      return 'Profil praticienne introuvable.'
    default:
      return declaring
        ? 'Impossible d’enregistrer la déclaration. Veuillez réessayer.'
        : 'Impossible de retirer la déclaration. Veuillez réessayer.'
  }
}

export function createVatFranchise(deps: CreateVatFranchiseDependencies) {
  const loading = ref(true)
  const saving = ref(false)
  const errorMessage = ref<string | null>(null)
  const active = ref(false)
  const declaredAt = ref<string | null>(null)

  async function load(): Promise<void> {
    if (saving.value) return
    loading.value = true
    errorMessage.value = null
    try {
      const response = await deps.get()
      active.value = response.active
      declaredAt.value = response.declaredAt
    } catch (e: unknown) {
      errorMessage.value = 'Impossible de charger l’état de la déclaration. Veuillez réessayer.'
      const code = e instanceof ApiFetchError ? e.apiError.code : undefined
      if (code) {
        deps.notify({ title: 'Impossible de charger l’état de la déclaration. Veuillez réessayer.', color: 'error' })
      }
    } finally {
      loading.value = false
    }
  }

  async function setDeclared(value: boolean): Promise<void> {
    if (saving.value) return
    if (loading.value) return
    if (value === active.value) return
    const previous = { active: active.value, declaredAt: declaredAt.value }
    // optimistic
    active.value = value
    if (!value) declaredAt.value = null
    saving.value = true
    errorMessage.value = null
    try {
      const response = value ? await deps.declare() : await deps.revoke()
      active.value = response.active
      declaredAt.value = response.declaredAt
    } catch (e: unknown) {
      active.value = previous.active
      declaredAt.value = previous.declaredAt
      const code = e instanceof ApiFetchError ? e.apiError.code : undefined
      const message = messageForCode(code, value)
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
    load,
    setDeclared
  }
}
