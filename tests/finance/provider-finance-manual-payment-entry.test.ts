/**
 * `phs-7-web` — Finance MONTÉE : le second point d'entrée du paiement manuel.
 *
 * La franchise est lue au montage et **fail-closed** : sans `active === true`,
 * le bouton n'est pas proposé (l'API refuserait en 422). Le succès rafraîchit
 * la liste des paiements, et le toast suit la réponse — jamais la relecture.
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer `v-if="vatFranchiseActive"` → bouton proposé sans déclaration ;
 *  - retirer la garde de `openManualPayment` → la modale s'ouvre sans franchise ;
 *  - appeler `finance.refresh()` au lieu de `payments.refresh()` → mauvais panneau ;
 *  - placer le toast après `payments.refresh()` dans le même `try` → un échec de
 *    relecture démentirait un paiement enregistré.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'

const PAGE = 'app/pages/provider/finance.vue'

const FINANCE_COMPOSABLE = path.resolve(process.cwd(), 'app/features/finance/useProviderFinance.ts')
const PAYMENTS_COMPOSABLE = path.resolve(process.cwd(), 'app/features/payments/useProviderPayments.ts')
const STRIPE_LINKS = path.resolve(process.cwd(), 'app/features/stripe/useStripeLinks.ts')
const VAT_SERVICE = path.resolve(process.cwd(), 'app/features/vat-franchise/services/vat-franchise.service.ts')
const PRICING_SERVICE = path.resolve(process.cwd(), 'app/features/pricing/services/provider-consultation-pricing.service.ts')
const PAYMENTS_SECTION = path.resolve(process.cwd(), 'app/components/organisms/ProviderPaymentsSection.vue')
const FLOW_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderManualPaymentFlowModal.vue')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

const FlowModalStub = {
  name: 'ProviderManualPaymentFlowModal',
  props: {
    open: { type: Boolean, default: false },
    consultationPricePlansById: { type: Object, default: () => ({}) },
    timeZone: { type: String, default: 'Europe/Paris' }
  },
  emits: ['recorded', 'update:open'],
  setup: (props: Record<string, unknown>, { emit }: { emit: (event: string, ...args: unknown[]) => void }) => () =>
    Vue.h('div', {
      'data-stub': 'ManualPaymentFlowModal',
      'data-open': String(props.open ?? false),
      'data-plans': String(Object.keys(props.consultationPricePlansById as object).length)
    }, [
      Vue.h('button', {
        'data-stub': 'emit-recorded',
        'onClick': () => emit('recorded', {
          appointmentId: 'appt-1',
          response: {
            paymentId: 'pay-1',
            appointmentId: 'appt-1',
            amountCents: 6000,
            receivedAt: '2026-11-30T12:00:00.000Z'
          }
        })
      }, 'émettre recorded')
    ])
}

const STUBS = {
  UButton: {
    name: 'UButton',
    props: {
      color: { type: String, default: undefined },
      variant: { type: String, default: undefined },
      size: { type: String, default: undefined },
      icon: { type: String, default: '' },
      loading: { type: Boolean, default: false },
      disabled: { type: Boolean, default: false },
      to: { type: String, default: undefined },
      external: { type: Boolean, default: false },
      target: { type: String, default: undefined },
      rel: { type: String, default: undefined }
    },
    emits: ['click'],
    setup: (props: Record<string, unknown>, { slots, emit }: { slots: SlotMap, emit: (event: string) => void }) => () =>
      Vue.h('button', {
        'data-stub': 'UButton',
        'data-icon': String(props.icon ?? ''),
        'disabled': Boolean(props.disabled),
        'onClick': () => { if (!props.disabled) emit('click') }
      }, slots.default?.() ?? [])
  },
  UCard: {
    name: 'UCard',
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('div', { 'data-stub': 'UCard' }, [
        ...(slots.header?.() ?? []),
        ...(slots.default?.() ?? [])
      ])
  },
  UAlert: {
    name: 'UAlert',
    props: ['color', 'variant', 'title', 'description', 'icon'],
    setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' })
  },
  USkeleton: {
    name: 'USkeleton',
    setup: () => () => Vue.h('span', { 'data-stub': 'USkeleton' })
  },
  AtomsDsPageHeader: {
    name: 'AtomsDsPageHeader',
    props: ['title', 'subtitle', 'accentBar'],
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('header', { 'data-stub': 'AtomsDsPageHeader' }, [
        ...(slots.actions?.() ?? []),
        ...(slots.back?.() ?? [])
      ])
  },
  AtomsDsErrorState: {
    name: 'AtomsDsErrorState',
    props: ['message'],
    setup: () => () => Vue.h('div', { 'data-stub': 'AtomsDsErrorState' })
  }
} as unknown as Record<string, Record<string, unknown>>

interface SfcInstance {
  render: (...args: unknown[]) => Vue.VNode
  proxy: unknown
  props: Record<string, unknown>
  setupState: Record<string, unknown>
  data: Record<string, unknown>
  ctx: Record<string, unknown>
}

interface Mounted {
  html: string
  notices: Array<{ title?: string, description?: string, color?: string }>
  calls: { franchise: number, pricing: number, financeRefresh: number, paymentsRefresh: number }
  state: () => Record<string, unknown>
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
  mount: () => Promise<void>
}

interface Behaviour {
  franchise?: () => Promise<{ active: boolean, declaredAt: string | null }>
}

async function mountPage(behaviour: Behaviour = {}): Promise<Mounted> {
  const notices: Mounted['notices'] = []
  const calls = { franchise: 0, pricing: 0, financeRefresh: 0, paymentsRefresh: 0 }
  const mountedHooks: Array<() => unknown> = []
  const franchise = behaviour.franchise ?? (async () => ({ active: true, declaredAt: '2026-11-01T10:00:00.000Z' }))

  const financeState = {
    uiState: Vue.ref(null),
    summary: Vue.ref(null),
    pending: Vue.ref(false),
    errorMessage: Vue.ref<string | null>(null),
    actionErrorMessage: Vue.ref<string | null>(null),
    requirementAlerts: Vue.ref([]),
    actionPending: Vue.ref(false),
    refresh: async () => { calls.financeRefresh += 1 },
    clearActionError: () => {},
    startConnect: async () => {}
  }

  const paymentsState = {
    pending: Vue.ref(false),
    errorMessage: Vue.ref<string | null>(null),
    payments: Vue.ref([]),
    nextCursor: Vue.ref<string | null>(null),
    loadMorePending: Vue.ref(false),
    loadMoreErrorMessage: Vue.ref<string | null>(null),
    refresh: async () => { calls.paymentsRefresh += 1 },
    loadMore: async () => {}
  }

  let instance: SfcInstance | undefined
  const html = await renderSfc(PAGE, {
    globals: {
      ...Vue,
      definePageMeta: () => {},
      useRoute: () => ({ path: '/provider/finance', query: {} }),
      useRouter: () => ({ replace: async () => {} }),
      useCookie: () => Vue.ref(null),
      useToast: () => ({ add: (notice: { title?: string, description?: string, color?: string }) => notices.push(notice) }),
      onMounted: (hook: () => unknown) => { mountedHooks.push(hook) }
    },
    mocks: {
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [FINANCE_COMPOSABLE]: { useProviderFinance: async () => financeState },
      [PAYMENTS_COMPOSABLE]: { useProviderPayments: async () => paymentsState },
      [STRIPE_LINKS]: { useStripeLinks: () => ({ paymentsUrl: 'https://stripe.test/payments' }) },
      [VAT_SERVICE]: {
        getVatFranchise: async () => {
          calls.franchise += 1
          return await franchise()
        }
      },
      [PRICING_SERVICE]: {
        listMyConsultationPricePlans: async () => {
          calls.pricing += 1
          return {
            providerId: 'provider-1',
            currency: 'EUR',
            plans: [{
              id: 'plan-60',
              label: 'Consultation 60 min',
              sortOrder: 1,
              durationMinutes: 60,
              amountCents: 6000,
              bufferAfterMinutes: 0,
              isActive: true
            }]
          }
        }
      },
      [PAYMENTS_SECTION]: {
        name: 'ProviderPaymentsSection',
        props: ['pending', 'errorMessage', 'payments', 'nextCursor', 'loadMorePending', 'loadMoreErrorMessage', 'source'],
        emits: ['refresh', 'load-more', 'update:source'],
        setup: () => () => Vue.h('div', { 'data-stub': 'ProviderPaymentsSection' })
      },
      [FLOW_MODAL]: FlowModalStub
    },
    stubs: STUBS,
    inspect: (rendered) => { instance = rendered as unknown as SfcInstance }
  })

  assert.ok(instance, 'instance de la page Finance absente après rendu')
  const current = (): SfcInstance => {
    if (!instance) throw new Error('instance SFC absente')
    return instance
  }

  async function renderNow(): Promise<{ html: string, all: Vue.VNode[] }> {
    const self = current()
    let tree: Vue.VNode | undefined
    const render = self.render
    const app = Vue.createSSRApp(Vue.defineComponent({
      render: () => (tree = render.call(self.proxy, self.proxy, [], self.props, self.setupState, self.data, self.ctx))
    }))
    app.component('UIcon', {
      name: 'UIcon',
      props: ['name', 'class'],
      setup: () => () => Vue.h('i', { 'data-stub': 'UIcon' })
    })
    for (const [name, stub] of Object.entries(STUBS)) app.component(name, stub as Vue.Component)
    const renderedHtml = await renderToString(app)
    return { html: renderedHtml, all: collect(tree) }
  }

  return {
    html,
    notices,
    calls,
    state: () => current().setupState,
    view: renderNow,
    async mount() {
      assert.equal(mountedHooks.length, 1)
      mountedHooks[0]!()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
  }
}

function actionButton(all: Vue.VNode[]): Vue.VNode | undefined {
  return all.find(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && collect(vnode).some(child => (child.props ?? {}).name === 'lucide:hand-coins')
  )
}

function stubByName(all: Vue.VNode[], name: string): Vue.VNode | undefined {
  return all.find(vnode => (vnode.props ?? {})['data-stub'] === name)
}

describe('phs-7-web — Finance montée : paiement manuel', () => {
  test('avec franchise active, le bouton charge les tarifs et ouvre le parcours', async () => {
    const page = await mountPage()
    await page.mount()

    assert.equal(page.calls.franchise, 1)
    assert.equal(page.calls.pricing, 1)

    const { html, all } = await page.view()
    assert.match(html, /Enregistrer un paiement/)

    const button = actionButton(all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const after = await page.view()
    const modal = stubByName(after.all, 'ManualPaymentFlowModal')
    if (!modal) assert.fail('le parcours de paiement doit être monté')
    assert.equal((modal.props ?? {})['data-open'], 'true')
    assert.equal((modal.props ?? {})['data-plans'], '1', 'l’index des tarifs part vers le parcours')
  })

  test('franchise inactive : aucun bouton, même par appel direct', async () => {
    const page = await mountPage({ franchise: async () => ({ active: false, declaredAt: null }) })
    await page.mount()

    const { html } = await page.view()
    assert.equal(/Enregistrer un paiement/.test(html), false)

    ;(page.state().openManualPayment as () => void)()
    const after = await page.view()
    assert.equal((stubByName(after.all, 'ManualPaymentFlowModal')?.props ?? {})['data-open'], 'false')
  })

  test('GET de franchise en échec : aucun bouton (fail-closed)', async () => {
    const page = await mountPage({
      franchise: async () => {
        throw new Error('réseau')
      }
    })
    await page.mount()

    const { html } = await page.view()
    assert.equal(/Enregistrer un paiement/.test(html), false)

    ;(page.state().openManualPayment as () => void)()
    const after = await page.view()
    assert.equal((stubByName(after.all, 'ManualPaymentFlowModal')?.props ?? {})['data-open'], 'false')
  })

  test('un encaissement réussi produit un toast et rafraîchit la liste des paiements', async () => {
    const page = await mountPage()
    await page.mount()

    const initial = await page.view()
    const button = actionButton(initial.all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const opened = await page.view()
    const recorded = stubByName(opened.all, 'emit-recorded')
    if (!recorded) assert.fail('le parcours doit exposer `recorded`')
    fire(recorded, 'onClick')
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    assert.equal(page.notices.length, 1)
    assert.equal(page.notices[0]?.title, 'Paiement enregistré')
    assert.equal(page.notices[0]?.color, 'success')
    assert.equal(page.calls.paymentsRefresh, 1, 'la liste des paiements se rafraîchit')
    assert.equal(page.calls.financeRefresh, 0, 'les fonds Stripe ne sont pas la liste des paiements')
    assert.equal(page.state().manualPaymentOpen, false)
  })
})
