/**
 * `phs-2-web` — le tiroir de séance MONTÉ : la règle « pas de franchise, pas
 * d'action » (AC2, CAP-7) et l'émission `record-manual-payment` sont EXÉCUTÉES.
 *
 * Aucun test ne rendait ce composant : `canRecordManualPayment`, la section
 * « Paiement manuel » et l'événement que la page écoute n'étaient que lisibles.
 * Ici le vrai SFC est monté (`renderSfc`), le bouton est retrouvé par sa prop
 * `icon` et son `onClick` est INVOLVÉ (`collect`/`fire`), comme le fait déjà
 * `tests/vat-franchise/vat-franchise-page-behaviour.test.ts`.
 *
 * Mutations tuées par ce fichier (vérifiées par retrait, puis restauration) :
 *  - remettre la section en `v-if` sur le seul statut → le bouton réapparaît
 *    sans franchise et « franchise inactive » échoue ;
 *  - retirer `vatFranchiseActive` de `canRecordManualPayment` → idem ;
 *  - renommer l'émission `record-manual-payment` → la page ne reçoit plus rien ;
 *  - rendre « virement Stripe à venir » à une séance payée sans intent Stripe
 *    (paiement manuel) → la ligne ment sur l'origine du règlement.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'
import { consultationAppointment } from './fixtures'

const DRAWER = 'app/components/organisms/ProviderCalendarAppointmentDrawer.vue'

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

const USlideover = {
  name: 'USlideover',
  props: ['open', 'dismissible', 'title', 'ui'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'USlideover' }, [
      ...(slots.title?.() ?? []),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.default?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
}

const UButton = {
  name: 'UButton',
  props: ['color', 'variant', 'size', 'icon', 'loading', 'disabled'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('button', {
      'data-stub': 'UButton',
      'data-icon': String(props.icon ?? ''),
      'data-disabled': String(props.disabled ?? false),
      'disabled': Boolean(props.disabled)
    }, slots.default?.() ?? [])
}

const UTooltip = {
  name: 'UTooltip',
  props: ['text'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UTooltip' }, slots.default?.() ?? [])
}

const STUBS = {
  USlideover,
  UButton,
  UTooltip,
  UAlert: { name: 'UAlert', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' }) }
}

interface Mounted {
  html: string
  all: Vue.VNode[]
  recorded: unknown[]
}

async function mountDrawer(options: {
  vatFranchiseActive: boolean
  appointment?: ReturnType<typeof consultationAppointment>
}): Promise<Mounted> {
  const recorded: unknown[] = []
  let all: Vue.VNode[] = []
  const html = await renderSfc(DRAWER, {
    props: {
      open: true,
      appointment: options.appointment ?? consultationAppointment(),
      timeZone: 'Europe/Paris',
      consultationPricePlansById: {},
      vatFranchiseActive: options.vatFranchiseActive,
      // Émission déclarée par le composant → prop `onRecord-manual-payment`
      // (Vue accepte aussi la forme camelCase).
      onRecordManualPayment: (payload: unknown) => recorded.push(payload)
    },
    // Le SFC du tiroir s'appuie sur les auto-imports Nuxt (`computed`, `ref`, `watch`…).
    globals: { ...Vue, useToast: () => ({ add: () => {} }) },
    stubs: STUBS,
    inspect: (rendered) => { all = collect(rendered.subTree as Vue.VNode) }
  })
  return { html, all, recorded }
}

function manualPaymentButton(all: Vue.VNode[]): Vue.VNode | undefined {
  return all.find(vnode => vnode.type === UButton && (vnode.props ?? {}).icon === 'lucide:banknote')
}

describe('manual-payments — tiroir de séance', () => {
  test('franchise inactive : la section et le bouton ne sont pas proposés', async () => {
    const { html, all } = await mountDrawer({ vatFranchiseActive: false })
    assert.equal(manualPaymentButton(all), undefined, 'aucun bouton « Enregistrer un paiement » sans franchise')
    // Les commentaires de template sont rendus en SSR : on les retire avant de
    // chercher un texte, sinon le commentaire qui décrit la section la « trouve ».
    const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '')
    assert.equal(/Paiement manuel/.test(withoutComments), false, 'la section n’est pas rendue du tout')
  })

  test('franchise active : le bouton est proposé et émet la séance', async () => {
    const { html, all, recorded } = await mountDrawer({ vatFranchiseActive: true })
    const button = manualPaymentButton(all)
    assert.ok(button, 'le bouton « Enregistrer un paiement » doit être proposé')
    assert.match(html.replace(/<!--[\s\S]*?-->/g, ''), /Paiement manuel/)
    fire(button as Vue.VNode, 'onClick')
    assert.deepEqual(recorded, [{ appointmentId: 'appt-1' }])
  })

  test('séance déjà réglée : plus d’action de paiement manuel', async () => {
    const { all } = await mountDrawer({
      vatFranchiseActive: true,
      appointment: consultationAppointment({ paymentStatus: 'paid' })
    })
    assert.equal(manualPaymentButton(all), undefined)
  })

  test('séance découverte impayée : pas de paiement manuel (consultation seulement)', async () => {
    const { all } = await mountDrawer({
      vatFranchiseActive: true,
      appointment: consultationAppointment({ type: 'discovery', pricePlanId: null })
    })
    assert.equal(manualPaymentButton(all), undefined)
  })

  test('une séance payée sans intent Stripe est dite « hors Stripe », jamais « virement Stripe »', async () => {
    const { html } = await mountDrawer({
      vatFranchiseActive: true,
      appointment: consultationAppointment({ paymentStatus: 'paid', stripePaymentIntentId: null })
    })
    assert.match(html, /Réglé hors Stripe/)
    assert.equal(/virement Stripe à venir/.test(html), false)
  })

  test('une séance payée par Stripe garde la mention du virement Stripe', async () => {
    const { html } = await mountDrawer({
      vatFranchiseActive: true,
      appointment: consultationAppointment({ paymentStatus: 'paid', stripePaymentIntentId: 'pi_123' })
    })
    assert.match(html, /virement Stripe à venir/)
  })
})
