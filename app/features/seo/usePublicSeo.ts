import type { PublicSeoResponse } from './api/seo.contract'
import { apiFetch } from '../../services/api/apiFetch'
import { stripPlatformSuffix } from '#shared/utils/site-brand'

export function usePublicSeo(targetType: string, targetId: MaybeRefOrGetter<string | undefined>) {
  const slug = useRoute().params.slug as string | undefined
  const { isWhiteLabel } = useSiteBrand()
  const { data: seo, pending, error } = useAsyncData(
    `seo-${targetType}-${slug ?? ''}-${toValue(targetId) ?? ''}`,
    async () => {
      const id = toValue(targetId)
      if (!id) return null
      try {
        const response = await apiFetch<PublicSeoResponse>('/public/seo', {
          withAuth: false,
          query: { targetType, targetId: id }
        })
        // The API title templates end with "| {siteName}", resolved to the platform name.
        if (!isWhiteLabel || !response.title) return response
        return { ...response, title: stripPlatformSuffix(response.title) }
      } catch {
        return null
      }
    },
    { watch: [() => toValue(targetId)] }
  )

  useSeoMeta({
    robots: () => seo.value?.robots ?? undefined
  })

  return { seo: readonly(seo), pending: readonly(pending), error: readonly(error) }
}
