import * as assert from 'node:assert/strict'
import * as Vue from 'vue'
import test, { describe } from 'node:test'

import * as apiErrorModule from '../../app/services/api/api-error'
import { renderSfc } from '../helpers/render-sfc'

/**
 * Hotfix 29 — une API qui ne répond pas ne fait pas disparaître une praticienne.
 *
 * Les vraies pages tournent avec les vrais composables de chargement ; seuls le réseau et les
 * auto-imports de Nuxt sont remplacés. `useAsyncData` garde l'erreur du chargement dans `error`
 * sans la relancer, comme celui de Nuxt : c'est là que la cause se perdait.
 */

const PAGES = [
  { file: 'app/pages/coach/[slug]/index.vue', url: 'https://keova.fr/coach/sophie-jouan', params: { slug: 'sophie-jouan' } },
  { file: 'app/pages/coach/[slug]/onboarding/discovery.vue', url: 'https://keova.fr/coach/sophie-jouan/onboarding/discovery', params: { slug: 'sophie-jouan' } },
  { file: 'app/pages/coach/[slug]/[pageSlug].vue', url: 'https://keova.fr/coach/sophie-jouan/tarifs', params: { slug: 'sophie-jouan', pageSlug: 'tarifs' } },
  { file: 'app/pages/index.vue', url: 'https://sophiejouan.test/', params: {} },
  { file: 'app/pages/onboarding/discovery.vue', url: 'https://sophiejouan.test/onboarding/discovery', params: {} }
]

type PageError = { statusCode: number, statusMessage?: string, fatal?: boolean }

/** Le contenu de l'erreur voyage dans son message : `renderSfc` ne rend que le texte de l'erreur levée. */
const createError = (input: PageError) => Object.assign(new Error(JSON.stringify(input)), input)

async function useAsyncData(_key: string, handler: () => Promise<unknown>, options: { default?: () => unknown } = {}) {
  const fallback = options.default?.()
  try {
    return { data: Vue.ref(await handler()), error: Vue.ref(null), status: Vue.ref('success') }
  } catch (err) {
    return { data: Vue.ref(fallback), error: Vue.ref(err), status: Vue.ref('error') }
  }
}

/** Pose les auto-imports de Nuxt sur `globalThis` : `renderSfc` ne les donne qu'aux pages, pas aux composables. */
async function withNuxtGlobals<T>(globals: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
  const before = Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
  Object.assign(globalThis, globals)
  try {
    return await run()
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  }
}

/** Ouvre une page pendant que l'API répond `statusCode` ; rend l'erreur que la page a levée. */
async function openPage(page: typeof PAGES[number], statusCode: number, code: string): Promise<PageError> {
  const componentMock = { __esModule: true, default: Vue.defineComponent({ setup: () => () => Vue.h('div') }) }
  const globals = {
    computed: Vue.computed,
    ref: Vue.ref,
    watch: Vue.watch,
    createError,
    useAsyncData,
    definePageMeta: () => {},
    useRoute: () => ({ params: page.params, query: {} }),
    useRequestURL: () => new URL(page.url),
    useRuntimeConfig: () => ({ public: { platformDomain: 'keova.fr', platformDomainB2B: 'keova.app' } })
  }
  const mocks = {
    '~/services/api/api-error': apiErrorModule,
    '~/services/api/apiFetch': {
      apiFetch: async () => { throw new apiErrorModule.ApiFetchError({ statusCode, code, message: 'simulé' }) }
    },
    '~/features/seo/useGlobalSchemaOrg': { useGlobalSchemaOrg: async () => {} },
    '~/composables/usePublicPagesMenu': { usePublicPagesMenu: async () => ({ menuPages: Vue.ref([]) }) },
    '~/components/organisms/DiscoveryBookingWizard.vue': componentMock,
    '~/components/templates/CoachPublicPageTemplate.vue': componentMock,
    '~/components/templates/MarketingLandingB2B.vue': componentMock,
    '~/components/templates/MarketingLandingB2C.vue': componentMock,
    '~/components/templates/coach-pages/CoachPageHub.vue': componentMock,
    '~/components/molecules/PageBlockRenderer.vue': componentMock
  }

  let failure = 'la page s\'est affichée sans praticienne'
  await withNuxtGlobals(globals, () => renderSfc(page.file, { mocks, globals })).catch((err: Error) => {
    failure = err.message
  })
  const thrown = /error in setup function: Error: (\{.*\})/.exec(failure)
  if (!thrown) throw new Error(`${page.file} : ${failure}`)
  return JSON.parse(thrown[1]) as PageError
}

describe('hotfix 29 — API indisponible ou praticienne inconnue', () => {
  for (const page of PAGES) {
    for (const [statusCode, code] of [[0, 'UNKNOWN_ERROR'], [429, 'UNKNOWN_ERROR'], [500, 'INTERNAL_ERROR'], [502, 'UNKNOWN_ERROR']] as const) {
      test(`${page.file} : API en ${statusCode || 'silence'} → 503`, async () => {
        const error = await openPage(page, statusCode, code)
        assert.equal(error.statusCode, 503)
        assert.equal(error.statusMessage, 'Une erreur est survenue')
        assert.equal(error.fatal, true, 'sans fatal, la page d\'erreur ne s\'affiche pas en navigation dans l\'app')
      })
    }

    for (const [statusCode, code] of [[404, 'TENANT_NOT_FOUND'], [422, 'SLUG_REQUIRED']] as const) {
      test(`${page.file} : praticienne inconnue (${statusCode} ${code}) → 404`, async () => {
        const error = await openPage(page, statusCode, code)
        assert.equal(error.statusCode, 404)
        assert.equal(error.statusMessage, 'Coach introuvable')
      })
    }
  }
})
