/**
 * `phs-6-web` — `ClientPaymentsPanel` monté : mode d'un paiement manuel, reçu
 * limité à Stripe, mention « Annulé » et totaux réels (CAP-5).
 *
 * Le panneau est rendu par le vrai SFC (`tests/helpers/render-sfc.ts`), avec
 * `useClientPayments` remplacé — c'est le point d'injection du composable — et
 * non lu par regex (AGENTS §11.6).
 *
 * Les deux mises en page (tableau desktop et cartes mobile) sont présentes au
 * rendu SSR : chaque assertion est donc comptée par branche (2 occurrences) et
 * les assertions négatives sont restreintes au fragment de la ligne
 * (`data-payment-id`), jamais au panneau entier — la carte d'aide parle aussi
 * de virement/chèque/espèces.
 *
 * Mutations tuées :
 * - rendre « Bientôt disponible » sur une ligne manuelle → le test manuel
 *   rougit ;
 * - afficher un lien de reçu dès qu'une URL existe, sans lire `source` → le
 *   test manuel rougit ;
 * - supprimer le bloc reçu mobile → le compte d'occurrences tombe à 1 ;
 * - compter les lignes annulées dans le total ou le dernier paiement → la
 *   somme ou la date annoncée change ;
 * - rendre une ligne annulée comme un encaissement (pas de `line-through`, pas
 *   d'icône dédiée) → les fragments de la ligne rougissent.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import test, { describe } from 'node:test'

import * as Vue from 'vue'
import { renderSfc } from '../helpers/render-sfc'

import type { ClientPaymentListItem } from '../../app/features/payments/api/client-payments.contract'

const COMPONENT = 'app/components/organisms/ClientPaymentsPanel.vue'
const USE_CLIENT_PAYMENTS = path.resolve(process.cwd(), 'app/features/payments/useClientPayments.ts')

const errorState: { retry: (() => void) | null } = { retry: null }

const STUBS = {
  UIcon: {
    name: 'UIcon',
    props: ['name'],
    setup: (props: { name?: string }) => () => Vue.h('i', { 'data-icon': props.name ?? '' })
  },
  USkeleton: { name: 'USkeleton', setup: () => () => Vue.h('div', { 'data-skeleton': '' }) },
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
    props: ['variant', 'color', 'size', 'loading', 'leadingIcon', 'trailingIcon'],
    setup: (_props: unknown, { slots }: { slots: { default?: () => Vue.VNodeChild } }) =>
      () => Vue.h('button', { type: 'button' }, slots.default?.() ?? [])
  },
  AtomsDsErrorState: {
    name: 'AtomsDsErrorState',
    props: ['message'],
    setup(props: { message?: string }, { attrs }: { attrs: Record<string, unknown> }) {
      errorState.retry = (attrs.onRetry as (() => void) | undefined) ?? null
      return () => Vue.h('div', { 'data-error-state': '' }, [
        Vue.h('p', props.message ?? ''),
        Vue.h('button', { 'type': 'button', 'data-retry': '' }, 'Réessayer')
      ])
    }
  },
  AtomsDsEmptyState: {
    name: 'AtomsDsEmptyState',
    props: ['icon', 'title', 'description'],
    setup: (props: { title?: string, description?: string }) =>
      () => Vue.h('div', { 'data-empty-state': '' }, `${props.title ?? ''} ${props.description ?? ''}`)
  }
}

function payment(overrides: Partial<ClientPaymentListItem> = {}): ClientPaymentListItem {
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
    cancelledAt: null,
    ...overrides
  }
}

type State = {
  pending?: boolean
  errorMessage?: string | null
  payments?: ClientPaymentListItem[]
  nextCursor?: string | null
}

async function render(state: State = {}): Promise<{ html: string, calls: { refresh: number } }> {
  const calls = { refresh: 0 }
  errorState.retry = null

  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    mocks: {
      [USE_CLIENT_PAYMENTS]: {
        useClientPayments: async () => ({
          pending: Vue.ref(state.pending ?? false),
          errorMessage: Vue.ref(state.errorMessage ?? null),
          payments: Vue.ref(state.payments ?? []),
          nextCursor: Vue.ref(state.nextCursor ?? null),
          loadMorePending: Vue.ref(false),
          loadMoreErrorMessage: Vue.ref<string | null>(null),
          refresh: async () => { calls.refresh += 1 },
          loadMore: async () => {}
        })
      }
    }
  })

  // Les commentaires de gabarit portent des libellés : on les retire pour que
  // les assertions négatives parlent du rendu, pas du source.
  return { html: html.replace(/<!--[\s\S]*?-->/g, '').replace(/[\s\u00a0\u202f]/g, ' '), calls }
}

/** Nombre d'occurrences exactes d'un libellé dans le HTML rendu. */
function count(html: string, label: string): number {
  return html.split(label).length - 1
}

