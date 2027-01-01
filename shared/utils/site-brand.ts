import type { DomainContext } from './domain-context'

/** Public name of the platform, as written in titles and social previews. */
export const PLATFORM_SITE_NAME = 'Keova'

/**
 * Name given to the site before any practitioner data is known.
 *
 * On a practitioner's own domain the platform must never sign the page, so the
 * domain itself is the neutral fallback (no API call needed in the middleware).
 */
export function resolveSiteName(ctx: Pick<DomainContext, 'isWhiteLabel' | 'hostname'>): string {
  if (!ctx.isWhiteLabel) return PLATFORM_SITE_NAME
  return ctx.hostname.replace(/^www\./, '') || PLATFORM_SITE_NAME
}

const PLATFORM_SUFFIX = new RegExp(`\\s*[|\\-–—·•]\\s*${PLATFORM_SITE_NAME}\\s*$`, 'i')

/**
 * Removes a trailing "| Keova" from a title stored or templated by the API.
 * Only a signature at the end is removed: a title that merely contains the
 * word, or that is the word itself, is left untouched.
 */
export function stripPlatformSuffix(title: string): string {
  const stripped = title.replace(PLATFORM_SUFFIX, '').trim()
  return stripped || title
}
