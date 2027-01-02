import type { MaybeRefOrGetter } from 'vue'

/**
 * Composable for legal pages SEO: canonical, OG tags, title/description.
 * Ensures correct domain-aware URLs on B2C, B2B, and white-label.
 *
 * `siteName` and `description` depend on the tenant, which is fetched without
 * being awaited: they must stay reactive, never be read once during setup.
 */
export function useLegalPageSeo(opts: {
  pageTitle: string
  siteName: MaybeRefOrGetter<string>
  description: MaybeRefOrGetter<string>
  path: string
}) {
  const origin = useRequestURL().origin
  const canonicalUrl = `${origin}${opts.path}`
  const title = () => `${opts.pageTitle} - ${toValue(opts.siteName)}`

  useSeoMeta({
    title,
    description: () => toValue(opts.description),
    ogTitle: title,
    ogDescription: () => toValue(opts.description),
    ogSiteName: () => toValue(opts.siteName),
    ogUrl: canonicalUrl,
    ogType: 'website'
  })

  usePublicCanonicalHead(canonicalUrl)
}
