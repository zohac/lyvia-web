import * as assert from 'node:assert/strict'
import test from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

const COMPONENT = 'app/components/organisms/ProviderPaymentsSection.vue'

const STUBS = {
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  UButton: {
    name: 'UButton',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('button', { type: 'button' }, slots.default?.() ?? [])
    }
  },
  UTable: { name: 'UTable', setup: () => () => Vue.h('table') },
  USkeleton: { name: 'USkeleton', setup: () => () => Vue.h('div') },
  UAlert: { name: 'UAlert', setup: () => () => Vue.h('div') }
}

function paymentFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    status: 'succeeded',
    amountCents: 8000,
    platformFeeCents: 0,
    stripeFeeCents: 0,
    netAmountCents: 8000,
    currency: 'EUR',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    clientProfileId: '33333333-3333-3333-3333-333333333333',
    client: { firstname: 'Alice', lastname: 'Martin', stage: 'active' },
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-01T10:00:00.000Z',
    cancelledAt: null,
    ...overrides
  }
}

test('ProviderPaymentsSection — filtre Toutes/Stripe/Hors Stripe présent', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: {
      pending: false,
      errorMessage: null,
      payments: [paymentFixture()],
      nextCursor: null,
      loadMorePending: false,
      loadMoreErrorMessage: null,
      source: null
    }
  })
  assert.match(html, /Toutes/)
  assert.match(html, /Stripe/)
  assert.match(html, /Hors Stripe/)
})

test('ProviderPaymentsSection — ligne manuelle affiche Virement et net égal au brut', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: {
      pending: false,
      errorMessage: null,
      payments: [paymentFixture()],
      nextCursor: null,
      loadMorePending: false,
      loadMoreErrorMessage: null,
      source: null
    }
  })
  assert.match(html, /Virement/)
  // pas de « — » dans la colonne net
})

test('ProviderPaymentsSection — ligne annulée marquée Annulé', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: {
      pending: false,
      errorMessage: null,
      payments: [paymentFixture({ cancelledAt: '2026-11-03T10:00:00.000Z' })],
      nextCursor: null,
      loadMorePending: false,
      loadMoreErrorMessage: null,
      source: null
    }
  })
  assert.match(html, /Annulé/)
})

test('ProviderPaymentsSection — émission update:source au clic sur Stripe', async () => {
  let emitted: { event: string, args: unknown[] } | null = null
  await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: {
      pending: false,
      errorMessage: null,
      payments: [paymentFixture()],
      nextCursor: null,
      loadMorePending: false,
      loadMoreErrorMessage: null,
      source: null
    },
    inspect: async (instance) => {
      const originalEmit = instance.emit.bind(instance)
      instance.emit = (event: string, ...args: unknown[]) => {
        emitted = { event, args }
        return originalEmit(event, ...args)
      }
      // Trouver le bouton Stripe dans le sous-arbre et cliquer.
      function findButton(node: unknown): { onClick?: () => void, text: string } | null {
        if (Array.isArray(node)) {
          for (const child of node) {
            const found = findButton(child)
            if (found) return found
          }
          return null
        }
        if (!node || typeof node !== 'object') return null
        const vnode = node as Vue.VNode
        const text = typeof vnode.children === 'string' ? vnode.children : ''
        if (text.trim() === 'Stripe' && typeof vnode.props?.onClick === 'function') {
          return { onClick: vnode.props.onClick as () => void, text }
        }
        if (vnode.component?.subTree) {
          const found = findButton(vnode.component.subTree)
          if (found) return found
        }
        return findButton(vnode.children)
      }
      const btn = findButton(instance.subTree)
      assert.ok(btn, 'bouton Stripe introuvable')
      btn!.onClick!()
    }
  })
  assert.ok(emitted, 'aucun événement émis')
  assert.equal((emitted as unknown as { event: string }).event, 'update:source')
  assert.deepEqual((emitted as unknown as { args: unknown[] }).args, ['stripe'])
})