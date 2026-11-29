import * as assert from 'node:assert/strict'
import test from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

const COMPONENT = 'app/components/organisms/AdminAnalyticsPanel.vue'

const STUBS = {
  USkeleton: { name: 'USkeleton', setup: () => () => Vue.h('div') },
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  USelect: {
    name: 'USelect',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('select', {}, slots.default?.() ?? [])
    }
  },
  UInput: { name: 'UInput', setup: () => () => Vue.h('input') },
  UTable: { name: 'UTable', setup: () => () => Vue.h('table') },
  UButton: {
    name: 'UButton',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('button', {}, slots.default?.() ?? [])
    }
  },
  KpiCard: {
    name: 'KpiCard',
    props: ['label', 'value'],
    setup(props: { label?: string, value?: unknown }) {
      return () => Vue.h('div', { 'data-kpi': props.label }, props.label)
    }
  },
  AtomsDsErrorState: { name: 'AtomsDsErrorState', setup: () => () => Vue.h('div') },
  AtomsDsEmptyState: { name: 'AtomsDsEmptyState', setup: () => () => Vue.h('div') }
}

function kpi(value = 1000) {
  return { value, delta: 0 }
}

function buildData() {
  return {
    period: 'month',
    kpis: {
      visitors: kpi(10),
      pageViews: kpi(20),
      discoveryBooked: kpi(3),
      revenue: kpi(5000),
      revenueStripe: kpi(3000),
      revenueManual: kpi(2000)
    },
    topProviders: [],
    tenantStats: []
  }
}

test('AdminAnalyticsPanel — affiche les deux volumes Stripe et hors Stripe', async () => {
  // Le composant utilise useAsyncData global et apiFetch. On mocke via globals.
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    mocks: {
      '~/services/api/apiFetch': {
        apiFetch: async () => buildData()
      }
    },
    globals: {
      ...Vue,
      useAsyncData: async (_key: string, handler: () => Promise<unknown>) => {
        const data = Vue.ref(await handler())
        return { data, status: Vue.ref('success'), refresh: async () => {} }
      },
      watch: () => {}
    }
  })
  assert.match(html, /Revenus Stripe/)
  assert.match(html, /Revenus hors Stripe/)
})