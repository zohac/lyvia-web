/**
 * `phs-5-web` (CAP-2) — le modal de paiement manuel d'un **programme**, MONTÉ et
 * PILOTÉ.
 *
 * `phs-2-web` avait établi la règle (`manual-payment-modal-behaviour.test.ts`) :
 * un modal n'est prouvé que si `submit` est INVOLVÉ sur l'instance rendue et si
 * les émissions vers la page sont assertées. Ici :
 *  - le corps du formulaire est celui de phs-2 (molécule partagée
 *    `ManualPaymentFormFields.vue`) plus le sélecteur de programme ;
 *  - le prix du programme pré-remplit le montant, un programme sans prix laisse
 *    le champ VIDE (aucun montant inventé) ;
 *  - le POST part avec le `programId` choisi et le `clientProfileId` reçu ;
 *  - le succès émet `recorded` avec la réponse 200 PUIS `update:open:false` ;
 *  - la fermeture remet le formulaire à neuf (sinon l'alerte et la note du
 *    paiement précédent repartaient dans un enregistrement inaltérable) ;
 *  - un refus nommé affiche un message français, jamais la chaîne de l'API.
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer l'émission `recorded` → la page ne sait plus qu'un paiement est
 *    enregistré (ni toast, ni relecture) ;
 *  - retirer `machine.reset()` de la fermeture → la note et le montant de
 *    l'essai précédent réapparaissent ;
 *  - remettre `prefillAmountCents` à `null` → plus de pré-remplissage (AC1) ;
 *  - retirer la garde `if (machine.saving.value) return` → second POST ;
 *  - retirer la description → plus rien ne dit pour quelle cliente le paiement
 *    (et donc l'abonnement) est enregistré.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import type {
  RecordManualProgramPaymentRequest,
  RecordManualProgramPaymentResponse
} from '../../app/features/manual-payments/api/manual-payment.contract'
import { ApiFetchError } from '../../app/services/api/api-error'
import { renderSfc } from '../helpers/render-sfc'
import { NUXT_UI_STUBS } from '../helpers/nuxt-ui-stubs'
import { providerProgram } from './fixtures'

const MODAL = 'app/components/organisms/ProviderProgramManualPaymentModal.vue'
const SERVICE = path.resolve(process.cwd(), 'app/features/manual-payments/services/manual-payment.service.ts')
// Le harnais recompile les modules du SFC depuis la source : sans ce mock, la
// machine voit une AUTRE classe `ApiFetchError` que le test et `instanceof`
// échoue — les codes nommés ne seraient alors jamais reconnus.
const API_ERROR = path.resolve(process.cwd(), 'app/services/api/api-error.ts')

const RESPONSE: RecordManualProgramPaymentResponse = {
  paymentId: 'pay-1',
  programSubscriptionId: 'sub-1',
  amountCents: 30000,
  receivedAt: '2026-11-28T12:00:00.000Z'
}

interface Mounted {
  html: string
  events: Array<{ name: string, payload: unknown }>
  bodies: RecordManualProgramPaymentRequest[]
  state: Record<string, unknown>
}

async function mount(options: {
  programs?: ReturnType<typeof providerProgram>[]
  record?: (body: RecordManualProgramPaymentRequest) => Promise<RecordManualProgramPaymentResponse>
} = {}): Promise<Mounted> {
  const events: Mounted['events'] = []
  const bodies: Mounted['bodies'] = []
  const record = options.record ?? (async () => RESPONSE)

  let instance: Vue.ComponentInternalInstance | undefined
  const html = await renderSfc(MODAL, {
    props: {
      'open': true,
      'clientProfileId': 'client-1',
      'clientName': 'Marie Dupont',
      'programs': options.programs ?? [providerProgram()],
      'onRecorded': (payload: unknown) => events.push({ name: 'recorded', payload }),
      'onUpdate:open': (value: unknown) => events.push({ name: 'update:open', payload: value })
    },
    globals: {
      useToast: () => ({ add: () => {} }),
      useMediaQuery: () => (Vue.ref(true))
    },
    stubs: NUXT_UI_STUBS,
    mocks: {
      [SERVICE]: {
        recordManualProgramPayment: async (body: RecordManualProgramPaymentRequest) => {
          bodies.push(body)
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
  reference: { value: string }
  providerNote: { value: string }
  fieldErrors: { value: Record<string, string> }
  errorMessage: { value: string | null }
  saving: { value: boolean }
} {
  const machine = state.machine as ReturnType<typeof machineOf>
  assert.ok(machine, 'la machine n’est pas exposée par le composant')
  return machine
}

describe('manual-payments — modal de paiement d’un programme, monté', () => {
  test('chaque champ a un label, celui du programme en tête, et l’aide « données de santé »', async () => {
    const { html } = await mount()
    assert.match(html, /data-label="Programme"/)
    assert.match(html, /data-label="Mode de paiement"/)
    assert.match(html, /data-label="Date d’encaissement"/)
    assert.match(html, /data-label="Montant \(€\)"/)
    assert.match(html, /data-label="Référence \(optionnel\)"/)
    assert.match(html, /data-label="Note \(optionnel\)"/)
    assert.match(html, /data-field-help>N’écrivez pas de données de santé dans cette note\./)
    assert.match(html, /Enregistrer un paiement/)
  })

  test('la description nomme la cliente : un enregistrement financier dit POUR QUI', async () => {
    const { html } = await mount()
    assert.match(html, /Marie Dupont —/)
    assert.match(html, /l’enregistrement crée l’abonnement de ce programme pour cette cliente\./)
  })

  test('le sélecteur est alimenté par les programmes reçus, prix compris', async () => {
    const { state } = await mount()
    const items = state.programItems as Array<{ label: string, value: string }>
    assert.equal(items.length, 1)
    assert.match(items[0]?.label ?? '', /Programme Ménopause 3 mois/)
    assert.match(items[0]?.label ?? '', /300,00/)
    assert.equal(items[0]?.value, 'program-1')
  })

  test('le montant est pré-rempli depuis le prix du programme', async () => {
    const { html, state } = await mount()
    assert.equal(machineOf(state).amountEuros.value, '300,00')
    assert.match(html, /Tarif du programme :/)
    assert.match(html, /300,00/)
  })

  test('programme sans prix : champ vide et obligatoire, aucun montant inventé', async () => {
    const { html, state } = await mount({ programs: [providerProgram({ priceCents: 0 })] })
    assert.equal(machineOf(state).amountEuros.value, '')
    assert.match(html, /Montant encaissé hors Stripe/)
    assert.equal(/Tarif du programme/.test(html), false)
  })

  test('submit : un POST pour le programme choisi et la cliente, puis « recorded » et fermeture', async () => {
    const { events, bodies, state } = await mount()
    await (state.submit as () => Promise<void>)()

    assert.equal(bodies.length, 1)
    assert.deepEqual(bodies[0], {
      programId: 'program-1',
      clientProfileId: 'client-1',
      method: 'bank_transfer',
      receivedAt: bodies[0]?.receivedAt,
      amountCents: 30000,
      reference: null,
      providerNote: null
    })
    assert.deepEqual(
      events.map(event => event.name),
      ['recorded', 'update:open'],
      'le succès doit remonter la réponse PUIS fermer le modal'
    )
    const recorded = events[0]?.payload as { programId: string, response: RecordManualProgramPaymentResponse }
    assert.equal(recorded.programId, 'program-1')
    assert.equal(recorded.response.paymentId, 'pay-1')
    assert.equal(recorded.response.programSubscriptionId, 'sub-1')
    assert.equal(events[1]?.payload, false)
  })

  test('après un succès, le formulaire est remis à neuf (aucune donnée du paiement précédent)', async () => {
    const { state } = await mount()
    const machine = machineOf(state)
    machine.reference.value = 'VIR-2026-11'
    machine.providerNote.value = 'premier virement'
    machine.amountEuros.value = '250,00'

    await (state.submit as () => Promise<void>)()

    assert.equal(machine.reference.value, '', 'la référence du paiement enregistré ne doit pas resservir')
    assert.equal(machine.providerNote.value, '')
    assert.equal(machine.amountEuros.value, '300,00', 'le prochain formulaire repart du prix du programme')
    assert.equal(machine.errorMessage.value, null)
  })

  test('un second clic pendant la requête est ignoré (un seul POST)', async () => {
    let release!: (response: RecordManualProgramPaymentResponse) => void
    const pending = new Promise<RecordManualProgramPaymentResponse>((resolve) => {
      release = resolve
    })
    const { bodies, state } = await mount({ record: async () => await pending })

    const submit = state.submit as () => Promise<void>
    const first = submit()
    const second = submit()
    release(RESPONSE)
    await Promise.all([first, second])

    assert.equal(bodies.length, 1, 'le second clic ne doit produire aucun second POST')
    assert.equal(machineOf(state).saving.value, false)
  })

  test('sans programme sélectionnable : aucun appel réseau', async () => {
    const { bodies, events, state } = await mount({ programs: [] })
    await (state.submit as () => Promise<void>)()
    assert.equal(bodies.length, 0)
    assert.deepEqual(events, [])
  })

  test('refus nommé de l’API : message français, aucun anglais, modal non fermé', async () => {
    const { events, state } = await mount({
      record: async () => {
        throw new ApiFetchError({
          statusCode: 422,
          code: 'PROGRAM_NOT_ACTIVE',
          message: 'Program is not active.'
        })
      }
    })
    await (state.submit as () => Promise<void>)()
    assert.match(machineOf(state).errorMessage.value ?? '', /Ce programme n’est pas actif/)
    assert.equal(
      /Program is not active|PROGRAM_NOT_ACTIVE/i.test(machineOf(state).errorMessage.value ?? ''),
      false,
      'la chaîne anglaise de l’API ne doit jamais être affichée'
    )
    assert.deepEqual(events, [], 'aucune fermeture ni succès sur un refus')
  })

  test('fermer le modal remet aussi le formulaire à neuf (l’alerte ne survit pas à la fermeture)', async () => {
    const { state } = await mount({
      record: async () => {
        throw new ApiFetchError({
          statusCode: 422,
          code: 'PROGRAM_SUBSCRIPTION_ALREADY_PAID',
          message: 'Program subscription already has a payment.'
        })
      }
    })
    await (state.submit as () => Promise<void>)()
    assert.notEqual(machineOf(state).errorMessage.value, null, 'l’échec doit être visible avant la fermeture')

    const updateOpen = state.updateOpen as (value: boolean) => void
    updateOpen(false)

    assert.equal(machineOf(state).errorMessage.value, null)
    assert.deepEqual(machineOf(state).fieldErrors.value, {})
  })

  test('la fermeture est refusée pendant la requête (Échap compris)', async () => {
    let release!: (response: RecordManualProgramPaymentResponse) => void
    const pending = new Promise<RecordManualProgramPaymentResponse>((resolve) => {
      release = resolve
    })
    const { events, state } = await mount({ record: async () => await pending })

    const submitting = state.submit as () => Promise<void>
    const inFlight = submitting()
    assert.equal(machineOf(state).saving.value, true)

    const updateOpen = state.updateOpen as (value: boolean) => void
    updateOpen(false)
    assert.deepEqual(events.filter(event => event.name === 'update:open'), [], 'aucune fermeture en vol')

    release(RESPONSE)
    await inFlight
  })
})