/**
 * Fragments rendus pour une ligne : le `<tr>` desktop puis la carte mobile,
 * délimités par `data-payment-id`. Une assertion négative s'y applique sans
 * risquer de rencontrer la carte d'aide en bas de page.
 */
function fragments(html: string, id: string): string[] {
  const marker = `data-payment-id="${id}"`
  const result: string[] = []
  let at = html.indexOf(marker)
  while (at !== -1) {
    const start = html.lastIndexOf('<', at)
    const nextMarker = html.indexOf(marker, at + marker.length)
    const end = nextMarker === -1
      ? html.indexOf('À propos des reçus', at)
      : html.lastIndexOf('<', nextMarker)
    result.push(html.slice(start, end === -1 ? undefined : end))
    at = nextMarker
  }
  return result
}

/** Valeur de la carte « Dernier paiement » (isolée du reste du panneau). */
function lastPaymentLabel(html: string): string | null {
  const match = /Dernier paiement[\s\S]{0,400}?(\d{1,2} [a-zéû]+ \d{4})/.exec(html)
  return match ? match[1]! : null
}

describe('ClientPaymentsPanel — paiements manuels', () => {
  test('une ligne manuelle affiche son mode, sa date d\'encaissement et « Paiement hors Stripe »', async () => {
    const { html } = await render({ payments: [payment()] })
    const parts = fragments(html, '11111111-1111-1111-1111-111111111111')

    assert.equal(parts.length, 2, 'les deux mises en page rendent la ligne')
    for (const part of parts) {
      assert.match(part, /Virement/)
      assert.match(part, /2 novembre 2026/)
      assert.match(part, /Paiement hors Stripe/, 'chaque mise en page explique l’absence de reçu')
      assert.doesNotMatch(part, /Voir le reçu/)
      assert.doesNotMatch(part, /Reçu non disponible/)
      assert.doesNotMatch(part, /Bientôt disponible/)
    }
    assert.equal(count(html, 'Paiement hors Stripe'), 2)
  })

  test('une ligne Stripe n\'affiche aucun mode et garde son lien de reçu', async () => {
    const { html } = await render({
      payments: [payment({
        id: '22222222-2222-2222-2222-222222222222',
        source: 'stripe',
        method: null,
        receivedAt: null,
        receiptUrl: 'https://pay.stripe.com/receipts/abc'
      })]
    })
    const parts = fragments(html, '22222222-2222-2222-2222-222222222222')

    assert.equal(parts.length, 2)
    for (const part of parts) {
      assert.match(part, /Voir le reçu/)
      assert.doesNotMatch(part, /Virement|Chèque|Espèces/, 'un paiement Stripe n\'affiche aucun mode')
      assert.doesNotMatch(part, /Reçu non disponible/)
    }
    assert.equal(count(html, 'Voir le reçu'), 2)
  })

  test('une ligne Stripe sans reçu affiche « Reçu non disponible » dans les deux mises en page', async () => {
    const { html } = await render({
      payments: [payment({
        id: '33333333-3333-3333-3333-333333333333',
        source: 'stripe',
        method: null,
        receivedAt: null,
        receiptUrl: null
      })]
    })
    const parts = fragments(html, '33333333-3333-3333-3333-333333333333')

    assert.equal(parts.length, 2)
    for (const part of parts) {
      assert.match(part, /Reçu non disponible/)
      assert.doesNotMatch(part, /Voir le reçu/)
      assert.doesNotMatch(part, /Bientôt disponible/)
      assert.doesNotMatch(part, /Paiement hors Stripe/)
    }
    assert.equal(count(html, 'Reçu non disponible'), 2)
  })
})

