/**
 * `phs-5-web` — l'affordance d'annulation dans la liste des paiements de la
 * fiche cliente, MONTÉE et pilotée.
 *
 * Avant ce fichier, `ClientPaymentHistorySection` n'était monté par aucun test :
 * le bouton « Annuler » de `phs-5-web` (nouveau point d'entrée de l'annulation
 * de `phs-3-web`) et l'`appointmentId` que la page lit pour décider quoi
 * relire reposaient sur des assertions de source — c'est-à-dire sur rien.
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer `!payment.cancelledAt` du `v-if` → un paiement déjà annulé propose
 *    de l'annuler encore (l'API répondrait `PAYMENT_ALREADY_CANCELLED`) ;
 *  - remplacer `cancelledItem?.appointmentId ?? null` par `null` → la page
 *    relirait les abonnements pour une annulation de séance ;
 *  - passer `:timezone` au lieu de `:time-zone` → le modal d'annulation date le
 *    paiement à Paris alors que la ligne le date dans le fuseau de la cliente.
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
import { collect, fire } from '../helpers/sfc-vnode-harness'
import { renderSfc } from '../helpers/render-sfc'
import { NUXT_UI_STUBS } from '../helpers/nuxt-ui-stubs'
import { clientPayment } from './fixtures'

const SECTION = 'app/components/organisms/ClientPaymentHistorySection.vue'
const PAYMENTS_SERVICE = path.resolve(
  process.cwd(),
  'app/features/clients/services/provider-client-payments.service.ts'
)
const CANCEL_MODAL = path.resolve(
  process.cwd(),
  'app/components/organisms/ProviderCalendarCancelManualPaymentModal.vue'
)

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

/** `UCard` rend ses slots : sans eux, la liste ne serait tout simplement pas là. */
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

/**
 * `UButton` transmet son `aria-label` : c'est un attribut, pas une prop, donc
 * un stub qui ne recopie que ses props le perdrait — et le nom accessible ne
 * serait pas vérifiable.
 */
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

/**
 * Le modal d'annulation est remplacé par un stub : son propre comportement est
 * prouvé par `manual-payment-cancel-modal-behaviour.test.ts` (y compris le
 * message programme). Ici on vérifie ce que la **section** lui transmet.
 */
const CancelModalStub = {
  name: 'CancelModalStub',
  props: {
    open: { type: Boolean, default: false },
    payment: { type: Object, default: null },
    timeZone: { type: String, default: 'Europe/Paris' }
  },
  setup: (props: Record<string, unknown>) => () =>
    Vue.h('div', {
      'data-stub': 'CancelManualPaymentModal',
      'data-open': String(props.open ?? false),
      'data-payment': String((props.payment as { id?: string } | null)?.id ?? ''),
      'data-time-zone': String(props.timeZone ?? '')
    })
}

const STUBS = {
  ...NUXT_UI_STUBS,
  UButton,
  UCard,
  USkeleton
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
  /** HTML du premier rendu. */
  html: string
  events: Array<{ name: string, payload: unknown }>
  calls: Array<{ clientProfileId: string, params: unknown }>
  state: () => Record<string, unknown>
  /** Re-rend la section depuis son état courant. */
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
  /** Invoque le `onMounted` que la section a réellement enregistré. */
  mount: () => Promise<void>
}

