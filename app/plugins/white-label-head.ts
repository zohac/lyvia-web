/**
 * Practitioner's own domain: the platform never signs the page (hotfix-32).
 *
 * @nuxtjs/seo appends "| <site name>" to every title, and nuxt.config.ts sets a
 * static `og:site_name` and `og:image` carrying the Keova brand. A plugin, rather
 * than a layout, also covers error.vue, which Nuxt renders outside app.vue.
 * Pages that know the practitioner's name or picture still override these values.
 */
export default defineNuxtPlugin(() => {
  const { isWhiteLabel, siteName } = useSiteBrand()
  if (!isWhiteLabel) return

  useHead({ titleTemplate: '%s' })
  useSeoMeta({
    ogSiteName: siteName,
    ogImage: null
  })
})
