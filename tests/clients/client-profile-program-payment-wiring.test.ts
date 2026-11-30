/**
 * `phs-5-web` (CAP-2) — la fiche cliente MONTÉE : la franchise fail-closed, la
 * mise à jour après un paiement de programme et la conséquence d'une annulation.
 *
 * `AGENTS.md` §11.6 : « A page that wires uploads or handlers must be mounted by
 * a test ». Avant ce fichier, `pages/provider/clients/[clientProfileId].vue`
 * n'était lu que par `tests/consent/contact-consent-wiring.test.ts` (assertions
 * de source) : retirer `vatFranchiseActive &&` du `v-if` du bouton, ou l'appel
 * qui relit les abonnements après un enregistrement, ne faisait tomber aucun
 * gate.
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer `vatFranchiseActive` du `v-if` → l'action est proposée sans
 *    déclaration de franchise (l'API refuserait en 422) ;
 *  - retirer la garde de `openProgramPaymentModal` → un appel direct ouvre le
 *    modal sans franchise ;
 *  - remplacer le `catch` de `getVatFranchise` par autre chose que `false` →
 *    l'échec du GET n'est plus fail-closed ;
 *  - appeler `refresh()` après l'enregistrement → rechargement complet de la
 *    fiche (et fiche remplacée par un état d'erreur si la relecture échoue) ;
 *  - relire les abonnements sur une annulation de séance (ou les rendez-vous
 *    sur une annulation de programme) → mauvais panneau rafraîchi.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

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
const MANUAL_PAYMENT_MODAL = path.resolve(process.cwd(), 'app/components/organisms/ProviderCalendarManualPaymentModal.vue')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

/** Stub inerte : le comportement de ces composants n'est pas ce qu'on monte ici. */
function inertStub(name: string, extraProps: string[] = []) {
  return {
    name,
    props: ['open', 'clientProfileId', 'timezone', 'clientFirstname', 'clientName', 'loading', 'programs', ...extraProps],
    setup: () => () => Vue.h('div', { 'data-stub': name })
  }
}

/**
 * Le modal de paiement de programme : le parent lui passe `open` et `programs`,
 * et reçoit `recorded` / `update:open`. Le stub expose les deux émissions pour
 * que le test INVOLVE le câblage du template, jamais une regex.
 */
const ProgramModalStub = {
  name: 'ProviderProgramManualPaymentModal',
  props: {
    open: { type: Boolean, default: false },
    clientProfileId: { type: String, default: '' },
    programs: { type: Array, default: () => [] }
  },
  emits: ['recorded', 'update:open'],
  setup: (props: Record<string, unknown>, { emit }: { emit: (event: string, ...args: unknown[]) => void }) => () =>
    Vue.h('div', {
      'data-stub': 'ProgramPaymentModal',
      'data-open': String(props.open ?? false),
      'data-programs': String((props.programs as unknown[] | undefined)?.length ?? 0)
    }, [
      Vue.h('button', {
        'data-stub': 'emit-recorded',
        'onClick': () => emit('recorded', {
          programId: 'program-1',
          response: {
            paymentId: 'pay-1',
            programSubscriptionId: 'sub-1',
            amountCents: 30000,
            receivedAt: '2026-11-28T12:00:00.000Z'
          }
        })
      }, 'émettre recorded'),
      Vue.h('button', {
        'data-stub': 'emit-close',
        'onClick': () => emit('update:open', false)
      }, 'fermer')
    ])
}

const STUBS = {
  UCard: {
    name: 'UCard',
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('div', { 'data-stub': 'UCard' }, [
        ...(slots.header?.() ?? []),
        ...(slots.default?.() ?? [])
      ])
  },
  UButton: {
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
    setup: (props: Record<string, unknown>, { slots, emit }: {
      slots: SlotMap
      emit: (event: string) => void
    }) => () =>
      Vue.h('button', {
        'data-stub': 'UButton',
        'data-icon': String(props.icon ?? ''),
        'disabled': Boolean(props.disabled),
        'onClick': () => { if (!props.disabled) emit('click') }
      }, slots.default?.() ?? [])
  },
  UBadge: {
    name: 'UBadge',
    setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
      Vue.h('span', { 'data-stub': 'UBadge' }, slots.default?.() ?? [])
  },
  UModal: {
    name: 'UModal',
    props: ['open', 'fullscreen', 'dismissible', 'title'],
    emits: ['update:open'],
    setup: () => () => Vue.h('div', { 'data-stub': 'UModal' })
  },
  UAlert: {
    name: 'UAlert',
    props: ['color', 'variant', 'title', 'description', 'icon'],
    setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' })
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
  },
  AtomsDsEmptyState: inertStub('AtomsDsEmptyState', ['icon', 'title', 'description'])
} as unknown as Record<string, Record<string, unknown>>

