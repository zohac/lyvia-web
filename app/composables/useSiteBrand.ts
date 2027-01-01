import { getDomainContext } from '#shared/utils/domain-context'
import { resolveSiteName } from '#shared/utils/site-brand'

/** Tells whether the current host is a practitioner's own domain, and its neutral site name. */
export function useSiteBrand() {
  const config = useRuntimeConfig()
  const ctx = getDomainContext(
    useRequestURL().hostname,
    String(config.public.platformDomain || 'keova.fr').toLowerCase(),
    String(config.public.platformDomainB2B || '').toLowerCase() || undefined
  )

  return { isWhiteLabel: ctx.isWhiteLabel, siteName: resolveSiteName(ctx) }
}
