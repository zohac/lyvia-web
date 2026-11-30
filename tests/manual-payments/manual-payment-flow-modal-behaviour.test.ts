/**
 * `phs-7-web` — la modale de parcours Finance, MONTÉE et pilotée.
 *
 * Le parcours « chercher une cliente → choisir sa consultation impayée → la
 * modale de paiement existante » est prouvé par exécution : le test clique le
 * bouton de la cliente, puis le bouton « Encaisser », et vérifie que la modale
 * de séance reçoit CETTE consultation (jamais la première de la liste).
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - passer `entry.consultations[0]` au lieu de la ligne cliquée → mauvaise séance ;
 *  - retirer `markCollected` du succès → la ligne reste « à encaisser » ;
 *  - retirer l'ouverture de la modale de séance → « Encaisser » ne fait rien ;
 *  - ne pas revenir au choix de cliente quand 0 payable → la modale s'ouvre sur du vide.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

import type {
  ListProviderClientsResponse,
  ProviderClientDetailAppointment,
  ProviderClientDetailResponse,
  ProviderClientListItem
} from '../../app/features/clients/api/clients.contract'
import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'

const MODAL = 'app/components/organisms/ProviderManualPaymentFlowModal.vue'
const CLIENTS_SERVICE = path.resolve(process.cwd(), 'app/features/clients/services/provider-clients.service.ts')
const DETAIL_SERVICE = path.resolve(process.cwd(), 'app/features/clients/services/provider-client-detail.service.ts')
const PAYMENT_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderCalendarManualPaymentModal.vue')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

const UModal = {
  name: 'UModal',
  props: ['open', 'fullscreen', 'dismissible', 'title'],
  emits: ['update:open'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UModal', 'data-open': String(props.open ?? false) }, [
      Vue.h('h2', { 'data-stub': 'UModalTitle' }, String(props.title ?? '')),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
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

const UInput = {
  name: 'UInput',
  props: ['modelValue', 'type', 'placeholder', 'disabled'],
  setup: (props: Record<string, unknown>) => () =>
    Vue.h('div', { 'data-stub': 'UInput', 'data-value': String(props.modelValue ?? '') })
}

const UFormField = {
  name: 'UFormField',
  props: ['label', 'name', 'error', 'help', 'required'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UFormField' }, slots.default?.() ?? [])
}

const UAlert = {
  name: 'UAlert',
  props: ['color', 'variant', 'title', 'description', 'icon'],
  setup: (props: Record<string, unknown>) => () =>
    Vue.h('div', { 'data-stub': 'UAlert' }, String(props.description ?? ''))
}

const USkeleton = {
  name: 'USkeleton',
  setup: () => () => Vue.h('span', { 'data-stub': 'USkeleton' })
}

const STUBS = { UModal, UButton, UInput, UFormField, UAlert, USkeleton, UBadge: {
  name: 'UBadge',
  props: ['color', 'variant', 'size'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('span', { 'data-stub': 'UBadge' }, slots.default?.() ?? [])
} }

const PaymentModalStub = {
  name: 'ProviderCalendarManualPaymentModal',
  props: {
    open: { type: Boolean, default: false },
    appointment: { type: Object, default: null },
    timeZone: { type: String, default: 'Europe/Paris' },
    consultationPricePlansById: { type: Object, default: () => ({}) }
  },
  emits: ['recorded', 'update:open'],
  setup: (props: Record<string, unknown>, { emit }: { emit: (event: string, ...args: unknown[]) => void }) => () =>
    Vue.h('div', {
      'data-stub': 'PaymentModal',
      'data-open': String(props.open ?? false),
      'data-appointment': String((props.appointment as { id?: string } | null)?.id ?? '')
    }, [
      Vue.h('button', {
        'data-stub': 'emit-recorded',
        'onClick': () => emit('recorded', {
          appointmentId: (props.appointment as { id?: string } | null)?.id ?? '',
          response: {
            paymentId: 'pay-1',
            appointmentId: (props.appointment as { id?: string } | null)?.id ?? '',
            amountCents: 6000,
            receivedAt: '2026-11-30T12:00:00.000Z'
          }
        })
      }, 'émettre recorded'),
      Vue.h('button', {
        'data-stub': 'emit-close',
        'onClick': () => emit('update:open', false)
      }, 'fermer')
    ])
}

function clientListItem(overrides: Partial<ProviderClientListItem> = {}): ProviderClientListItem {
  return {
    clientProfileId: 'client-1',
    firstname: 'Marie',
    lastname: 'Dupont',
    email: 'marie@example.test',
    phone: '+33600000000',
    stage: 'active',
    onboardingCallDone: true,
    currentProgramMonth: null,
    computedStatus: 'active',
    stats: { consultationsCompleted: 0, appointmentsTotal: 0, lastAppointmentAt: null, nextAppointmentAt: null },
    createdAt: '2026-01-01T10:00:00.000Z',
    hasScheduledDiscovery: false,
    hasActiveDiscovery: false,
    ...overrides
  }
}

function appointment(overrides: Partial<ProviderClientDetailAppointment> = {}): ProviderClientDetailAppointment {
  return {
    id: 'appt-1',
    type: 'consultation',
    status: 'scheduled',
    scheduledAt: '2026-12-01T10:00:00.000Z',
    durationMinutes: 60,
    paymentStatus: 'unpaid',
    pricePlanId: 'plan-60',
    notes: null,
    cancelledAt: null,
    cancelledByRole: null,
    cancellationReason: null,
    cancellationReasonText: null,
    ...overrides
  }
}

function clientDetail(appointments: ProviderClientDetailAppointment[]): ProviderClientDetailResponse {
  return {
    client: {
      clientProfileId: 'client-1',
      firstname: 'Marie',
      lastname: 'Dupont',
      email: 'marie@example.test',
      phone: '+33600000000',
      emailMarketingOptIn: false,
      smsMarketingOptIn: false,
      emailConsentUpdatedAt: null,
      smsConsentUpdatedAt: null,
      consentSource: 'settings'
    },
    stage: 'active',
    onboardingCallDone: true,
    program: { currentProgramMonth: null, totalMonths: 0 },
    stats: { consultationsCompleted: 0, lastAppointmentAt: null, nextConsultationAt: null },
    computedStatus: 'active',
    isActivated: true,
    pausedAt: null,
    pauseReason: null,
    timezone: 'Europe/Paris',
    appointments,
    payments: []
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
  events: Array<{ name: string, payload: unknown }>
  searches: string[]
  state: () => Record<string, unknown>
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
}

async function mount(options: {
  clients?: ProviderClientListItem[]
  detail?: ProviderClientDetailResponse
  loadClient?: () => Promise<ProviderClientDetailResponse>
  open?: boolean
} = {}): Promise<Mounted> {
  const events: Mounted['events'] = []
  const searches: string[] = []
  const clients = options.clients ?? [clientListItem(), clientListItem({ clientProfileId: 'client-2', firstname: 'Jeanne', lastname: 'Martin' })]
  const detail = options.detail ?? clientDetail([appointment({ id: 'appt-1' }), appointment({ id: 'appt-2' })])

  let instance: SfcInstance | undefined
  const html = await renderSfc(MODAL, {
    props: {
      'open': options.open ?? true,
      'consultationPricePlansById': {
        'plan-60': {
          id: 'plan-60',
          label: 'Consultation 60 min',
          sortOrder: 1,
          durationMinutes: 60,
          amountCents: 6000,
          bufferAfterMinutes: 0,
          isActive: true
        }
      },
      'timeZone': 'Europe/Paris',
      'searchDelayMs': 0,
      'onRecorded': (payload: unknown) => events.push({ name: 'recorded', payload }),
      'onUpdate:open': (value: unknown) => events.push({ name: 'update:open', payload: value })
    },
    globals: {
      ...Vue,
      useMediaQuery: () => Vue.ref(true)
    },
    mocks: {
      [CLIENTS_SERVICE]: {
        listProviderClients: async (params: { q?: string }) => {
          searches.push(params.q ?? '')
          return { items: clients, page: { limit: 20, nextCursor: null } } satisfies ListProviderClientsResponse
        }
      },
      [DETAIL_SERVICE]: {
        getProviderClientDetail: async () => options.loadClient ? await options.loadClient() : detail
      },
      [PAYMENT_MODAL]: PaymentModalStub
    },
    stubs: STUBS,
    inspect: (rendered) => { instance = rendered as unknown as SfcInstance }
  })

  assert.ok(instance, 'instance de la modale absente après rendu')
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
    app.component('PaymentModal', PaymentModalStub as Vue.Component)
    const renderedHtml = await renderToString(app)
    return { html: renderedHtml, all: collect(tree) }
  }

  return {
    html,
    events,
    searches,
    state: () => current().setupState,
    view: renderNow
  }
}

function stubByName(all: Vue.VNode[], name: string): Vue.VNode | undefined {
  return all.find(vnode => (vnode.props ?? {})['data-stub'] === name)
}

function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object' && 'children' in node) {
    return textOf((node as { children?: unknown }).children)
  }
  return ''
}

function slotText(vnode: Vue.VNode): string {
  const slots = vnode.children as Record<string, (() => Vue.VNode[]) | undefined> | undefined
  return typeof slots?.default === 'function' ? textOf(slots.default()) : ''
}

function buttonsWithText(all: Vue.VNode[], text: string): Vue.VNode[] {
  return all.filter(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && slotText(vnode).includes(text)
  )
}

function encaisserButton(all: Vue.VNode[]): Vue.VNode | undefined {
  return all.find(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && (vnode.props ?? {}).icon === 'i-lucide-hand-coins'
  )
}

describe('phs-7-web — parcours Finance monté', () => {
  test('le montant de chaque consultation vient de l’index de tarifs partagé', async () => {
    const modal = await mount()
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    const { all } = await modal.view()

    const clientButton = buttonsWithText(all, 'marie@example.test')[0]
    assert.ok(clientButton, 'la liste initiale des clientes doit être chargée à l’ouverture')
    await fire(clientButton, 'onClick')

    const { html } = await modal.view()
    assert.match(html, /60,00\s?€/, 'le tarif de 60 € doit pré-remplir l’affichage de la ligne')
  })

  test('choisir une cliente puis « Encaisser » ouvre la modale de séance sur CETTE consultation', async () => {
    const modal = await mount()
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const initial = await modal.view()
    const clientButton = buttonsWithText(initial.all, 'marie@example.test')[0]
    assert.ok(clientButton)
    await fire(clientButton, 'onClick')

    const consultations = await modal.view()
    const buttons = consultations.all.filter(vnode =>
      (vnode.type as { name?: string } | null)?.name === 'UButton'
      && (vnode.props ?? {}).icon === 'i-lucide-hand-coins'
    )
    assert.equal(buttons.length, 2, 'les deux consultations impayées sont proposées')
    const second = buttons[1]
    assert.ok(second)
    fire(second, 'onClick')

    const after = await modal.view()
    const paymentModal = stubByName(after.all, 'PaymentModal')
    if (!paymentModal) assert.fail('la modale de paiement existante doit être montée')
    assert.equal((paymentModal.props ?? {})['data-open'], 'true')
    assert.equal((paymentModal.props ?? {})['data-appointment'], 'appt-2', 'la ligne cliquée, pas la première')
    assert.equal(stubByName(after.all, 'UModal')?.props?.['data-open'], 'false', 'le parcours se masque sous la modale de paiement')
  })

  test('pendant le chargement d’une cliente, l’attente est dite et les boutons sont bloqués', async () => {
    let release!: (value: ProviderClientDetailResponse) => void
    const pending = new Promise<ProviderClientDetailResponse>((resolve) => {
      release = resolve
    })
    const modal = await mount({ loadClient: async () => await pending })
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const initial = await modal.view()
    const clientButton = buttonsWithText(initial.all, 'marie@example.test')[0]
    if (!clientButton) assert.fail('la liste des clientes doit être chargée')
    const load = fire(clientButton, 'onClick')

    const during = await modal.view()
    const indicator = during.all.find(vnode => 'data-client-detail-pending' in (vnode.props ?? {}))
    assert.ok(indicator, 'l’attente du détail de la cliente doit être dite')
    const buttons = buttonsWithText(during.all, 'marie@example.test')
    assert.equal(buttons[0]?.props?.disabled, true, 'un second clic ne peut pas lancer un second chargement')

    release(clientDetail([appointment({ id: 'appt-1' })]))
    await load
  })

  test('la saisie de recherche est reliée à la machine du parcours', async () => {
    const modal = await mount()
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const { all } = await modal.view()
    const input = all.find(vnode => (vnode.type as { name?: string } | null)?.name === 'UInput')
    if (!input) assert.fail('le champ de recherche doit être rendu')

    fire(input, 'onUpdate:modelValue', 'Dupont')
    const entry = modal.state().entry as { clientQuery: { value: string } }
    assert.equal(entry.clientQuery.value, 'Dupont', 'la frappe écrit l’état de la machine')

    await new Promise<void>(resolve => setTimeout(resolve, 5))
    assert.ok(modal.searches.includes('Dupont'), 'la frappe déclenche la recherche serveur')
  })

  test('« Fermer » remonte la fermeture et revient au choix de cliente', async () => {
    const modal = await mount({
      detail: clientDetail([appointment({ id: 'appt-1' })])
    })
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const initial = await modal.view()
    const clientButton = buttonsWithText(initial.all, 'marie@example.test')[0]
    if (!clientButton) assert.fail('la liste des clientes doit être chargée')
    await fire(clientButton, 'onClick')

    const consultationStep = await modal.view()
    const close = buttonsWithText(consultationStep.all, 'Fermer')[0]
    if (!close) assert.fail('le bouton « Fermer » doit être rendu')
    fire(close, 'onClick')

    assert.deepEqual(modal.events, [{ name: 'update:open', payload: false }])
    const entry = modal.state().entry as { step: { value: string } }
    assert.equal(entry.step.value, 'client', 'le parcours revient à son point de départ')
  })

  test('un succès remonte `recorded`, retire la ligne et ferme le parcours', async () => {
    const modal = await mount({
      detail: clientDetail([appointment({ id: 'appt-1' })])
    })
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const initial = await modal.view()
    const clientButton = buttonsWithText(initial.all, 'marie@example.test')[0]
    assert.ok(clientButton)
    await fire(clientButton, 'onClick')

    const withPayment = await modal.view()
    const collectButton = encaisserButton(withPayment.all)
    if (!collectButton) assert.fail('le bouton « Encaisser » doit être rendu')
    fire(collectButton, 'onClick')

    const opened = await modal.view()
    const recorded = stubByName(opened.all, 'emit-recorded')
    if (!recorded) assert.fail('la modale de paiement doit exposer `recorded`')
    fire(recorded, 'onClick')

    assert.deepEqual(modal.events.map(event => event.name), ['recorded', 'update:open'])
    const payload = modal.events[0]?.payload as { appointmentId: string }
    assert.equal(payload.appointmentId, 'appt-1')
    assert.equal(modal.events[1]?.payload, false)

    const after = await modal.view()
    assert.equal(modal.state().entry !== undefined, true)
    const entry = modal.state().entry as { consultations: { value: unknown[] }, step: { value: string } }
    assert.deepEqual(entry.consultations.value, [])
    assert.equal(entry.step.value, 'client')
    assert.equal(/60,00/.test(after.html), false, 'plus aucune ligne à encaisser')
  })

  test('aucune consultation impayée : message explicite et pas de modale de paiement', async () => {
    const modal = await mount({
      detail: clientDetail([appointment({ paymentStatus: 'paid' })])
    })
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const initial = await modal.view()
    const clientButton = buttonsWithText(initial.all, 'marie@example.test')[0]
    assert.ok(clientButton)
    await fire(clientButton, 'onClick')

    const after = await modal.view()
    const alert = after.all.find(vnode =>
      (vnode.props ?? {})['data-stub'] === 'UAlert'
      && /Aucune consultation impayée à encaisser/.test(JSON.stringify(vnode.children ?? ''))
    )
    assert.ok(alert, 'le message doit dire pourquoi il n’y a rien à encaisser')
    assert.equal(stubByName(after.all, 'PaymentModal')?.props?.['data-open'], 'false')
  })
})
