import type { PublicTenantResponse } from '~/features/onboarding/api/onboarding.contract'
import { apiFetch } from '~/services/api/apiFetch'
import { createApiUnavailableError, isApiUnavailable } from '~/features/public/tenant-error'

/**
 * Shared composable for fetching the tenant on the home page.
 * Used by both index.vue and useGlobalSchemaOrg.ts to avoid
 * duplicate useAsyncData keys with different handlers.
 *
 * `data` vaut `null` quand il n'y a pas de praticienne ; `error` est posé en plus quand l'API ne répond pas.
 */
export function usePublicTenantHome() {
  const route = useRoute()
  const isPreview = route?.query?.preview === 'true' || route?.query?.preview === '1'

  return useAsyncData<PublicTenantResponse | null>('public-tenant-home' + (isPreview ? ':preview' : ''), async () => {
    if (isPreview && import.meta.client) {
      const { useAuth } = await import('~/composables/useAuth')
      await useAuth().bootstrap()
    }
    try {
      return await apiFetch<PublicTenantResponse>('/public/tenant', {
        method: 'GET',
        query: isPreview ? { preview: 'true' } : undefined,
        withAuth: isPreview
      })
    } catch (err: unknown) {
      if (isApiUnavailable(err)) throw createApiUnavailableError()
      return null
    }
  }, { default: () => null, server: !isPreview })
}
