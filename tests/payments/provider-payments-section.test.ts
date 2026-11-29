/**
 * `phs-4-web` — `ProviderPaymentsSection` : filtre Stripe / hors Stripe, mode,
 * net et mention « Annulé », rendus et pilotés par le vrai SFC (AGENTS §11.6).
 *
 * Mutation tuées :
 * - retirer `emit('update:source', option.value)` du bouton → le test d'émission
 *   ne reçoit rien ;
 * - retirer `resolvePaymentNetDisplay` → le net d'une ligne manuelle redevient
 *   « — » et le test « jamais — » rougit ;
 * - retirer la branche `isCancelled` du statut → la ligne annulée repasse
 *   « Payé », et le net encaissé réapparaît en vert ;
 * - rendre l'erreur après l'état vide → le test d'erreur lit « Aucun paiement ».
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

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
  UAlert: {
    name: 'UAlert',
    props: ['title', 'description'],
    setup(props: { title?: string, description?: string }) {
      return () => Vue.h('div', { 'data-alert': '' }, `${props.title ?? ''} ${props.description ?? ''}`)
    }
  }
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

type SectionProps = {
  pending?: boolean
  errorMessage?: string | null
  payments?: unknown[]
  nextCursor?: string | null
  loadMorePending?: boolean
  loadMoreErrorMessage?: string | null
  source?: 'stripe' | 'manual' | null
}

async function render(props: SectionProps = {}): Promise<string> {
  const html = await renderSfc(COMPONENT, {
    stubs: STUBS,
    globals: { ...Vue },
    props: {
      pending: false,
      errorMessage: null,
      payments: [],
      nextCursor: null,
      loadMorePending: false,
      loadMoreErrorMessage: null,
      source: null,
      ...props
    }
  })
  // Les commentaires de template portent des libellés : on les retire pour que
  // les assertions négatives parlent du rendu, pas du source.
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

describe('ProviderPaymentsSection — filtre', () => {
  test('propose Toutes / Stripe / Hors Stripe et reflète le filtre courant', async () => {
    const html = await render({ source: 'manual' })
    assert.match(html, />\s*Toutes\s*</)
    assert.match(html, />\s*Stripe\s*</)
    assert.match(html, />\s*Hors Stripe\s*</)
    assert.match(
      html,
      /aria-pressed="true"[^>]*>\s*Hors Stripe\s*</,
      'le filtre courant doit être annoncé par aria-pressed'
    )
  })

  test('le groupe de filtres a un nom accessible', async () => {
    const html = await render()
    assert.match(html, /role="group"/)
    assert.match(html, /aria-label="Filtrer par source de paiement"/)
  })

  for (const [label, value] of [['Stripe', 'stripe'], ['Hors Stripe', 'manual'], ['Toutes', null]] as const) {
    test(`émet « ${label} » au clic`, async () => {
      const emitted: Array<{ event: string, args: unknown[] }> = []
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
        inspect: (instance) => {
          const originalEmit = instance.emit.bind(instance)
          instance.emit = (event: string, ...args: unknown[]) => {
            emitted.push({ event, args })
            return originalEmit(event, ...args)
          }
          function findButton(node: unknown): { onClick?: () => void } | null {
            if (Array.isArray(node)) {
              for (const child of node) {
                const found = findButton(child)
                if (found) return found
              }
              return null
            }
            if (!node || typeof node !== 'object') return null
            const vnode = node as Vue.VNode
            const text = typeof vnode.children === 'string' ? vnode.children.trim() : ''
            if (text === label && typeof vnode.props?.onClick === 'function') {
              return { onClick: vnode.props.onClick as () => void }
            }
            if (vnode.component?.subTree) {
              const found = findButton(vnode.component.subTree)
              if (found) return found
            }
            return findButton(vnode.children)
          }
          const button = findButton(instance.subTree)
          assert.ok(button, `bouton « ${label} » introuvable`)
          button!.onClick!()
        }
      })
      assert.deepEqual(emitted.find(entry => entry.event === 'update:source')?.args, [value])
    })
  }
})

describe('ProviderPaymentsSection — lignes', () => {
  test('une ligne manuelle affiche son mode et un net égal au brut, jamais « — »', async () => {
    const html = await render({ payments: [paymentFixture()] })

    assert.match(html, /Virement/)
    assert.match(html, /80,00/)
    assert.doesNotMatch(html, /—/, 'le net d\'une ligne manuelle ne doit jamais être « — »')
    assert.doesNotMatch(html, /Sous peu/, 'aucun reçu n\'est promis pour un paiement hors Stripe')
  })

  test('une ligne Stripe garde « — » tant que les frais sont inconnus', async () => {
    const html = await render({
      payments: [paymentFixture({ source: 'stripe', method: null, stripeFeeCents: null, netAmountCents: null })]
    })

    assert.match(html, /—/)
    assert.match(html, /Stripe à venir/)
    assert.doesNotMatch(html, /Carte bancaire/, 'un mode nul (Stripe) ne s\'affiche pas sous la date')
  })

  test('une ligne annulée affiche « Annulé », sa date, et n\'annonce aucun encaissement', async () => {
    const html = await render({
      payments: [paymentFixture({ cancelledAt: '2026-11-03T10:00:00.000Z' })]
    })

    // Le badge de statut (pastille) dit « Annulé » — pas seulement la date.
    assert.match(html, /Annulé\s*<\/span>/)
    assert.match(html, /Annulé le 03 nov\. 26/)
    assert.match(html, /80,00/, 'le montant enregistré reste lisible')
    assert.match(html, /—/, 'le net d\'une ligne annulée n\'est pas un encaissement')
    assert.doesNotMatch(
      html,
      /--color-success-600/,
      'aucune valeur de la ligne annulée ne doit être présentée comme un encaissement'
    )
  })
})

describe('ProviderPaymentsSection — états', () => {
  test('l\'erreur prend le pas sur l\'état vide', async () => {
    const html = await render({ errorMessage: 'Votre session a expiré.', payments: [] })
    assert.match(html, /Impossible de charger les paiements/)
    assert.match(html, /Votre session a expiré/)
    assert.doesNotMatch(html, /Aucun paiement/)
  })

  test('un filtre vide le dit, sans laisser croire qu\'aucun paiement n\'existe', async () => {
    assert.match(await render({ source: 'manual' }), /Aucun paiement hors Stripe/)
    assert.match(await render({ source: 'stripe' }), /Aucun paiement Stripe/)
    assert.match(await render({ source: null }), /Aucun paiement à afficher/)
  })
})