async function mount(options: {
  payments?: ProviderClientPaymentItem[]
  timezone?: string
} = {}): Promise<Mounted> {
  const events: Mounted['events'] = []
  const calls: Mounted['calls'] = []
  const mountedHooks: Array<() => unknown> = []
  const items = options.payments ?? [clientPayment()]

  const response: ListProviderClientPaymentsResponse = {
    items,
    page: { limit: 20, nextCursor: null }
  }

  let instance: SfcInstance | undefined
  const html = await renderSfc(SECTION, {
    props: {
      clientProfileId: 'client-1',
      timezone: options.timezone ?? 'Europe/Paris',
      canCollect: true,
      onCancelled: (payload: unknown) => events.push({ name: 'cancelled', payload })
    },
    globals: {
      ...Vue,
      useId: () => 'paiements-section',
      // Le rendu SSR n'exécute pas `onMounted` : la section l'enregistre pour de
      // vrai, le test l'invoque.
      onMounted: (hook: () => unknown) => { mountedHooks.push(hook) }
    },
    mocks: {
      // Le rendu SSR n'exécute pas `onMounted` : la section l'enregistre pour de
      // vrai, le test l'invoque.
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [PAYMENTS_SERVICE]: {
        getProviderClientPayments: async (clientProfileId: string, params: unknown) => {
          calls.push({ clientProfileId, params })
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
      render: () => (tree = render.call(
        self.proxy,
        self.proxy,
        [],
        self.props,
        self.setupState,
        self.data,
        self.ctx
      ))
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
    events,
    calls,
    state: () => current().setupState,
    view: renderNow,
    async mount() {
      assert.equal(mountedHooks.length, 1, 'la section doit charger ses paiements au montage')
      mountedHooks[0]!()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
  }
}

function cancelButtons(all: Vue.VNode[]): Vue.VNode[] {
  return all.filter(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && (vnode.props ?? {}).icon === 'i-lucide-ban'
  )
}

describe('manual-payments — liste des paiements d’une cliente, montée', () => {
  test('seuls les paiements manuels non annulés proposent l’annulation', async () => {
    const section = await mount({
      payments: [
        clientPayment({ id: 'pay-manual', appointmentId: 'appt-1' }),
        clientPayment({ id: 'pay-cancelled', cancelledAt: '2026-11-29T10:00:00.000Z' }),
        clientPayment({ id: 'pay-stripe', source: 'stripe', method: null })
      ]
    })
    await section.mount()

    assert.equal(section.calls.length, 1, 'le montage charge la première page')
    assert.equal(section.calls[0]?.clientProfileId, 'client-1')

    const { all } = await section.view()
    assert.equal(cancelButtons(all).length, 1, 'un seul bouton : le paiement manuel non annulé')
  })

  test('chaque bouton porte un nom accessible qui dit quel paiement il annule', async () => {
    const section = await mount({ payments: [clientPayment({ id: 'pay-1', amountCents: 6000 })] })
    await section.mount()

    const { html } = await section.view()
    // `Intl` insère une espace insécable avant le symbole : on n'ancre que ce
    // qui décrit le paiement, pas le formatage de la devise.
    assert.match(html, /data-aria-label="Annuler le paiement de 60,00\s?€"/)
  })

  test('cliquer ouvre le modal d’annulation sur CE paiement', async () => {
    const section = await mount({
      payments: [
        clientPayment({ id: 'pay-1' }),
        clientPayment({ id: 'pay-2', amountCents: 9000 })
      ]
    })
    await section.mount()

    // Le handler du VNode est INVOLVÉ, pas lu : c'est le template qui décide.
    const { all } = await section.view()
    const second = cancelButtons(all)[1]
    assert.ok(second, 'la seconde ligne doit porter son bouton')
    fire(second, 'onClick')

    assert.equal(section.state().cancelModalOpen, true)
    const payment = section.state().cancelPayment as ProviderClientPaymentItem | null
    assert.equal(payment?.id, 'pay-2', 'le modal reçoit la ligne cliquée, pas la première')
  })

  test('annuler un paiement de PROGRAMME remonte `appointmentId: null` et marque la ligne', async () => {
    const section = await mount({ payments: [clientPayment({ id: 'pay-1', appointmentId: null })] })
    await section.mount()

    await (section.state().handleCancelled as (payload: unknown) => Promise<void>)({
      paymentId: 'pay-1',
      cancelledAt: '2026-11-29T10:00:00.000Z'
    })

    assert.deepEqual(section.events, [{
      name: 'cancelled',
      payload: { paymentId: 'pay-1', cancelledAt: '2026-11-29T10:00:00.000Z', appointmentId: null }
    }])
    const rows = section.state().payments as ProviderClientPaymentItem[]
    assert.equal(rows[0]?.cancelledAt, '2026-11-29T10:00:00.000Z', 'la ligne se marque annulée sans relecture')
  })

  test('annuler le paiement d’une SÉANCE remonte son `appointmentId` (la page relit les rendez-vous)', async () => {
    const section = await mount({ payments: [clientPayment({ id: 'pay-9', appointmentId: 'appt-42' })] })
    await section.mount()

    await (section.state().handleCancelled as (payload: unknown) => Promise<void>)({
      paymentId: 'pay-9',
      cancelledAt: '2026-11-29T10:00:00.000Z'
    })

    const emitted = section.events[0]
    assert.equal(emitted?.name, 'cancelled')
    assert.equal((emitted?.payload as { appointmentId: string | null }).appointmentId, 'appt-42')
  })

  test('le fuseau de la section est transmis au modal d’annulation sous son nom de prop', async () => {
    const section = await mount({ timezone: 'America/Cayenne' })
    await section.mount()

    const { html } = await section.view()
    assert.match(html, /data-time-zone="America\/Cayenne"/, 'le modal d’annulation doit dater comme la liste')
  })
})
