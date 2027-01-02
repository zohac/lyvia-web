<script setup lang="ts">
import { getDomainContext } from '#shared/utils/domain-context'
import {
  resolvePageTitle,
  resolvePageDescription,
  resolvePageOgImage,
  resolvePageCanonical,
  buildPageBreadcrumbs,
  formatPageNavLinks,
  adjustHomeAnchorLinks
} from '#shared/utils/page-seo-helpers'
import { ApiFetchError } from '~/services/api/api-error'
import { apiFetch } from '~/services/api/apiFetch'
import { usePublicPagesMenu } from '~/composables/usePublicPagesMenu'
import { usePublicTenant } from '~/composables/usePublicTenant'
import { createMissingTenantError } from '~/features/public/tenant-error'
import { setPublicHeader } from '~/features/public/state/public-header.state'
import PageBlockRenderer, { type ContentBlock } from '~/components/molecules/PageBlockRenderer.vue'
import { DOCK_CLEARANCE_CLASSES } from '~/features/pages/domain/dock-clearance'

definePageMeta({
  layout: 'public',
  publicLayout: {
    fullBleed: false
  }
})

const route = useRoute()
const requestUrl = useRequestURL()
const hostname = requestUrl.hostname.toLowerCase()

const runtimeConfig = useRuntimeConfig()
const platformDomain = (runtimeConfig.public.platformDomain as string)?.toLowerCase() || 'keova.fr'
const platformDomainB2B = (runtimeConfig.public.platformDomainB2B as string)?.toLowerCase() || ''

const ctx = getDomainContext(hostname, platformDomain, platformDomainB2B || undefined)

// Dedicated platform coach route is strictly for platform B2C domains (404 on WL and B2B)
if (ctx.isWhiteLabel || ctx.isB2B) {
  throw createError({ statusCode: 404, statusMessage: 'Page introuvable', fatal: true })
}

const providerSlug = computed(() => String(route.params.slug ?? '').trim())
const pageSlug = computed(() => String(route.params.pageSlug ?? '').trim())

if (!providerSlug.value || !pageSlug.value) {
  throw createError({ statusCode: 404, statusMessage: 'Page introuvable', fatal: true })
}

// Load tenant profile on platform — source unique partagée avec usePublicHeaderInit
// (qui le seme avant le rendu du footer pour éviter un mismatch d'hydratation).
const { data: tenant, error: tenantError } = await usePublicTenant(providerSlug.value)

if (!tenant.value) {
  throw createMissingTenantError(tenantError.value, { fatal: true })
}

useBrandColorInjection()

export interface PublicPageResponse {
  slug: string
  title: string
  contentBlocks: ContentBlock[]
  includeInMenu: boolean
  menuLabel: string | null
  sortOrder: number
  publishedAt: string
  version: number
  seoTitle?: string | null
  seoDescription?: string | null
}

interface ErrorWithStatus {
  statusCode?: number
  apiError?: {
    statusCode?: number
    code?: string
  }
  cause?: unknown
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as ErrorWithStatus
  if (e.statusCode === 404) return true
  if (e.apiError?.statusCode === 404 || e.apiError?.code === 'PAGE_NOT_FOUND' || e.apiError?.code === 'TENANT_NOT_FOUND') return true
  if (e.cause && isNotFoundError(e.cause)) return true
  return false
}

const { data: page, error } = await useAsyncData<PublicPageResponse>(
  `public-page:${providerSlug.value}:${pageSlug.value}`,
  async () => {
    try {
      return await apiFetch<PublicPageResponse>(`/public/pages/${encodeURIComponent(pageSlug.value)}`, {
        method: 'GET',
        query: {
          providerSlug: providerSlug.value
        }
      })
    } catch (err: unknown) {
      if (err instanceof ApiFetchError && (err.apiError?.statusCode === 404 || err.apiError?.code === 'PAGE_NOT_FOUND' || err.apiError?.code === 'TENANT_NOT_FOUND')) {
        throw createError({ statusCode: 404, statusMessage: 'Page introuvable', fatal: true })
      }
      throw err
    }
  }
)

