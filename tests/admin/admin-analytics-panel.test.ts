/**
 * `phs-4-web` — `AdminAnalyticsPanel` : les deux volumes (Stripe / hors Stripe)
 * sont affichés **séparément**, avec leur montant, rendus par le vrai SFC et
 * son vrai `KpiCard` (pas un stub qui recopierait le formatage).
 *
 * Mutation tuées :
 * - retirer la carte `revenueManual` → le libellé et le montant hors Stripe
 *   disparaissent ;
 * - brancher `revenueStripe` sur `revenueManual` (ou l'inverse) → les montants
 *   attendus s'inversent ;
 * - passer la valeur de `revenue` dans les deux cartes → les deux montants
 *   deviennent 50,00 € et rougissent.
 */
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

async function renderPanel(): Promise<string> {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    mocks: {
      '~/services/api/apiFetch': { apiFetch: async () => buildData() }
    },
    globals: {
      ...Vue,
      apiFetch: async () => buildData(),
      useAsyncData: async (_key: string, handler: () => Promise<unknown>) => {
        const data = Vue.ref(await handler())
        return { data, status: Vue.ref('success'), refresh: async () => {} }
      }
    }
  })
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

/** Le bloc de la carte KPI portant ce libellé (KpiCard est un composant réel). */
function card(html: string, label: string): string | null {
  const index = html.indexOf(label)
  if (index === -1) return null
  const nextCard = html.indexOf('rounded-3xl border', index + label.length)
  return html.slice(index, nextCard === -1 ? index + 900 : nextCard)
}

test('AdminAnalyticsPanel — affiche les deux volumes Stripe et hors Stripe, séparément', async () => {
  const html = await renderPanel()

  const stripe = card(html, 'Revenus Stripe')
  const manual = card(html, 'Revenus hors Stripe')

  assert.ok(stripe, 'la carte « Revenus Stripe » est absente')
  assert.ok(manual, 'la carte « Revenus hors Stripe » est absente')
  assert.match(stripe!, /30,00/, 'la carte Stripe doit porter le volume Stripe (3000 centimes)')
  assert.match(manual!, /20,00/, 'la carte hors Stripe doit porter le volume hors Stripe (2000 centimes)')
  assert.doesNotMatch(stripe!, /20,00/, 'les deux volumes sont inversés')
  assert.doesNotMatch(manual!, /30,00/, 'les deux volumes ne sont pas séparés')
})

test('AdminAnalyticsPanel — le total reste distinct des deux volumes', async () => {
  const html = await renderPanel()
  const total = card(html, 'Revenus plateforme')
  assert.ok(total)
  assert.match(total!, /50,00/)
})

test('AdminAnalyticsPanel — aucun NaN ni null affiché', async () => {
  const html = await renderPanel()
  assert.doesNotMatch(html, /NaN/)
  assert.doesNotMatch(html, />\s*null\s*</)
  assert.doesNotMatch(html, />\s*undefined\s*</)
})
