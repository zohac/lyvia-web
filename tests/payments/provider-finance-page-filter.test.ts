/**
 * `phs-4-web` — la page Finance, montée : le câblage du filtre entre la page et
 * la section est **exécuté**, pas lu.
 *
 * AGENTS §11.6 : « une page qui câble des handlers doit être montée par un
 * test ». La page réelle est rendue ici ; seuls `useProviderFinance` (qui lit
 * les auto-imports Nuxt) et la frontière réseau des paiements sont doublés. Le
 * composable des paiements, sa machine et `ProviderPaymentsSection` sont le vrai
 * code.
 *
 * Le déclencheur du rafraîchissement (`watch` de la machine) est prouvé par
 * `create-provider-payments-list.test.ts` : sous `renderToString`, un watcher
 * créé dans un module du dépôt pendant un `setup` asynchrone ne voit pas la
 * mutation d'un `ref` du SFC. Ici on prouve donc, par exécution :
 *  - la section reçoit l'état du filtre (`:source`) ;
 *  - la page écoute l'événement de la section (`onUpdate:source`) ;
 *  - l'appeler met bien à jour l'état de la page.
 *
 * Mutation tuées :
 * - retirer `@update:source="paymentSource = $event"` → plus de prop
 *   `onUpdate:source` sur la section, la page ne bouge plus ;
 * - figer `:source="null"` → la prop ne suit plus l'état de la page.
 */
import * as assert from 'node:assert/strict'
import test from 'node:test'
import * as path from 'node:path'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

const PAGE = 'app/pages/provider/finance.vue'

const FINANCE_COMPOSABLE = path.join(process.cwd(), 'app/features/finance/useProviderFinance.ts')
const PAYMENTS_SERVICE = path.join(process.cwd(), 'app/features/payments/services/provider-payments.service.ts')
const FLOW_MODAL = path.join(process.cwd(), 'app/components/organisms/ProviderManualPaymentFlowModal.vue')

const STUBS = {
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  UButton: {
    name: 'UButton',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('button', { type: 'button' }, slots.default?.() ?? [])
    }
  },
  UCard: {
    name: 'UCard',
    setup(_props: unknown, { slots }: { slots: { header?: () => Vue.VNodeChild, default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('div', {}, [slots.header?.() ?? [], slots.default?.() ?? []])
    }
  },
  UAlert: {
    name: 'UAlert',
    props: ['title', 'description'],
    setup(props: { title?: string, description?: string }) {
      return () => Vue.h('div', { 'data-alert': '' }, `${props.title ?? ''} ${props.description ?? ''}`)
    }
  },
  USkeleton: { name: 'USkeleton', setup: () => () => Vue.h('div') },
  UTable: { name: 'UTable', setup: () => () => Vue.h('table') },
  AtomsDsPageHeader: {
    name: 'AtomsDsPageHeader',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild, actions?: () => Vue.VNodeChild } }) {
      return () => Vue.h('header', {}, [slots.actions?.() ?? [], slots.default?.() ?? []])
    }
  },
  AtomsDsErrorState: { name: 'AtomsDsErrorState', setup: () => () => Vue.h('div') }
}

function financeSummary() {
  return {
    timezone: 'Europe/Paris',
    stripe: {
      stripeAccountId: null,
      chargesEnabled: false,
      payoutsEnabled: false,
      detailsSubmitted: false,
      requirementsDue: [],
      requirementsEventuallyDue: [],
      requirementsPastDue: [],
      disabledReason: null,
      onboardingCompletedAt: null
    },
    payouts: { pendingPayoutCents: 0, pendingPayoutCount: 0 },
    balance: { source: 'shadow', pendingCents: 0, currency: 'EUR' }
  }
}

/**
 * `useProviderFinance` est doublé : il lit les auto-imports Nuxt (`ref`,
 * `computed`), que le harnais ne fournit qu'aux SFC.
 */