if (error.value) {
  if (isNotFoundError(error.value)) {
    throw createError({ statusCode: 404, statusMessage: 'Page introuvable', fatal: true })
  }
  throw error.value
}

if (!page.value) {
  throw createError({ statusCode: 404, statusMessage: 'Page introuvable', fatal: true })
}

// SEO, OpenGraph & Canonical
const brandName = computed(() => tenant.value?.brand.displayName?.trim() || 'Coach')
const verifiedDomain = computed(() => tenant.value?.brand.domain || null)

const seoTitle = computed(() => resolvePageTitle(page.value?.title || '', page.value?.seoTitle, brandName.value))
const seoDescription = computed(() => resolvePageDescription(page.value?.contentBlocks || [], page.value?.seoDescription, brandName.value, page.value?.title))
const origin = computed(() => `https://${hostname}`)
const ogImage = computed(() => resolvePageOgImage(page.value?.contentBlocks || [], undefined, '/images/keova-logo-white-label.webp', origin.value))
const canonicalUrl = computed(() => resolvePageCanonical({
  hostname,
  pageSlug: pageSlug.value,
  isWhiteLabel: false,
  verifiedDomain: verifiedDomain.value,
  platformDomain,
  providerSlug: providerSlug.value
}))

useSeoMeta({
  title: () => seoTitle.value,
  description: () => seoDescription.value,
  ogTitle: () => seoTitle.value,
  ogDescription: () => seoDescription.value,
  ogImage: () => ogImage.value,
  ogUrl: () => canonicalUrl.value,
  ogType: 'website',
  twitterCard: 'summary_large_image'
})

usePublicCanonicalHead(canonicalUrl)

// Schema.org
const breadcrumbItems = computed(() => buildPageBreadcrumbs({
  pageTitle: page.value?.title || '',
  pageSlug: pageSlug.value,
  isWhiteLabel: false,
  origin: `https://${hostname}`,
  brandName: brandName.value,
  providerSlug: providerSlug.value
}))

useSchemaOrg([
  defineWebPage({
    name: () => page.value?.title || '',
    description: () => seoDescription.value,
    url: () => canonicalUrl.value,
    inLanguage: 'fr-FR',
    datePublished: () => page.value?.publishedAt,
    dateModified: () => page.value?.publishedAt
  }),
  defineBreadcrumb({ itemListElement: breadcrumbItems.value })
])

// Navigation
const { menuPages } = await usePublicPagesMenu(providerSlug.value)
const homeBaseLinks = [
  { label: 'Accompagnement', href: '#accompagnement' },
  { label: 'Tarifs', href: '#tarifs' },
  { label: 'Témoignages', href: '#temoignages' },
  { label: 'Qui suis-je', href: '#qui-suis-je' }
]
const adjustedHomeLinks = adjustHomeAnchorLinks(homeBaseLinks, false, `/coach/${providerSlug.value}`)
const dynamicLinks = formatPageNavLinks(menuPages.value, `/coach/${providerSlug.value}`)

setPublicHeader({
  variant: 'coach',
  layoutStyle: 'dock',
  brandLabel: 'Keova',
  brandTo: '/',
  showBrandIcon: true,
  navLinks: [...adjustedHomeLinks, ...dynamicLinks],
  loginLabel: 'Se connecter',
  loginTo: '/login',
  ctaLabel: 'Réserver',
  ctaTo: `/coach/${providerSlug.value}/onboarding/discovery`
})
</script>

<template>
  <div
    v-if="page"
    :class="['w-full max-w-4xl mx-auto px-4 sm:px-6', DOCK_CLEARANCE_CLASSES]"
  >
    <header class="mb-8 sm:mb-12 text-center sm:text-left">
      <h1 class="font-heading text-3xl sm:text-4xl lg:text-5xl font-semibold text-text-primary tracking-tight">
        {{ page.title }}
      </h1>
    </header>

    <PageBlockRenderer :blocks="page.contentBlocks" />
  </div>
</template>
