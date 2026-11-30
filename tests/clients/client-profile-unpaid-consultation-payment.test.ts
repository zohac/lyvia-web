/**
 * `phs-7-web` — la fiche cliente MONTÉE : encaisser une consultation impayée.
 *
 * `AGENTS.md` §11.6 : une page qui câble des handlers doit être montée et ses
 * handlers INVOLVÉS. Avant ce fichier, la fiche cliente n'exposait aucun
 * encaissement de consultation : le geste n'existait que dans le tiroir du
 * calendrier (`phs-2-web`) et la carte Paiements ne montrait que les lignes
 * `payments` — une consultation impayée sans Checkout n'apparaissait nulle part.
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer `vatFranchiseActive` du `v-if` → l'action est proposée sans franchise ;
 *  - retirer la garde de `openManualPayment` → un appel direct ouvre la modale ;
 *  - ouvrir la modale sur `unpaidConsultations[0]` quel que soit le nombre → la
 *    praticienne ne choisit pas laquelle encaisser ;
 *  - appeler `refresh()` après succès → rechargement complet de la fiche ;
 *  - oublier `setAppointmentPaymentStatus` → la ligne « à encaisser » reste après succès ;
 *  - oublier de passer les consultations à la carte → la consultation reste invisible.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

import type {
  ProviderClientDetailAppointment,
  ProviderClientDetailResponse
} from '../../app/features/clients/api/clients.contract'
import type { ManualPaymentAppointment } from '../../app/features/manual-payments/domain/unpaid-consultations'
import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'
import { providerProgram } from '../manual-payments/fixtures'

const PAGE = 'app/pages/provider/clients/[clientProfileId].vue'

const DETAIL_COMPOSABLE = path.resolve(process.cwd(), 'app/features/clients/useProviderClientDetail.ts')
const CLIENTS_SERVICE = path.resolve(process.cwd(), 'app/features/clients/services/provider-clients.service.ts')
const CLIENT_DETAIL_SERVICE = path.resolve(process.cwd(), 'app/features/clients/services/provider-client-detail.service.ts')
const VAT_SERVICE = path.resolve(process.cwd(), 'app/features/vat-franchise/services/vat-franchise.service.ts')
const PROGRAMS_SERVICE = path.resolve(process.cwd(), 'app/features/programs/services/provider-programs.service.ts')
const PRICING_SERVICE = path.resolve(process.cwd(), 'app/features/pricing/services/provider-consultation-pricing.service.ts')

const APPOINTMENTS_SECTION = path.resolve(process.cwd(), 'app/components/organisms/ClientAppointmentHistorySection.vue')
const SUBSCRIPTIONS_SECTION = path.resolve(process.cwd(), 'app/components/organisms/ClientSubscriptionsSection.vue')
const PAYMENTS_SECTION = path.resolve(process.cwd(), 'app/components/organisms/ClientPaymentHistorySection.vue')
const PAUSE_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ClientPauseModal.vue')
const PROGRAM_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderProgramManualPaymentModal.vue')
const PAYMENT_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderCalendarManualPaymentModal.vue')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

function inertStub(name: string, extraProps: string[] = []) {
  return {
    name,
    props: ['open', 'clientProfileId', 'timezone', 'clientFirstname', 'clientName', 'loading', 'programs', 'consultations', 'consultationPricePlansById', ...extraProps],
    setup: () => () => Vue.h('div', { 'data-stub': name })
  }
}

const ProgramModalStub = {
  name: 'ProviderProgramManualPaymentModal',
  props: ['open', 'clientProfileId', 'clientName', 'programs'],
  emits: ['recorded', 'update:open'],
  setup: () => () => Vue.h('div', { 'data-stub': 'ProgramPaymentModal' })
}

/**
 * La carte Paiements est stubbée (son propre comportement est prouvé par
 * `client-payment-history-awaiting.test.ts`) : le stub enregistre ce que la
 * page lui transmet et permet de déclencher `collect`, le second point d'entrée
 * de l'encaissement.
 */