describe('ClientPaymentsPanel — annulation', () => {
  test('une ligne annulée affiche « Annulé », sa date, et reste hors des totaux', async () => {
    const { html } = await render({
      payments: [
        payment({
          id: 'cancelled',
          // Plus récent que l'encaissement réel : si « Dernier paiement » lisait
          // cette ligne, la carte afficherait cette date.
          receivedAt: '2026-11-10T09:00:00.000Z',
          cancelledAt: '2026-11-05T08:00:00.000Z'
        }),
        payment({ id: 'paid', amountCents: 5000, receivedAt: '2026-11-02T09:00:00.000Z' })
      ]
    })

    assert.equal(count(html, 'Annulé le '), 2, 'la mention « Annulé le » est dans les deux mises en page')
    assert.match(html, /50,00/, 'le total ne compte que l\'encaissement réel')
    assert.doesNotMatch(html, /130,00/, 'la ligne annulée ne gonfle pas le total')
    assert.equal(
      lastPaymentLabel(html),
      '2 novembre 2026',
      '« Dernier paiement » ignore la ligne annulée même plus récente'
    )
  })

  test('une ligne annulée ne lit pas comme un encaissement (montant barré, icône dédiée)', async () => {
    const { html } = await render({
      payments: [payment({ id: 'cancelled', cancelledAt: '2026-11-05T08:00:00.000Z' })]
    })
    const parts = fragments(html, 'cancelled')

    assert.equal(parts.length, 2)
    for (const part of parts) {
      assert.match(part, /line-through/)
      assert.match(part, /data-icon="lucide:ban"/)
      assert.match(part, /80,00/, 'le montant enregistré reste lisible')
    }
  })

  test('un paiement de programme annulé suit la même règle', async () => {
    const { html } = await render({
      payments: [payment({
        id: 'program',
        cancelledAt: '2026-11-05T08:00:00.000Z',
        method: 'cash'
      })]
    })

    assert.equal(count(html, 'Annulé le '), 2)
    assert.equal(count(html, 'Espèces'), 2)
    assert.match(html, /0,00/)
  })
})

describe('ClientPaymentsPanel — états', () => {
  test('l\'erreur prend le pas sur l\'état vide et propose la reprise', async () => {
    const { html, calls } = await render({ errorMessage: 'Votre session a expiré.', payments: [] })

    assert.match(html, /Votre session a expiré\./)
    assert.match(html, /Réessayer/)
    assert.doesNotMatch(html, /Aucun paiement/)

    assert.ok(errorState.retry, 'le panneau doit câbler la reprise de l\'erreur')
    errorState.retry!()
    assert.equal(calls.refresh, 1, 'la reprise doit rejouer refresh()')
  })

  test('sans paiement, l\'état vide s\'affiche', async () => {
    const { html } = await render({ payments: [] })

    assert.match(html, /Aucun paiement/)
  })

  test('pendant le chargement, des squelettes et ni liste ni état vide', async () => {
    const { html } = await render({ pending: true, payments: [] })

    assert.match(html, /data-skeleton/)
    assert.doesNotMatch(html, /Aucun paiement/)
    assert.doesNotMatch(html, /Historique des paiements/)
  })
})