function financeComposable() {
  const summary = Vue.ref(financeSummary())
  return {
    pending: Vue.ref(false),
    errorMessage: Vue.ref<string | null>(null),
    summary,
    uiState: Vue.computed(() => ({
      kind: 'start',
      stripe: summary.value.stripe,
      pendingPayoutCents: 0,
      pendingPayoutCount: 0,
      timezone: 'Europe/Paris'
    })),
    requirementSteps: Vue.ref([]),
    requirementAlerts: Vue.computed(() => []),
    refresh: async () => {},
    startConnect: async () => {},
    actionPending: Vue.ref(false),
    actionErrorMessage: Vue.ref<string | null>(null),
    clearActionError: () => {}
  }
}

function paymentItem(id: string) {
  return {
    id,
    status: 'succeeded',
    amountCents: 8000,
    platformFeeCents: 0,
    stripeFeeCents: 0,
    netAmountCents: 8000,
    currency: 'EUR',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    clientProfileId: 'client-1',
    client: { firstname: 'Alice', lastname: 'Martin', stage: 'active' },
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-01T10:00:00.000Z',
    cancelledAt: null
  }
}

/** Instance de `ProviderPaymentsSection` telle que la page l'a rendue. */
function findSection(
  node: unknown
): { props: Record<string, unknown>, instance: Vue.ComponentInternalInstance } | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findSection(child)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== 'object') return null
  const vnode = node as Vue.VNode
  const props = (vnode.props ?? {}) as Record<string, unknown>
  if ('onUpdate:source' in props || 'onLoadMore' in props) {
    return { props, instance: vnode.component as Vue.ComponentInternalInstance }
  }
  if (vnode.component?.subTree) {
    const found = findSection(vnode.component.subTree)
    if (found) return found
  }
  return findSection(vnode.children)
}

test('finance.vue — la page transmet le filtre à la section et suit son événement', async () => {
  const calls: Array<Record<string, unknown>> = []
  const paymentsService = {
    listProviderPayments: async (query: Record<string, unknown>) => {
      calls.push(query)
      return { payments: [paymentItem('a')], page: { limit: 20, nextCursor: null } }
    }
  }

  let captured: Vue.ComponentInternalInstance | null = null

  await renderSfc(PAGE, {
    stubs: STUBS,
    mocks: {
      [FINANCE_COMPOSABLE]: { useProviderFinance: async () => financeComposable() },
      [PAYMENTS_SERVICE]: paymentsService,
      // Le parcours de paiement manuel a son propre test
      // (`provider-finance-manual-payment-entry.test.ts`) : ici seule la
      // transmission du filtre est prouvée.
      [FLOW_MODAL]: {
        name: 'ProviderManualPaymentFlowModal',
        props: ['open', 'consultationPricePlansById', 'timeZone'],
        setup: () => () => Vue.h('div', { 'data-stub': 'ManualPaymentFlowModal' })
      }
    },
    globals: {
      ...Vue,
      useToast: () => ({ add: () => {} }),
      useRoute: () => ({ query: {}, path: '/provider/finance' }),
      useRouter: () => ({ replace: async () => {} }),
      useCookie: () => Vue.ref(null),
      definePageMeta: () => {}
    },
    inspect: (instance) => {
      captured = instance
    }
  })

  // La page a chargé la première page sans filtre (« Toutes »).
  assert.equal(calls.length, 1, 'la page doit charger la première page au montage')
  assert.deepEqual(calls[0], { limit: 20 })

  assert.ok(captured, 'instance de page absente après rendu')
  const section = findSection(captured!.subTree)
  assert.ok(section, 'la page ne rend pas ProviderPaymentsSection')

  // `:source` est branché sur l'état de la page.
  assert.equal(section!.props.source, null, 'la section doit recevoir le filtre courant de la page')

  // `@update:source` est écouté et met à jour l'état de la page.
  const handler = section!.props['onUpdate:source']
  assert.equal(typeof handler, 'function', 'la page doit écouter l\'événement de filtre')
  ;(handler as (value: unknown) => void)('manual')

  const state = (captured as unknown as { setupState: Record<string, unknown> }).setupState
  assert.equal(state.paymentSource, 'manual', 'le filtre émis par la section doit devenir l\'état de la page')
  assert.ok(!('source' in calls[0]!), 'la requête initiale ne doit pas porter de `source`')
})
