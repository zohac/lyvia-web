import * as assert from 'node:assert/strict'
import test from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

const COMPONENT = 'app/components/molecules/PaymentLine.vue'

const STUBS = {
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  UBadge: {
    name: 'UBadge',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('span', {}, slots.default?.() ?? [])
    }
  },
  UButton: {
    name: 'UButton',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('button', {}, slots.default?.() ?? [])
    }
  }
}

function manualPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    amountCents: 8000,
    currency: 'EUR',
    status: 'succeeded',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-01T10:00:00.000Z',
    cancelledAt: null,
    netAmountCents: 8000,
    ...overrides
  }
}

function stripePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-2222-2222-222222222222',
    amountCents: 8000,
    currency: 'EUR',
    status: 'succeeded',
    receiptUrl: null,
    createdAt: '2026-11-02T10:00:00.000Z',
    source: 'stripe',
    method: null,
    receivedAt: null,
    cancelledAt: null,
    netAmountCents: 7500,
    ...overrides
  }
}

test('PaymentLine — ligne manuelle affiche le mode et un net égal au brut', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: { payment: manualPayment() }
  })
  assert.match(html, /Virement/)
  assert.match(html, /80,00/)
  assert.doesNotMatch(html, /Vous recevez[^<]*—/)
})

test('PaymentLine — ligne Stripe garde son net calculé', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: { payment: stripePayment() }
  })
  assert.match(html, /75,00/)
})

test('PaymentLine — ligne annulée marquée Annulé', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: { payment: manualPayment({ cancelledAt: '2026-11-03T10:00:00.000Z' }) }
  })
  assert.match(html, /Annulé/)
})

test('PaymentLine — ligne manuelle avec net null affiche le brut (jamais —)', async () => {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: { payment: manualPayment({ netAmountCents: undefined }) }
  })
  assert.match(html, /80,00/)
  // Le net affiché (Vous recevez) ne doit pas être « — ».
  assert.doesNotMatch(html, /Vous recevez[^<]*—/)
})