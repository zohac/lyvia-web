/**
 * `phs-7-web` — le bloc « À encaisser » de la carte Paiements, MONTÉ et piloté.
 *
 * Une consultation impayée n'est pas un paiement : elle n'a pas d'identifiant
 * de paiement, elle ne propose pas d'annulation, et elle ne compte pas dans le
 * libellé « N paiements ». Le doublon est évité quand la liste des paiements
 * porte déjà la même séance (Checkout Stripe en attente).
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - compter `collections.length` dans `totalLabel` → le libellé ment ;
 *  - retirer le filtre `awaitingCollection` → la consultation apparaît deux fois ;
 *  - ajouter une action d'annulation à la ligne → on annulerait un paiement inexistant ;
 *  - retirer l'émission `collect` → « Encaisser » ne fait rien.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

import type {
  ListProviderClientPaymentsResponse,
  ProviderClientPaymentItem
} from '../../app/features/clients/api/clients.contract'
import type { ManualPaymentAppointment } from '../../app/features/manual-payments/domain/unpaid-consultations'
import { collect, fire } from '../helpers/sfc-vnode-harness'
import { renderSfc } from '../helpers/render-sfc'
import { NUXT_UI_STUBS } from '../helpers/nuxt-ui-stubs'
import { clientPayment } from './fixtures'

const SECTION = 'app/components/organisms/ClientPaymentHistorySection.vue'
const PAYMENTS_SERVICE = path.resolve(process.cwd(), 'app/features/clients/services/provider-client-payments.service.ts')
const CANCEL_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderCalendarCancelManualPaymentModal.vue')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

const UCard = {
  name: 'UCard',
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UCard' }, [
      ...(slots.header?.() ?? []),
      ...(slots.default?.() ?? [])
    ])
}

const USkeleton = {
  name: 'USkeleton',
  setup: () => () => Vue.h('span', { 'data-stub': 'USkeleton' })
}

const UButton = {
  name: 'UButton',
  props: {
    color: { type: String, default: undefined },
    variant: { type: String, default: undefined },
    size: { type: String, default: undefined },
    icon: { type: String, default: '' },
    loading: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false }
  },
  emits: ['click'],
  setup: (props: Record<string, unknown>, { attrs, slots, emit }: {
    attrs: Record<string, unknown>
    slots: SlotMap
    emit: (event: string) => void
  }) => () =>
    Vue.h('button', {
      'data-stub': 'UButton',
      'data-icon': String(props.icon ?? ''),
      'data-aria-label': String(attrs['aria-label'] ?? ''),
      'disabled': Boolean(props.disabled),
      'onClick': () => { if (!props.disabled) emit('click') }
    }, slots.default?.() ?? [])
}

const STUBS = { ...NUXT_UI_STUBS, UButton, UCard, USkeleton }

const CancelModalStub = {
  name: 'CancelModalStub',
  props: ['open', 'payment', 'timeZone'],
  setup: () => () => Vue.h('div', { 'data-stub': 'CancelManualPaymentModal' })
}

function consultation(overrides: Partial<ManualPaymentAppointment> = {}): ManualPaymentAppointment {
  return {
    id: 'appt-1',
    type: 'consultation',
    startAt: '2026-12-01T10:00:00.000Z',
    durationMinutes: 60,
    pricePlanId: 'plan-60',
    firstname: 'Marie',
    lastname: 'Dupont',
    ...overrides
  }
}

const PLANS = {
  'plan-60': {
    id: 'plan-60',
    label: 'Consultation 60 min',
    sortOrder: 1,
    durationMinutes: 60,
    amountCents: 6000,
    bufferAfterMinutes: 0,
    isActive: true
  }
}

interface SfcInstance {
  render: (...args: unknown[]) => Vue.VNode
  proxy: unknown
  props: Record<string, unknown>
  setupState: Record<string, unknown>
  data: Record<string, unknown>
  ctx: Record<string, unknown>
}

interface Mounted {
  html: string
  collected: ManualPaymentAppointment[]
  calls: Array<{ clientProfileId: string, params: unknown }>
  state: () => Record<string, unknown>
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
  mount: () => Promise<void>
}

async function mount(options: {
  payments?: ProviderClientPaymentItem[]
  consultations?: ManualPaymentAppointment[]
  canCollect?: boolean
  showFranchiseMessage?: boolean
  fetch?: (params: { status?: string }) => Promise<ListProviderClientPaymentsResponse>
} = {}): Promise<Mounted> {
  const collected: ManualPaymentAppointment[] = []
  const calls: Mounted['calls'] = []
  const mountedHooks: Array<() => unknown> = []
  const response: ListProviderClientPaymentsResponse = {
    items: options.payments ?? [clientPayment()],
    page: { limit: 20, nextCursor: null }
  }

  let instance: SfcInstance | undefined
  const html = await renderSfc(SECTION, {
    props: {
      clientProfileId: 'client-1',
      timezone: 'Europe/Paris',
      consultations: options.consultations ?? [consultation()],
      consultationPricePlansById: PLANS,
      canCollect: options.canCollect ?? true,
      showFranchiseMessage: options.showFranchiseMessage ?? false,
      onCollect: (appointment: ManualPaymentAppointment) => collected.push(appointment)
    },
    globals: {
      ...Vue,
      useId: () => 'paiements-section',
      onMounted: (hook: () => unknown) => { mountedHooks.push(hook) }
    },
    mocks: {
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [PAYMENTS_SERVICE]: {
        getProviderClientPayments: async (clientProfileId: string, params: unknown) => {
          calls.push({ clientProfileId, params })
          if (options.fetch) return await options.fetch(params as { status?: string })
          return response
        }
      },
      [CANCEL_MODAL]: CancelModalStub
    },
    stubs: STUBS,
    inspect: (rendered) => { instance = rendered as unknown as SfcInstance }
  })

  assert.ok(instance, 'instance de la section absente après rendu')
  const current = (): SfcInstance => {
    if (!instance) throw new Error('instance SFC absente')
    return instance
  }

  async function renderNow(): Promise<{ html: string, all: Vue.VNode[] }> {
    const self = current()
    let tree: Vue.VNode | undefined
    const render = self.render
    const app = Vue.createSSRApp(Vue.defineComponent({
      render: () => (tree = render.call(self.proxy, self.proxy, [], self.props, self.setupState, self.data, self.ctx))
    }))
    app.component('UIcon', {
      name: 'UIcon',
      props: ['name', 'class'],
      setup: () => () => Vue.h('i', { 'data-stub': 'UIcon' })
    })
    for (const [name, stub] of Object.entries(STUBS)) app.component(name, stub as Vue.Component)
    const renderedHtml = await renderToString(app)
    return { html: renderedHtml, all: collect(tree) }
  }

  return {
    html,
    collected,
    calls,
    state: () => current().setupState,
    view: renderNow,
    async mount() {
      assert.equal(mountedHooks.length, 1)
      mountedHooks[0]!()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
  }
}

function collectButtons(all: Vue.VNode[]): Vue.VNode[] {
  return all.filter(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && (vnode.props ?? {}).icon === 'i-lucide-hand-coins'
  )
}

function cancelButtons(all: Vue.VNode[]): Vue.VNode[] {
  return all.filter(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && (vnode.props ?? {}).icon === 'i-lucide-ban'
  )
}

describe('phs-7-web — « À encaisser » dans la carte Paiements', () => {
  test('une consultation impayée apparaît avec son montant et l’action « Encaisser »', async () => {
    const section = await mount()
    await section.mount()

    const { html } = await section.view()
    assert.match(html, /data-unpaid-consultations/)
    assert.match(html, /À encaisser/)
    assert.match(html, /60,00\s?€/)
    assert.match(html, /Encaisser/)
  })

  test('la ligne « à encaisser » ne porte ni identifiant de paiement ni action d’annulation', async () => {
    const section = await mount({ payments: [] })
    await section.mount()

    const { all } = await section.view()
    assert.equal(cancelButtons(all).length, 0, 'aucune annulation sur une consultation non payée')
    assert.equal(collectButtons(all).length, 1)
    assert.equal((collectButtons(all)[0]?.props ?? {}).icon, 'i-lucide-hand-coins')
  })

  test('le libellé de total continue de ne compter que les paiements', async () => {
    const section = await mount({
      payments: [clientPayment({ id: 'pay-1' })],
      consultations: [consultation({ id: 'appt-1' }), consultation({ id: 'appt-2' })]
    })
    await section.mount()

    const { html } = await section.view()
    assert.match(html, /1 paiement/)
    assert.equal(/3 paiements/.test(html), false)
  })

  test('clic sur « Encaisser » remonte la consultation choisie', async () => {
    const section = await mount({
      consultations: [consultation({ id: 'appt-1' }), consultation({ id: 'appt-2' })]
    })
    await section.mount()

    const { all } = await section.view()
    const buttons = collectButtons(all)
    assert.equal(buttons.length, 2)
    fire(buttons[1]!, 'onClick')

    assert.deepEqual(section.collected.map(item => item.id), ['appt-2'])
  })

  test('une consultation déjà portée par un paiement chargé n’est pas répétée', async () => {
    const section = await mount({
      payments: [clientPayment({ id: 'pay-1', appointmentId: 'appt-1', status: 'pending' })],
      consultations: [consultation({ id: 'appt-1' }), consultation({ id: 'appt-2' })]
    })
    await section.mount()

    const { all } = await section.view()
    assert.equal(collectButtons(all).length, 1, 'seule la consultation sans paiement reste à encaisser')
  })

  test('un paiement annulé ne masque pas la consultation', async () => {
    const section = await mount({
      payments: [clientPayment({ id: 'pay-1', appointmentId: 'appt-1', cancelledAt: '2026-11-29T10:00:00.000Z' })],
      consultations: [consultation({ id: 'appt-1' })]
    })
    await section.mount()

    const { all } = await section.view()
    assert.equal(collectButtons(all).length, 1)
  })

  test('sans franchise active, la ligne reste visible mais n’offre pas « Encaisser »', async () => {
    const section = await mount({ canCollect: false, showFranchiseMessage: true })
    await section.mount()

    const { html, all } = await section.view()
    assert.match(html, /data-unpaid-consultations/, 'l’impayé doit rester visible')
    assert.match(html, /Déclarez votre franchise en base de TVA/)
    assert.equal(collectButtons(all).length, 0, 'aucune action d’encaissement sans franchise')
  })

  test('la phrase franchise est rendue une fois, au niveau du bloc (pas par ligne)', async () => {
    const section = await mount({
      canCollect: false,
      showFranchiseMessage: true,
      consultations: [consultation({ id: 'appt-1' }), consultation({ id: 'appt-2' })]
    })
    await section.mount()

    const { html } = await section.view()
    const occurrences = html.match(/Déclarez votre franchise en base de TVA/g) ?? []
    assert.equal(occurrences.length, 1)
  })

  test('un filtre de statut ne ré-offre pas une consultation déjà couverte', async () => {
    const section = await mount({
      consultations: [consultation({ id: 'appt-1' })],
      fetch: async (params) => {
        if (params.status === 'succeeded') {
          return { items: [], page: { limit: 20, nextCursor: null } }
        }
        return {
          items: [clientPayment({ id: 'pay-1', appointmentId: 'appt-1', status: 'pending' })],
          page: { limit: 20, nextCursor: null }
        }
      }
    })
    await section.mount()

    const before = await section.view()
    assert.equal(collectButtons(before.all).length, 0, 'couverte par le paiement en attente')

    await (section.state().handleStatusChange as (status: string) => void)('succeeded')
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const after = await section.view()
    assert.equal(collectButtons(after.all).length, 0, 'le filtre ne ré-offre pas la consultation couverte')
    assert.equal(section.calls.length, 2)
  })

  test('une lecture en échec ne ré-offre pas une consultation déjà couverte', async () => {
    let fail = false
    const section = await mount({
      consultations: [consultation({ id: 'appt-1' })],
      fetch: async () => {
        if (fail) throw new Error('réseau')
        return {
          items: [clientPayment({ id: 'pay-1', appointmentId: 'appt-1', status: 'pending' })],
          page: { limit: 20, nextCursor: null }
        }
      }
    })
    await section.mount()

    const before = await section.view()
    assert.equal(collectButtons(before.all).length, 0)

    fail = true
    await (section.state().fetchPayments as () => Promise<void>)()

    const after = await section.view()
    assert.equal(collectButtons(after.all).length, 0, 'un échec de lecture ne doit pas rouvrir le doublon')
  })

  test('tarif inconnu et date illisible ont leurs replis dédiés', async () => {
    const section = await mount({
      consultations: [consultation({ id: 'appt-1', pricePlanId: null, startAt: 'pas-une-date' })]
    })
    await section.mount()

    const { html } = await section.view()
    assert.match(html, /Tarif indisponible/)
    assert.match(html, /Date inconnue/)
    assert.match(html, /En attente/)
  })

  test('sans paiement, l’en-tête dit « Aucun paiement » (pas « Aucun »)', async () => {
    const section = await mount({ payments: [], consultations: [] })
    await section.mount()

    const { html } = await section.view()
    assert.match(html, /Aucun paiement/)
  })

  test('sans consultation impayée, le bloc n’est pas rendu', async () => {
    const section = await mount({ consultations: [] })
    await section.mount()

    const { html } = await section.view()
    assert.equal(/data-unpaid-consultations/.test(html), false)
  })
})
