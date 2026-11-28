/**
 * `phs-2-web` — le modal de paiement manuel MONTÉ et PILOTÉ.
 *
 * Le harnais rend en SSR : le rendu prouve la structure accessible (labels et
 * aide reliés aux champs par `UFormField`) et le pré-remplissage, puis
 * `submit` est INVOLVÉ sur l'instance rendue — jamais lu en regex. C'est ce qui
 * distingue ce fichier d'un test de source (`AGENTS.md` §11.6).
 *
 * Mutations tuées par ce fichier (vérifiées par retrait, puis restauration) :
 *  - retirer l'émission `recorded` → le parent ne reçoit plus jamais le succès ;
 *  - retirer l'émission `update:open` false → le modal reste ouvert après succès ;
 *  - retirer le garde `if (machine.saving.value) return` → second POST ;
 *  - retirer la validation du montant → champ vide envoyé, appel réseau parti ;
 *  - retirer `prefillAmountCents` → montant vide alors que le tarif est connu.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import type {
  RecordManualPaymentRequest,
  RecordManualPaymentResponse
} from '../../app/features/manual-payments/api/manual-payment.contract'
import { ApiFetchError } from '../../app/services/api/api-error'
import { renderSfc } from '../helpers/render-sfc'
import { consultationAppointment, consultationPricePlan } from './fixtures'

const MODAL = 'app/components/organisms/ProviderCalendarManualPaymentModal.vue'
const SERVICE = path.resolve(process.cwd(), 'app/features/manual-payments/services/manual-payment.service.ts')
// Le harnais recompile les modules du SFC depuis la source : sans ce mock, la
// machine voit une AUTRE classe `ApiFetchError` que le test et `instanceof`
// échoue — les codes nommés ne seraient alors jamais reconnus.
const API_ERROR = path.resolve(process.cwd(), 'app/services/api/api-error.ts')

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

const UModal = {
  name: 'UModal',
  props: ['open', 'fullscreen', 'dismissible', 'title'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UModal', 'data-open': String(props.open ?? false) }, [
      Vue.h('h2', { 'data-stub': 'UModalTitle' }, String(props.title ?? '')),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
}

const UFormField = {
  name: 'UFormField',
  props: ['label', 'name', 'error', 'help', 'ui'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-form-field': String(props.name ?? '') }, [
      Vue.h('label', { 'data-label': String(props.label ?? ''), 'for': String(props.name ?? '') }, String(props.label ?? '')),
      ...(slots.default?.() ?? []),
      props.error ? Vue.h('p', { 'data-field-error': '' }, String(props.error)) : null,
      props.help ? Vue.h('p', { 'data-field-help': '' }, String(props.help)) : null
    ])
}

const UButton = {
  name: 'UButton',
  props: ['color', 'variant', 'size', 'icon', 'loading', 'disabled'],
  emits: ['click'],
  setup: (props: Record<string, unknown>, { slots, emit }: { slots: SlotMap, emit: (event: string) => void }) => () =>
    Vue.h('button', {
      'data-stub': 'UButton',
      'data-icon': String(props.icon ?? ''),
      'disabled': Boolean(props.disabled),
      'onClick': () => {
        if (!props.disabled) emit('click')
      }
    }, slots.default?.() ?? [])
}

const STUBS = {
  UModal,
  UFormField,
  UButton,
  UAlert: { name: 'UAlert', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' }) },
  USelect: { name: 'USelect', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'USelect' }) },
  UInput: { name: 'UInput', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UInput' }) },
  UTextarea: { name: 'UTextarea', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UTextarea' }) }
}

interface Mounted {
  html: string
  events: Array<{ name: string, payload: unknown }>
  bodies: Array<{ appointmentId: string, body: RecordManualPaymentRequest }>
  state: Record<string, unknown>
}

async function mount(options: {
  appointment?: ReturnType<typeof consultationAppointment>
  plans?: Record<string, unknown>
  timeZone?: string
  record?: (body: RecordManualPaymentRequest) => Promise<RecordManualPaymentResponse>
} = {}): Promise<Mounted> {
  const events: Mounted['events'] = []
  const bodies: Mounted['bodies'] = []
  const record = options.record ?? (async (body: RecordManualPaymentRequest) => ({
    paymentId: 'pay-1',
    appointmentId: 'appt-1',
    amountCents: body.amountCents,
    receivedAt: body.receivedAt
  }))

  let instance: Vue.ComponentInternalInstance | undefined
  const html = await renderSfc(MODAL, {
    props: {
      'open': true,
      'appointment': options.appointment ?? consultationAppointment(),
      'timeZone': options.timeZone ?? 'Europe/Paris',
      'consultationPricePlansById': options.plans ?? { 'plan-60': consultationPricePlan() },
      'onRecorded': (payload: unknown) => events.push({ name: 'recorded', payload }),
      'onUpdate:open': (value: unknown) => events.push({ name: 'update:open', payload: value })
    },
    globals: {
      useToast: () => ({ add: () => {} }),
      useMediaQuery: () => (Vue.ref(true))
    },
    stubs: STUBS,
    mocks: {
      [SERVICE]: {
        recordManualPayment: async (appointmentId: string, body: RecordManualPaymentRequest) => {
          bodies.push({ appointmentId, body })
          return await record(body)
        }
      },
      [API_ERROR]: { ApiFetchError }
    },
    inspect: (rendered) => { instance = rendered }
  })

  assert.ok(instance, 'instance du modal absente après rendu')
  return {
    html,
    events,
    bodies,
    state: (instance as unknown as { setupState: Record<string, unknown> }).setupState
  }
}

function machineOf(state: Record<string, unknown>): {
  amountEuros: { value: string }
  fieldErrors: { value: Record<string, string> }
  errorMessage: { value: string | null }
  saving: { value: boolean }
} {
  const machine = state.machine as ReturnType<typeof machineOf>
  assert.ok(machine, 'la machine n’est pas exposée par le composant')
  return machine
}

describe('manual-payments — modal monté', () => {
  test('chaque champ a un label et l’aide « données de santé » est rendue', async () => {
    const { html } = await mount()
    assert.match(html, /data-label="Mode de paiement"/)
    assert.match(html, /data-label="Date d’encaissement"/)
    assert.match(html, /data-label="Montant \(€\)"/)
    assert.match(html, /data-label="Référence \(optionnel\)"/)
    assert.match(html, /data-label="Note \(optionnel\)"/)
    assert.match(html, /data-field-help>N’écrivez pas de données de santé dans cette note\./)
    assert.match(html, /Enregistrer un paiement/)
  })

  test('la séance réglée est datée dans le fuseau du calendrier', async () => {
    const { html } = await mount()
    // 2026-11-28T10:00:00Z → 11:00 à Paris.
    assert.match(html, /28 nov\. 2026/)
    assert.match(html, /11:00/)
  })

  test('le montant est pré-rempli depuis le tarif de la séance', async () => {
    const { html, state } = await mount()
    assert.equal(machineOf(state).amountEuros.value, '60,00')
    assert.match(html, /Tarif de la séance :/)
  })

  test('sans tarif connu : champ vide, aucun montant inventé', async () => {
    const { state } = await mount({
      appointment: consultationAppointment({ pricePlanId: null }),
      plans: {}
    })
    assert.equal(machineOf(state).amountEuros.value, '')
  })

  test('submit : un POST pour la séance ouverte, puis « recorded » et fermeture', async () => {
    const { events, bodies, state } = await mount()
    await (state.submit as () => Promise<void>)()

    assert.equal(bodies.length, 1)
    assert.equal(bodies[0]?.appointmentId, 'appt-1')
    assert.equal(bodies[0]?.body.amountCents, 6000)
    assert.equal(bodies[0]?.body.method, 'bank_transfer')
    assert.deepEqual(
      events.map(event => event.name),
      ['recorded', 'update:open'],
      'le succès doit remonter la réponse PUIS fermer le modal'
    )
    const recorded = events[0]?.payload as { appointmentId: string, response: RecordManualPaymentResponse }
    assert.equal(recorded.appointmentId, 'appt-1')
    assert.equal(recorded.response.paymentId, 'pay-1')
    assert.equal(events[1]?.payload, false)
  })

  test('un second clic pendant la requête est ignoré (un seul POST)', async () => {
    let release!: (response: RecordManualPaymentResponse) => void
    const pending = new Promise<RecordManualPaymentResponse>((resolve) => {
      release = resolve
    })
    const { bodies, state } = await mount({ record: async () => await pending })

    const submit = state.submit as () => Promise<void>
    const first = submit()
    const second = submit()
    release({ paymentId: 'pay-1', appointmentId: 'appt-1', amountCents: 6000, receivedAt: '2026-11-28T12:00:00.000Z' })
    await Promise.all([first, second])

    assert.equal(bodies.length, 1, 'le second clic ne doit produire aucun second POST')
    assert.equal(machineOf(state).saving.value, false)
  })

  test('montant vidé : aucun appel réseau, message sous le champ, modal ouvert', async () => {
    const { bodies, events, state } = await mount()
    machineOf(state).amountEuros.value = ''
    await (state.submit as () => Promise<void>)()
    assert.equal(bodies.length, 0)
    assert.match(machineOf(state).fieldErrors.value.amountCents ?? '', /Montant invalide/)
    assert.equal(events.length, 0, 'rien ne remonte au parent sans succès')
  })

  test('refus nommé de l’API : message français, aucun anglais, modal non fermé', async () => {
    const { events, state } = await mount({
      record: async () => {
        throw new ApiFetchError({
          statusCode: 422,
          code: 'VAT_FRANCHISE_NOT_DECLARED',
          message: 'VAT franchise not declared'
        })
      }
    })
    await (state.submit as () => Promise<void>)()
    assert.match(machineOf(state).errorMessage.value ?? '', /franchise en base de TVA/)
    assert.equal(/VAT franchise|not declared/i.test(machineOf(state).errorMessage.value ?? ''), false)
    assert.deepEqual(events, [], 'aucune fermeture ni succès sur un refus')
  })
})