const MOUNTED_CHILDREN = {
  [APPOINTMENTS_SECTION]: inertStub('ClientAppointmentHistorySection'),
  [SUBSCRIPTIONS_SECTION]: inertStub('ClientSubscriptionsSection'),
  [PAYMENTS_SECTION]: inertStub('ClientPaymentHistorySection'),
  [PAUSE_MODAL]: inertStub('ClientPauseModal'),
  [PROGRAM_MODAL]: ProgramModalStub,
  [MANUAL_PAYMENT_MODAL]: inertStub('ProviderCalendarManualPaymentModal')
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
  calls: { franchise: number, programs: number, refresh: number }
  state: () => Record<string, unknown>
  view: () => Promise<{ html: string, all: Vue.VNode[] }>
  mount: () => Promise<void>
}

interface Behaviour {
  franchise?: () => Promise<{ active: boolean, declaredAt: string | null }>
  programs?: () => Promise<{ programs: Array<ReturnType<typeof providerProgram>> }>
}

const DETAIL = {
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
    consentSource: 'settings' as const
  },
  stage: 'active' as const,
  onboardingCallDone: true,
  program: { currentProgramMonth: null, totalMonths: 0 },
  stats: { consultationsCompleted: 0, lastAppointmentAt: null, nextConsultationAt: null },
  computedStatus: 'active' as const,
  isActivated: true,
  pausedAt: null,
  pauseReason: null,
  timezone: 'Europe/Paris',
  appointments: [],
  payments: []
}