const PaymentSectionStub = {
  name: 'ClientPaymentHistorySection',
  props: {
    clientProfileId: { type: String, default: '' },
    timezone: { type: String, default: '' },
    consultations: { type: Array, default: () => [] },
    consultationPricePlansById: { type: Object, default: () => ({}) },
    canCollect: { type: Boolean, default: true },
    showFranchiseMessage: { type: Boolean, default: false }
  },
  emits: ['cancelled', 'collect'],
  setup: (props: Record<string, unknown>, { emit }: { emit: (event: string, ...args: unknown[]) => void }) => () => {
    const consultations = props.consultations as ManualPaymentAppointment[]
    return Vue.h('div', {
      'data-stub': 'ClientPaymentHistorySection',
      'data-consultations': String(consultations.length),
      'data-can-collect': String(props.canCollect ?? false),
      'data-show-franchise': String(props.showFranchiseMessage ?? false)
    }, [
      Vue.h('button', {
        'data-stub': 'emit-collect',
        'onClick': () => emit('collect', consultations[1] ?? consultations[0])
      }, 'collecter')
    ])
  }
}

/** La modale de séance : on vérifie QUI la page lui passe, pas son formulaire. */
const PaymentModalStub = {
  name: 'ProviderCalendarManualPaymentModal',
  props: {
    open: { type: Boolean, default: false },
    appointment: { type: Object, default: null },
    timeZone: { type: String, default: 'Europe/Paris' },
    consultationPricePlansById: { type: Object, default: () => ({}) }
  },
  emits: ['recorded', 'update:open'],
  setup: (props: Record<string, unknown>, { emit }: { emit: (event: string, ...args: unknown[]) => void }) => () => {
    const appointment = props.appointment as ManualPaymentAppointment | null
    return Vue.h('div', {
      'data-stub': 'ManualPaymentModal',
      'data-open': String(props.open ?? false),
      'data-appointment': String(appointment?.id ?? ''),
      'data-has-plan': String(Object.keys(props.consultationPricePlansById as object).length)
    }, [
      Vue.h('button', {
        'data-stub': 'emit-recorded',
        'onClick': () => emit('recorded', {
          appointmentId: appointment?.id ?? '',
          response: {
            paymentId: 'pay-1',
            appointmentId: appointment?.id ?? '',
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
}

const UCard = {
  name: 'UCard',
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UCard' }, [
      ...(slots.header?.() ?? []),
      ...(slots.default?.() ?? [])
    ])
}

const UModal = {
  name: 'UModal',
  props: ['open', 'fullscreen', 'dismissible', 'title'],
  emits: ['update:open'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', {
      'data-stub': 'UModal',
      'data-open': String(props.open ?? false),
      'data-title': String(props.title ?? '')
    }, [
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
    disabled: { type: Boolean, default: false },
    href: { type: String, default: undefined },
    to: { type: String, default: undefined },
    block: { type: Boolean, default: false }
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

const STUBS = {
  UCard,
  UModal,
  UButton,
  UBadge: {
    name: 'UBadge',
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('span', { 'data-stub': 'UBadge' }, slots.default?.() ?? [])
  },
  UAlert: {
    name: 'UAlert',
    props: ['color', 'variant', 'title', 'description', 'icon'],
    setup: (props: Record<string, unknown>) => () =>
      Vue.h('div', { 'data-stub': 'UAlert' }, String(props.description ?? ''))
  },
  UFormField: {
    name: 'UFormField',
    props: ['label', 'name', 'error', 'help', 'required'],
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('div', { 'data-stub': 'UFormField' }, slots.default?.() ?? [])
  },
  UInput: {
    name: 'UInput',
    props: ['modelValue', 'type', 'placeholder', 'disabled'],
    setup: () => () => Vue.h('div', { 'data-stub': 'UInput' })
  },
  USkeleton: {
    name: 'USkeleton',
    setup: () => () => Vue.h('span', { 'data-stub': 'USkeleton' })
  },
  AtomsDsPageHeader: {
    name: 'AtomsDsPageHeader',
    props: ['title', 'subtitle', 'accentBar'],
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('header', { 'data-stub': 'AtomsDsPageHeader' }, [
        ...(slots.actions?.() ?? []),
        ...(slots.back?.() ?? [])
      ])
  },
  AtomsDsErrorState: {
    name: 'AtomsDsErrorState',
    props: ['message'],
    setup: () => () => Vue.h('div', { 'data-stub': 'AtomsDsErrorState' })
  }
} as unknown as Record<string, Record<string, unknown>>

const MOUNTED_CHILDREN = {
  [APPOINTMENTS_SECTION]: inertStub('ClientAppointmentHistorySection'),
  [SUBSCRIPTIONS_SECTION]: inertStub('ClientSubscriptionsSection'),
  [PAYMENTS_SECTION]: PaymentSectionStub,
  [PAUSE_MODAL]: inertStub('ClientPauseModal'),
  [PROGRAM_MODAL]: ProgramModalStub,
  [PAYMENT_MODAL]: PaymentModalStub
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

function detail(appointments: ProviderClientDetailAppointment[]): ProviderClientDetailResponse {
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
  notices: Array<{ title?: string, description?: string, color?: string }>
  calls: { franchise: number, programs: number, pricing: number, refresh: number }
  state: () => Record<string, unknown>
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
  mount: () => Promise<void>
}

interface Behaviour {
  franchise?: () => Promise<{ active: boolean, declaredAt: string | null }>
  appointments?: ProviderClientDetailAppointment[]
}

async function mountPage(behaviour: Behaviour = {}): Promise<Mounted> {
  const notices: Mounted['notices'] = []
  const calls = { franchise: 0, programs: 0, pricing: 0, refresh: 0 }
  const mountedHooks: Array<() => unknown> = []

  const franchise = behaviour.franchise ?? (async () => ({ active: true, declaredAt: '2026-11-01T10:00:00.000Z' }))
  const pageDetail = detail(behaviour.appointments ?? [appointment()])

  let instance: SfcInstance | undefined
  const html = await renderSfc(PAGE, {
    globals: {
      ...Vue,
      definePageMeta: () => {},
      useRoute: () => ({ params: { clientProfileId: 'client-1' } }),
      createError: (options: unknown) => { throw new Error(`createError: ${JSON.stringify(options)}`) },
      useToast: () => ({ add: (notice: { title?: string, description?: string, color?: string }) => notices.push(notice) }),
      onMounted: (hook: () => unknown) => { mountedHooks.push(hook) }
    },
    mocks: {
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [DETAIL_COMPOSABLE]: {
        useProviderClientDetail: async () => ({
          pending: Vue.ref(false),
          errorMessage: Vue.ref<string | null>(null),
          detail: Vue.ref(pageDetail),
          refresh: async () => { calls.refresh += 1 }
        })
      },
      [CLIENTS_SERVICE]: {
        pauseClient: async () => pageDetail,
        reactivateClient: async () => pageDetail,
        convertLeadToActive: async () => pageDetail,
        updateProviderClient: async () => pageDetail
      },
      [CLIENT_DETAIL_SERVICE]: { resendActivation: async () => ({}) },
      [VAT_SERVICE]: {
        getVatFranchise: async () => {
          calls.franchise += 1
          return await franchise()
        }
      },
      [PROGRAMS_SERVICE]: {
        listMyPrograms: async () => {
          calls.programs += 1
          return { programs: [providerProgram()] }
        }
      },
      [PRICING_SERVICE]: {
        listMyConsultationPricePlans: async () => {
          calls.pricing += 1
          return {
            providerId: 'provider-1',
            currency: 'EUR',
            plans: [{
              id: 'plan-60',
              label: 'Consultation 60 min',
              sortOrder: 1,
              durationMinutes: 60,
              amountCents: 6000,
              bufferAfterMinutes: 0,
              isActive: true
            }]
          }
        }
      },
      ...MOUNTED_CHILDREN
    },
    stubs: STUBS,
    inspect: (rendered) => { instance = rendered as unknown as SfcInstance }
  })

  assert.ok(instance, 'instance de la page absente après rendu')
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
    notices,
    calls,
    state: () => current().setupState,
    view: renderNow,
    async mount() {
      assert.equal(mountedHooks.length, 1, 'la page charge son contexte de paiement au montage')
      mountedHooks[0]!()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
  }
}

function actionButton(all: Vue.VNode[]): Vue.VNode | undefined {
  return all.find(vnode =>
    (vnode.type as { name?: string } | null)?.name === 'UButton'
    && collect(vnode).some(child => (child.props ?? {}).name === 'lucide:hand-coins')
  )
}

function stubByName(all: Vue.VNode[], name: string): Vue.VNode | undefined {
  return all.find(vnode => (vnode.props ?? {})['data-stub'] === name)
}

function sectionReloadSpy(): { reload: () => Promise<void>, calls: () => number } {
  let count = 0
  return {
    reload: async () => { count += 1 },
    calls: () => count
  }
}

describe('phs-7-web — fiche cliente montée : encaisser une consultation', () => {
  test('avec franchise et une consultation impayée, l’action ouvre la modale avec le tarif', async () => {
    const page = await mountPage()
    await page.mount()

    assert.equal(page.calls.franchise, 1)
    assert.equal(page.calls.pricing, 1, 'l’index des tarifs est chargé une fois')

    const { html, all } = await page.view()
    assert.match(html, /Enregistrer un paiement/)

    const button = actionButton(all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const after = await page.view()
    const modal = stubByName(after.all, 'ManualPaymentModal')
    if (!modal) assert.fail('la modale de paiement doit être montée')
    assert.equal((modal.props ?? {})['data-open'], 'true')
    assert.equal((modal.props ?? {})['data-appointment'], 'appt-1')
    assert.equal((modal.props ?? {})['data-has-plan'], '1', 'le tarif part vers la modale')
  })

  test('plusieurs consultations impayées : la praticienne choisit celle à encaisser', async () => {
    const page = await mountPage({
      appointments: [
        appointment({ id: 'appt-1' }),
        appointment({ id: 'appt-2', scheduledAt: '2026-12-02T10:00:00.000Z' })
      ]
    })
    await page.mount()

    const { all } = await page.view()
    const button = actionButton(all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const withSelection = await page.view()
    const selection = withSelection.all.find(vnode =>
      (vnode.props ?? {})['data-stub'] === 'UModal'
      && (vnode.props ?? {})['data-title'] === 'Choisir la consultation à encaisser'
    )
    if (!selection) assert.fail('la sélection doit être proposée')
    assert.equal((selection.props ?? {})['data-open'], 'true')
    const collectButtons = withSelection.all.filter(vnode =>
      (vnode.type as { name?: string } | null)?.name === 'UButton'
      && (vnode.props ?? {}).icon === 'i-lucide-hand-coins'
    )
    assert.equal(collectButtons.length, 2)
    fire(collectButtons[1]!, 'onClick')

    const after = await page.view()
    const modal = stubByName(after.all, 'ManualPaymentModal')
    assert.equal((modal?.props ?? {})['data-open'], 'true')
    assert.equal((modal?.props ?? {})['data-appointment'], 'appt-2', 'la consultation choisie, pas la première')
  })

  test('aucune consultation impayée : action absente et une phrase dit qu’il n’y a rien à encaisser', async () => {
    const page = await mountPage({ appointments: [appointment({ paymentStatus: 'paid' })] })
    await page.mount()

    const { html, all } = await page.view()
    assert.equal(/Enregistrer un paiement/.test(html), false)
    assert.match(html, /Aucune consultation impayée à encaisser\./)
    assert.equal(actionButton(all), undefined)
  })

  test('franchise inactive : aucune action, mais la consultation impayée reste visible', async () => {
    const page = await mountPage({ franchise: async () => ({ active: false, declaredAt: null }) })
    await page.mount()

    const { html, all } = await page.view()
    assert.equal(/Enregistrer un paiement/.test(html), false)
    assert.match(html, /Déclarez votre franchise en base de TVA/)

    // La carte reçoit les consultations (l'impayé doit se voir) mais PAS le
    // droit d'encaisser : ses lignes n'offrent pas « Encaisser » (fail-closed).
    const section = stubByName(all, 'ClientPaymentHistorySection')
    assert.equal((section?.props ?? {})['data-consultations'], '1')
    assert.equal((section?.props ?? {})['data-can-collect'], 'false')
    assert.equal((section?.props ?? {})['data-show-franchise'], 'true')

    ;(page.state().openManualPayment as () => void)()
    const unpaid = page.state().unpaidConsultations as ManualPaymentAppointment[]
    const first = unpaid[0]
    if (first) {
      ;(page.state().openPaymentFor as (appointment: ManualPaymentAppointment) => void)(first)
    }
    const after = await page.view()
    assert.equal((stubByName(after.all, 'ManualPaymentModal')?.props ?? {})['data-open'], 'false')
  })

  test('la phrase franchise n’apparaît qu’une fois l’état connu et inactif', async () => {
    let release!: (value: { active: boolean, declaredAt: string | null }) => void
    const pending = new Promise<{ active: boolean, declaredAt: string | null }>((resolve) => {
      release = resolve
    })
    const page = await mountPage({ franchise: async () => await pending })
    await page.mount()

    const before = await page.view()
    assert.equal(/Déclarez votre franchise/.test(before.html), false, 'aucune phrase pendant la lecture')
    const beforeSection = stubByName(before.all, 'ClientPaymentHistorySection')
    assert.equal((beforeSection?.props ?? {})['data-show-franchise'], 'false')
    assert.equal((beforeSection?.props ?? {})['data-can-collect'], 'false', 'fail-closed pendant la lecture')

    release({ active: false, declaredAt: null })
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const after = await page.view()
    assert.match(after.html, /Déclarez votre franchise en base de TVA/)
    const afterSection = stubByName(after.all, 'ClientPaymentHistorySection')
    assert.equal((afterSection?.props ?? {})['data-show-franchise'], 'true')
    assert.equal((afterSection?.props ?? {})['data-can-collect'], 'false')
  })

  test('fermer la modale de paiement efface la sélection locale', async () => {
    const page = await mountPage()
    await page.mount()

    const { all } = await page.view()
    const button = actionButton(all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const opened = await page.view()
    const close = stubByName(opened.all, 'emit-close')
    if (!close) assert.fail('la modale doit exposer `update:open`')
    fire(close, 'onClick')

    assert.equal(page.state().manualPaymentModalOpen, false)
    assert.equal(page.state().manualPaymentAppointment, null)
  })

  test('annuler le paiement d’une séance la remet à encaisser localement', async () => {
    const page = await mountPage()
    await page.mount()

    await (page.state().handleManualPaymentRecorded as (payload: unknown) => Promise<void>)({
      appointmentId: 'appt-1',
      response: {
        paymentId: 'pay-1',
        appointmentId: 'appt-1',
        amountCents: 6000,
        receivedAt: '2026-11-30T12:00:00.000Z'
      }
    })
    assert.deepEqual(page.state().unpaidConsultations, [], 'la séance est payée localement')

    await (page.state().handlePaymentCancelled as (payload: unknown) => Promise<void>)({ appointmentId: 'appt-1' })

    const unpaid = page.state().unpaidConsultations as ManualPaymentAppointment[]
    assert.equal(unpaid.length, 1, 'la séance annulée revient dans « À encaisser »')
    assert.equal(unpaid[0]?.id, 'appt-1')
  })

  test('GET de franchise en échec : aucune action (fail-closed)', async () => {
    const page = await mountPage({
      franchise: async () => {
        throw new Error('réseau')
      }
    })
    await page.mount()

    const { html } = await page.view()
    assert.equal(/Enregistrer un paiement/.test(html), false)

    ;(page.state().openManualPayment as () => void)()
    const after = await page.view()
    assert.equal((stubByName(after.all, 'ManualPaymentModal')?.props ?? {})['data-open'], 'false')
  })

  test('encaissement réussi : toast, disparition locale et relecture des deux sections, sans rechargement', async () => {
    const page = await mountPage()
    await page.mount()

    const appointments = sectionReloadSpy()
    const payments = sectionReloadSpy()
    page.state().appointmentsSectionRef = appointments
    page.state().paymentsSectionRef = payments

    const { all } = await page.view()
    const button = actionButton(all)
    if (!button) assert.fail('l’action doit être proposée')
    fire(button, 'onClick')

    const opened = await page.view()
    const recorded = stubByName(opened.all, 'emit-recorded')
    if (!recorded) assert.fail('la modale doit exposer `recorded`')
    fire(recorded, 'onClick')
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    assert.equal(page.notices.length, 1)
    assert.equal(page.notices[0]?.title, 'Paiement enregistré')
    assert.equal(page.notices[0]?.color, 'success')

    const unpaid = page.state().unpaidConsultations as ManualPaymentAppointment[]
    assert.deepEqual(unpaid, [], 'la ligne « à encaisser » disparaît sans refetch')
    assert.equal(appointments.calls(), 1, 'la section séances se relit')
    assert.equal(payments.calls(), 1, 'la section paiements se relit')
    assert.equal(page.calls.refresh, 0, 'aucun rechargement complet de la fiche')
  })

  test('la carte Paiements reçoit les consultations et peut ouvrir la modale', async () => {
    const page = await mountPage({
      appointments: [appointment({ id: 'appt-1' }), appointment({ id: 'appt-2' })]
    })
    await page.mount()

    const rendered = await page.view()
    const section = stubByName(rendered.all, 'ClientPaymentHistorySection')
    if (!section) assert.fail('la carte Paiements doit être montée')
    assert.equal((section.props ?? {})['data-consultations'], '2')

    const collectButton = stubByName(rendered.all, 'emit-collect')
    if (!collectButton) assert.fail('la carte doit pouvoir remonter un encaissement')
    fire(collectButton, 'onClick')

    const after = await page.view()
    const modal = stubByName(after.all, 'ManualPaymentModal')
    assert.equal((modal?.props ?? {})['data-open'], 'true')
    assert.equal((modal?.props ?? {})['data-appointment'], 'appt-2')
  })
})
