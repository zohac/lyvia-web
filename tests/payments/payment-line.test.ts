/**
 * `phs-4-web` — `PaymentLine` : le mode, le net et la mention « Annulé » d'un
 * paiement, rendus par le vrai SFC (AGENTS §11.6 : un test monté, pas une regex
 * sur la source).
 *
 * Mutation tuées :
 * - retirer `resolvePaymentNetDisplay` de `PaymentLine` (revenir à
 *   `formatNetAmountCents`) → le net d'une ligne manuelle devient « — » ;
 * - retirer la branche `isCancelled` du statut → la ligne annulée repasse
 *   « Payé » ;
 * - annoncer le net d'une ligne annulée → le test « pas d'encaissement » rougit ;
 * - nommer le mode d'une ligne Stripe → « Carte » apparaît sous la date.
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

const COMPONENT = 'app/components/molecules/PaymentLine.vue'

const STUBS = {
  UIcon: { name: 'UIcon', setup: () => () => Vue.h('i') },
  UBadge: {
    name: 'UBadge',
    setup(_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) {
      return () => Vue.h('span', { 'data-badge': '' }, slots.default?.() ?? [])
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

async function render(payment: Record<string, unknown>): Promise<string> {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: { payment }
  })
  // Les commentaires de template contiennent les libellés (« Vous recevez ») et
  // feraient passer une assertion négative pour un rendu : on les retire.
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

/** « Vous recevez » suivi de son montant, sur la même ligne rendue. */
function netLine(html: string): string | null {
  const match = /Vous recevez[\s\S]{0,200}?<\/p>/.exec(html)
  return match ? match[0] : null
}

describe('PaymentLine — paiement manuel', () => {
  test('affiche le montant en net (frais à 0), jamais « — »', async () => {
    const html = await render(manualPayment())

    assert.match(html, /80,00/)
    const net = netLine(html)
    assert.ok(net, 'la ligne « Vous recevez » doit être rendue pour un paiement manuel')
    assert.match(net!, /80,00/)
    assert.doesNotMatch(net!, /—/)
  })

  test('un net absent du payload tombe sur le montant, jamais « — »', async () => {
    const html = await render(manualPayment({ netAmountCents: undefined }))
    const net = netLine(html)
    assert.ok(net)
    assert.match(net!, /80,00/)
  })

  for (const [method, label] of Object.entries({ bank_transfer: 'Virement', cheque: 'Chèque', cash: 'Espèces' })) {
    test(`nomme le mode « ${label} »`, async () => {
      const html = await render(manualPayment({ method }))
      assert.match(html, new RegExp(label))
    })
  }

  test('ne propose pas de reçu pour un paiement hors Stripe', async () => {
    const html = await render(manualPayment())
    assert.doesNotMatch(html, /Reçu non disponible/)
    assert.doesNotMatch(html, /Voir le reçu/)
  })
})

describe('PaymentLine — paiement Stripe', () => {
  test('garde son net calculé', async () => {
    const html = await render(stripePayment())
    const net = netLine(html)
    assert.ok(net)
    assert.match(net!, /75,00/)
  })

  test('garde « — » quand les frais Stripe sont inconnus (aucune invention)', async () => {
    const html = await render(stripePayment({ netAmountCents: null }))
    const net = netLine(html)
    assert.ok(net, 'la ligne « Vous recevez » reste affichée avec un net inconnu')
    assert.match(net!, /—/)
    assert.doesNotMatch(net!, /80,00/)
  })

  test('n\'affiche aucun mode (le mode est nul pour Stripe)', async () => {
    const html = await render(stripePayment())
    assert.doesNotMatch(html, /Carte/)
    assert.doesNotMatch(html, /Virement/)
  })
})

describe('PaymentLine — paiement annulé', () => {
  test('affiche « Annulé » et la date d\'annulation', async () => {
    const html = await render(manualPayment({ cancelledAt: '2026-11-03T10:00:00.000Z' }))
    assert.match(html, /data-badge[^>]*>Annulé/)
    assert.match(html, /3 novembre 2026/)
    assert.doesNotMatch(html, /1 novembre 2026/)
  })

  test('n\'est pas annoncé comme un encaissement', async () => {
    const html = await render(manualPayment({ cancelledAt: '2026-11-03T10:00:00.000Z' }))
    assert.equal(netLine(html), null, 'aucune ligne « Vous recevez » pour un paiement annulé')
    assert.doesNotMatch(html, /Vous recevez/)
    assert.match(html, /non encaissé/)
  })

  test('reste dans la liste avec son montant enregistré', async () => {
    const html = await render(manualPayment({ cancelledAt: '2026-11-03T10:00:00.000Z' }))
    assert.match(html, /80,00/)
  })
})
