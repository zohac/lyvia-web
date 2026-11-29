/**
 * `phs-3-web` — le tiroir de séance MONTÉ : les paiements de la séance, la
 * mention « Annulé », et l'émission `cancel-manual-payment` sont EXÉCUTÉES.
 *
 * Ce que ce fichier prouve, et qu'un test de texte ne prouverait pas :
 *  - seule une ligne **manuelle non annulée** propose « Annuler le paiement » ;
 *    le bouton retrouvé par son icône est ACTIONNÉ (`fire`), et le payload
 *    `{ paymentId }` que la page stocke est asserté ;
 *  - une ligne annulée reste lisible, marquée « Annulé le … » ;
 *  - une tentative Stripe non aboutie (`failed`) ne se lit pas comme un
 *    encaissement (« Échoué »), et n'offre aucune annulation ;
 *  - un échec de lecture a son propre message : il ne dit jamais « Aucun
 *    paiement enregistré ».
 *
 * Mutations vérifiées par retrait puis restauration (`## Verification` de la
 * story) : retirer la garde `!payment.cancelledAt` (M6), retirer le `@click` du
 * bouton (M9), retirer la branche `paymentsError` (M10) — un test rouge à
 * chaque fois. Par construction, retirer la mention « Annulé le » fait tomber
 * le premier test, et changer l'argument émis fait échouer le payload asserté.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import type { AppointmentPaymentItem } from '../../app/features/manual-payments/api/manual-payment.contract'
import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'
import { NUXT_UI_STUBS, UButton } from '../helpers/nuxt-ui-stubs'
import { appointmentPayment, consultationAppointment } from './fixtures'

const DRAWER = 'app/components/organisms/ProviderCalendarAppointmentDrawer.vue'

/** Les commentaires de template sont rendus en SSR : un texte cherché dans le
 * HTML brut peut être « trouvé » par le commentaire qui décrit la section. */
function renderableHtml(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

interface Mounted {
  html: string
  all: Vue.VNode[]
  events: unknown[]
}

async function mountDrawer(options: {
  payments?: AppointmentPaymentItem[]
  paymentsLoading?: boolean
  paymentsError?: string | null
  appointment?: ReturnType<typeof consultationAppointment>
} = {}): Promise<Mounted> {
  const events: unknown[] = []
  let all: Vue.VNode[] = []

  const html = await renderSfc(DRAWER, {
    props: {
      open: true,
      appointment: options.appointment
        ?? consultationAppointment({ paymentStatus: options.payments?.length ? 'paid' : 'unpaid' }),
      timeZone: 'Europe/Paris',
      payments: options.payments ?? [],
      paymentsLoading: options.paymentsLoading ?? false,
      paymentsError: options.paymentsError ?? null,
      // Listener de l'émission `cancel-manual-payment` (forme camelCase acceptée).
      onCancelManualPayment: (payload: unknown) => events.push(payload)
    },
    globals: { ...Vue, useToast: () => ({ add: () => {} }) },
    stubs: NUXT_UI_STUBS,
    inspect: (rendered) => { all = collect(rendered.subTree as Vue.VNode) }
  })

  return { html: renderableHtml(html), all, events }
}

/**
 * Texte porté par les slots par défaut d'un VNode de composant (le stub rend
 * ses slots ; `children` d'un vnode de composant est l'objet des slots).
 */
function slotText(node: unknown): string {
  if (Array.isArray(node)) return node.map(slotText).join('')
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (typeof node === 'object' && 'children' in node) {
    return slotText((node as { children: unknown }).children)
  }
  return ''
}

/**
 * Le bouton d'annulation du PAIEMENT (s'il est rendu). L'icône `lucide:ban`
 * sert aussi au bouton « Annuler » du rendez-vous : on sélectionne par libellé,
 * sinon le test assert sur le mauvais bouton (et `assert.equal` sur un VNode
 * inspecte tout l'arbre Vue).
 */
function cancelPaymentButton(all: Vue.VNode[]): Vue.VNode | undefined {
  return all.find((vnode) => {
    if (vnode.type !== UButton) return false
    if ((vnode.props ?? {}).icon !== 'lucide:ban') return false
    const slots = vnode.children as Record<string, (() => unknown) | undefined> | undefined
    return slotText(slots?.default?.()).includes('Annuler le paiement')
  })
}

describe('manual-payments — tiroir : paiements et annulation', () => {
  test('une ligne annulée reste lisible, marquée « Annulé le », sans action', async () => {
    const { html, all } = await mountDrawer({
      payments: [appointmentPayment({ cancelledAt: '2026-11-29T10:00:00.000Z' })]
    })
    assert.match(html, /Annulé le/)
    assert.match(html, /Virement · 60,00\s€/)
    assert.equal(Boolean(cancelPaymentButton(all)), false, 'une ligne annulée ne propose pas son annulation')
  })

  test('une ligne manuelle non annulée émet son paymentId', async () => {
    const { all, events } = await mountDrawer({ payments: [appointmentPayment({ id: 'pay-42' })] })
    const button = cancelPaymentButton(all)
    assert.ok(button, 'le bouton « Annuler le paiement » doit être proposé sur une ligne manuelle non annulée')

    fire(button as Vue.VNode, 'onClick')

    assert.deepEqual(events, [{ paymentId: 'pay-42' }])
  })

  test('aucune action d’annulation sur une ligne Stripe', async () => {
    const { html, all } = await mountDrawer({
      payments: [appointmentPayment({ id: 'pay-stripe', source: 'stripe', method: null, receivedAt: null })]
    })
    assert.equal(Boolean(cancelPaymentButton(all)), false)
    assert.equal(/Annuler le paiement/.test(html), false)
  })

  test('une tentative Stripe échouée est dite « Échoué » et n’offre aucune annulation', async () => {
    const { html, all } = await mountDrawer({
      payments: [appointmentPayment({
        id: 'pay-failed',
        source: 'stripe',
        method: null,
        receivedAt: null,
        status: 'failed'
      })]
    })
    assert.match(html, /Échoué/)
    assert.equal(Boolean(cancelPaymentButton(all)), false)
  })

  test('une tentative Stripe en attente est dite « En attente »', async () => {
    const { html } = await mountDrawer({
      payments: [appointmentPayment({
        id: 'pay-pending',
        source: 'stripe',
        method: null,
        receivedAt: null,
        status: 'pending'
      })]
    })
    assert.match(html, /En attente/)
  })

  test('un échec de lecture a son message, jamais « Aucun paiement enregistré »', async () => {
    const { html, all } = await mountDrawer({ paymentsError: 'Impossible de charger les paiements.' })
    assert.match(html, /Impossible de charger les paiements\./)
    assert.equal(/Aucun paiement enregistré/.test(html), false)
    assert.equal(Boolean(cancelPaymentButton(all)), false)
  })

  test('pendant le chargement, aucun état vide n’est affirmé', async () => {
    const { html } = await mountDrawer({ paymentsLoading: true })
    assert.match(html, /Chargement des paiements/)
    assert.equal(/Aucun paiement enregistré/.test(html), false)
  })

  test('sans paiement, le tiroir dit qu’il n’y en a aucun', async () => {
    const { html } = await mountDrawer({ payments: [] })
    assert.match(html, /Aucun paiement enregistré/)
  })
})
