/**
 * `phs-6-web` — `pages/client/account.vue` MONTÉE : la section Paiements rend
 * bien une ligne manuelle, sans lien de reçu (AC-1).
 *
 * `AGENTS.md` §11.6 : « A page that wires uploads or handlers must be mounted
 * by a test ». Les tests existants de `account.vue` lisent sa source ; celui-ci
 * exécute le rendu de la page réelle, avec `UTabs` remplacé par un stub qui
 * rend le slot `#paiements` — retirer le panneau du slot, ou le laisser hors du
 * rendu, fait échouer ce test.
 *
 * Mutations tuées :
 * - retirer `<ClientPaymentsPanel />` du slot `#paiements` → plus aucune ligne ;
 * - revenir à un reçu « Bientôt disponible » sur une ligne manuelle → le HTML
 *   porte la mention interdite.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import test, { describe } from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

import type { ClientPaymentListItem } from '../../app/features/payments/api/client-payments.contract'

const PAGE = 'app/pages/client/account.vue'

const USE_CLIENT_ACCOUNT = path.resolve(process.cwd(), 'app/features/account/useClientAccount.ts')
const USE_AUTH_ACTIONS = path.resolve(process.cwd(), 'app/features/auth/useAuthActions.ts')
const USE_CLIENT_PAYMENTS = path.resolve(process.cwd(), 'app/features/payments/useClientPayments.ts')
const CLIENT_PREFERENCES_SECTION = path.resolve(process.cwd(), 'app/components/organisms/ClientPreferencesSection.vue')

function manualPayment(): ClientPaymentListItem {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    status: 'succeeded',
    amountCents: 8000,
    currency: 'EUR',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-02T09:00:00.000Z',
    cancelledAt: null
  }
}

const STUBS = {
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  USkeleton: { name: 'USkeleton', setup: () => () => Vue.h('div', { 'data-skeleton': '' }) },
  UInput: { name: 'UInput', setup: () => () => Vue.h('input') },
  UBadge: {
    name: 'UBadge',
    setup: (_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) =>
      () => Vue.h('span', { 'data-badge': '' }, slots.default?.() ?? [])
  },
  UCard: {
    name: 'UCard',
    setup: (_props: unknown, { slots }: { slots: Record<string, (() => Vue.VNodeChild) | undefined> }) =>
      () => Vue.h('div', { 'data-card': '' }, [
        slots.header?.(),
        slots.default?.(),
        slots.footer?.()
      ])
  },
  UButton: {
    name: 'UButton',
    props: ['variant', 'color', 'size', 'loading', 'leadingIcon', 'trailingIcon', 'label', 'type', 'disabled'],
    setup: (_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) =>
      () => Vue.h('button', { type: 'button' }, slots.default?.() ?? [])
  },
  AtomsDsEmptyState: {
    name: 'AtomsDsEmptyState',
    props: ['icon', 'title', 'description'],
    setup: (props: { title?: string }) => () => Vue.h('div', { 'data-empty-state': '' }, props.title ?? '')
  },
  AtomsDsErrorState: {
    name: 'AtomsDsErrorState',
    props: ['message'],
    setup: () => () => Vue.h('div', { 'data-error-state': '' })
  },
  /**
   * Stub de `UTabs` : rend le slot demandé et rien d'autre. `accounts.vue` en
   * passe trois, seul `#paiements` est monté ici.
   */
  UTabs: {
    name: 'UTabs',
    props: ['modelValue', 'items', 'variant', 'unmountOnHide'],
    setup(_props: unknown, { slots }: { slots: Record<string, (() => Vue.VNodeChild) | undefined> }) {
      return () => Vue.h('div', { 'data-tabs': '' }, [
        Vue.h('div', { 'data-slot': 'paiements' }, slots.paiements?.() ?? [])
      ])
    }
  }
}

describe('Mon compte cliente — section Paiements montée', () => {
  test('une ligne manuelle est rendue avec son mode et sans lien de reçu', async () => {
    const html = (await renderSfc(PAGE, {
      stubs: STUBS,
      globals: {
        ...Vue,
        definePageMeta: () => {},
        useRoute: () => ({ query: { tab: 'paiements' } }),
        useRouter: () => ({ replace: async () => {} }),
        useToast: () => ({ add: () => {} })
      },
      mocks: {
        [USE_CLIENT_ACCOUNT]: {
          useClientAccount: () => ({
            account: Vue.ref(null),
            loading: Vue.ref(false),
            saving: Vue.ref(false),
            error: Vue.ref<string | null>(null),
            fetchAccount: async () => {},
            updateAccount: async () => true
          })
        },
        [USE_AUTH_ACTIONS]: {
          useAuthActions: () => ({
            changingPassword: Vue.ref(false),
            requestingEmailChange: Vue.ref(false),
            changePassword: async () => ({ success: true }),
            requestEmailChange: async () => ({ success: true })
          })
        },
        [USE_CLIENT_PAYMENTS]: {
          useClientPayments: async () => ({
            pending: Vue.ref(false),
            errorMessage: Vue.ref<string | null>(null),
            payments: Vue.ref([manualPayment()]),
            nextCursor: Vue.ref<string | null>(null),
            loadMorePending: Vue.ref(false),
            loadMoreErrorMessage: Vue.ref<string | null>(null),
            refresh: async () => {},
            loadMore: async () => {}
          })
        },
        [CLIENT_PREFERENCES_SECTION]: {
          default: { name: 'ClientPreferencesSection', setup: () => () => Vue.h('div') }
        }
      }
    })).replace(/<!--[\s\S]*?-->/g, '').replace(/[\s\u00a0\u202f]/g, ' ')

    assert.match(html, /data-slot="paiements"/)
    assert.match(html, /Historique des paiements/, 'le panneau de paiements doit être monté')
    assert.match(html, /Virement/)
    assert.match(html, /80,00/)
    assert.doesNotMatch(html, /Voir le reçu/)
    assert.doesNotMatch(html, /Bientôt disponible/)
  })
})