async function mountPage(behaviour: Behaviour = {}): Promise<Mounted> {
  const notices: Mounted['notices'] = []
  const calls = { franchise: 0, programs: 0, refresh: 0 }
  const mountedHooks: Array<() => unknown> = []

  const franchise = behaviour.franchise ?? (async () => ({ active: true, declaredAt: '2026-11-01T10:00:00.000Z' }))
  const programs = behaviour.programs ?? (async () => ({ programs: [providerProgram()] }))

  let instance: SfcInstance | undefined
  const html = await renderSfc(PAGE, {
    globals: {
      // Les APIs de Vue et les auto-imports Nuxt sont des variables LIBRES dans
      // le `<script setup>` compilé : elles se fournissent ici, pas par le
      // module `vue`.
      ...Vue,
      definePageMeta: () => {},
      useRoute: () => ({ params: { clientProfileId: 'client-1' } }),
      createError: (options: unknown) => { throw new Error(`createError: ${JSON.stringify(options)}`) },
      useToast: () => ({ add: (notice: { title?: string, description?: string, color?: string }) => notices.push(notice) }),
      // Le rendu SSR n'exécute pas `onMounted` : la page l'enregistre pour de
      // vrai, le test l'invoque.
      onMounted: (hook: () => unknown) => { mountedHooks.push(hook) }
    },
    mocks: {
      // `vue` réel, `onMounted` capturé : le rendu SSR ne l'exécute pas.
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [DETAIL_COMPOSABLE]: {
        useProviderClientDetail: async () => ({
          pending: Vue.ref(false),
          errorMessage: Vue.ref<string | null>(null),
          detail: Vue.ref(DETAIL),
          refresh: async () => { calls.refresh += 1 }
        })
      },
      [CLIENTS_SERVICE]: {
        pauseClient: async () => DETAIL,
        reactivateClient: async () => DETAIL,
        convertLeadToActive: async () => DETAIL,
        updateProviderClient: async () => DETAIL
      },
      [CLIENT_DETAIL_SERVICE]: {
        resendActivation: async () => ({})
      },
      [VAT_SERVICE]: {
        getVatFranchise: async () => {
          calls.franchise += 1
          return await franchise()
        }
      },
      [PROGRAMS_SERVICE]: {
        listMyPrograms: async () => {
          calls.programs += 1
          return await programs()
        }
      },
      [PRICING_SERVICE]: {
        listMyConsultationPricePlans: async () => ({
          providerId: 'provider-1',
          currency: 'EUR',
          plans: []
        })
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
    notices,
    calls,
    state: () => current().setupState,
    view: renderNow,
    async mount() {
      assert.equal(mountedHooks.length, 1, 'la page doit charger le contexte de paiement au montage')
      mountedHooks[0]!()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
  }
}

function findStub(all: Vue.VNode[], stub: string): Vue.VNode | undefined {
  return all.find(vnode => (vnode.props ?? {})['data-stub'] === stub)
}

/**
 * Le bouton `UButton` qui porte une icône donnée dans son slot. Le câblage
 * `@click` vit sur le VNode du composant : c'est lui que le test invoque.
 */
function buttonWithSlotIcon(all: Vue.VNode[], icon: string): Vue.VNode | undefined {
  return all.find((vnode) => {
    if ((vnode.type as { name?: string } | null)?.name !== 'UButton') return false
    const slots = vnode.children as Record<string, (() => Vue.VNode[]) | undefined> | undefined
    const children = typeof slots?.default === 'function' ? slots.default() : []
    return collect(children).some(child => (child.props ?? {}).name === icon)
  })
}

function sectionReloadSpy(): { reload: () => Promise<void>, calls: () => number } {
  let count = 0
  return {
    reload: async () => { count += 1 },
    calls: () => count
  }
}

describe('phs-5-web — fiche cliente montée : paiement manuel d’un programme', () => {
  test('sans franchise active, l’action n’est pas proposée (fail-closed)', async () => {
    const page = await mountPage({ franchise: async () => ({ active: false, declaredAt: null }) })
    await page.mount()

    assert.equal(page.calls.franchise, 1)
    const { html } = await page.view()
    assert.equal(/Noter un paiement de programme/.test(html), false)

    // Un appel direct ne l'ouvre pas non plus.
    await (page.state().openProgramPaymentModal as () => void)()
    assert.equal(page.state().programPaymentModalOpen, false)
  })

  test('si le GET de franchise échoue, l’action n’est pas proposée non plus', async () => {
    const page = await mountPage({
      franchise: async () => { throw new Error('réseau') }
    })
    await page.mount()

    const { html } = await page.view()
    assert.equal(/Noter un paiement de programme/.test(html), false)
    await (page.state().openProgramPaymentModal as () => void)()
    assert.equal(page.state().programPaymentModalOpen, false)
  })

  test('sans programme actif, l’action n’est pas proposée', async () => {
    const page = await mountPage({
      programs: async () => ({ programs: [providerProgram({ status: 'inactive' })] })
    })
    await page.mount()

    const { html } = await page.view()
    assert.equal(/Noter un paiement de programme/.test(html), false)
  })

  test('avec franchise et programme actif, l’action ouvre le modal sur les programmes actifs', async () => {
    const page = await mountPage()
    await page.mount()

    assert.equal(page.calls.programs, 1)
    const { html, all } = await page.view()
    assert.match(html, /Noter un paiement de programme/)

    const button = buttonWithSlotIcon(all, 'lucide:credit-card')
    if (!button) assert.fail('le bouton d’action doit être rendu')
    fire(button, 'onClick')

    assert.equal(page.state().programPaymentModalOpen, true)
    const after = await page.view()
    const modal = findStub(after.all, 'ProgramPaymentModal')
    if (!modal) assert.fail('le modal doit être monté')
    assert.equal((modal.props ?? {})['data-open'], 'true')
    assert.equal((modal.props ?? {})['data-programs'], '1')
  })

  test('enregistrement : toast de succès et relecture des deux sections, SANS rechargement de la fiche', async () => {
    const page = await mountPage()
    await page.mount()

    const subscriptions = sectionReloadSpy()
    const payments = sectionReloadSpy()
    page.state().subscriptionsSectionRef = subscriptions
    page.state().paymentsSectionRef = payments

    // L'émission du modal est INVOLVÉE : c'est le câblage `@recorded` du template.
    const { all } = await page.view()
    const recorded = findStub(all, 'emit-recorded')
    if (!recorded) assert.fail('le modal doit exposer son émission `recorded`')
    fire(recorded, 'onClick')
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    assert.equal(page.notices.length, 1)
    assert.equal(page.notices[0]?.title, 'Paiement de programme enregistré')
    assert.equal(page.notices[0]?.color, 'success')
    assert.equal(page.state().programPaymentModalOpen, false, 'le modal se ferme')
    assert.equal(subscriptions.calls(), 1, 'la liste des abonnements reflète le nouvel abonnement')
    assert.equal(payments.calls(), 1, 'la liste des paiements reflète le nouveau paiement')
    assert.equal(page.calls.refresh, 0, 'aucun rechargement complet de la fiche')
  })

  test('annuler un paiement de PROGRAMME : message PO, abonnements relus, rendez-vous intacts', async () => {
    const page = await mountPage()
    await page.mount()

    const appointments = sectionReloadSpy()
    const subscriptions = sectionReloadSpy()
    const payments = sectionReloadSpy()
    page.state().appointmentsSectionRef = appointments
    page.state().subscriptionsSectionRef = subscriptions
    page.state().paymentsSectionRef = payments

    await (page.state().handlePaymentCancelled as (payload: unknown) => Promise<void>)({ appointmentId: null })

    assert.equal(page.notices.length, 1)
    assert.match(page.notices[0]?.description ?? '', /séances déjà réservées restent couvertes/)
    assert.equal(subscriptions.calls(), 1, 'l’abonnement annulé doit se relire')
    assert.equal(appointments.calls(), 0, 'aucune séance n’est retirée : rien à relire')
    assert.equal(payments.calls(), 0, 'la ligne s’est déjà marquée annulée : pas de perte de pagination')
  })

  test('annuler le paiement d’une SÉANCE : les rendez-vous sont relus, pas les abonnements', async () => {
    const page = await mountPage()
    await page.mount()

    const appointments = sectionReloadSpy()
    const subscriptions = sectionReloadSpy()
    const payments = sectionReloadSpy()
    page.state().appointmentsSectionRef = appointments
    page.state().subscriptionsSectionRef = subscriptions
    page.state().paymentsSectionRef = payments

    await (page.state().handlePaymentCancelled as (payload: unknown) => Promise<void>)({ appointmentId: 'appt-42' })

    assert.equal(appointments.calls(), 1, 'la séance repasse « impayée » : la liste doit le dire')
    assert.equal(subscriptions.calls(), 0)
    assert.equal(payments.calls(), 0)
    assert.equal(page.notices[0]?.description, undefined, 'aucun message d’abonnement sur une séance')
  })
})
