/**
 * `phs-3-web` — le modal de confirmation d'annulation MONTÉ et PILOTÉ.
 *
 * `phs-2-web` avait établi la règle (`manual-payment-modal-behaviour.test.ts`) :
 * un modal n'est prouvé que si `submit` est INVOLVÉ sur l'instance rendue et si
 * les émissions vers la page sont assertées. Ici :
 *  - le succès émet `cancelled` (avec le `paymentId`/`cancelledAt` de la réponse)
 *    PUIS `update:open:false` ;
 *  - un motif vide ou blanc n'appelle pas l'API et pose l'erreur sous le champ ;
 *  - un second envoi pendant la requête est ignoré (un seul POST) ;
 *  - un refus nommé affiche un message français, ne ferme pas le modal ;
 *  - la borne du motif et l'aide viennent de `CANCEL_PAYMENT_REASON_MAX_LENGTH` ;
 *  - le libellé du paiement vient du helper partagé (un mode nul n'est pas
 *    « Espèces ») et la date suit le fuseau du calendrier ;
 *  - `updateOpen` refuse la fermeture pendant la requête (Échap inclus).
 *
 * Mutations vérifiées par retrait puis restauration (`## Verification` de la
 * story) : retirer les émissions `cancelled`/`update:open` (M1) et retirer le
 * garde de `updateOpen` (M8) font tomber ce fichier. Le garde `saving` de la
 * MACHINE est couvert par `create-cancel-manual-payment` : retiré (M3), ce
 * fichier reste vert parce que le modal garde le sien — les deux gardes sont
 * donc prouvées, chacune par son test. Le fuseau est asserté (Cayenne).
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import type { ComponentInternalInstance } from 'vue'

import type {
  CancelManualPaymentResponse
} from '../../app/features/manual-payments/api/manual-payment.contract'
import { ApiFetchError } from '../../app/services/api/api-error'
import { renderSfc } from '../helpers/render-sfc'
import { NUXT_UI_STUBS } from '../helpers/nuxt-ui-stubs'
import { appointmentPayment, clientPayment } from './fixtures'

const MODAL = 'app/components/organisms/ProviderCalendarCancelManualPaymentModal.vue'
const SERVICE = path.resolve(process.cwd(), 'app/features/manual-payments/services/manual-payment.service.ts')
// Le harnais recompile les modules du SFC depuis la source : sans ce mock, la
// machine voit une AUTRE classe `ApiFetchError` que le test et `instanceof`
// échoue — les codes nommés ne seraient alors jamais reconnus.
const API_ERROR = path.resolve(process.cwd(), 'app/services/api/api-error.ts')

interface Mounted {
  html: string
  events: Array<{ name: string, payload: unknown }>
  calls: Array<{ paymentId: string, reason: string }>
  state: Record<string, unknown>
}

async function mount(options: {
  payment?: ReturnType<typeof appointmentPayment> | ReturnType<typeof clientPayment> | null
  timeZone?: string
  cancel?: (paymentId: string, body: { reason: string }) => Promise<CancelManualPaymentResponse>
} = {}): Promise<Mounted> {
  const events: Mounted['events'] = []
  const calls: Mounted['calls'] = []
  const cancel = options.cancel ?? (async (paymentId: string) => ({
    paymentId,
    cancelledAt: '2026-11-29T10:00:00.000Z'
  }))

  let instance: ComponentInternalInstance | undefined
  const html = await renderSfc(MODAL, {
    props: {
      'open': true,
      'payment': options.payment === undefined
        ? appointmentPayment({ id: 'pay-1' })
        : options.payment,
      'timeZone': options.timeZone ?? 'Europe/Paris',
      'onCancelled': (payload: unknown) => events.push({ name: 'cancelled', payload }),
      'onUpdate:open': (value: unknown) => events.push({ name: 'update:open', payload: value })
    },
    globals: {
      useToast: () => ({ add: () => {} })
    },
    stubs: NUXT_UI_STUBS,
    mocks: {
      [SERVICE]: {
        cancelManualPayment: async (paymentId: string, body: { reason: string }) => {
          calls.push({ paymentId, reason: body.reason })
          return await cancel(paymentId, body)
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
    calls,
    state: (instance as unknown as { setupState: Record<string, unknown> }).setupState
  }
}

function machineOf(state: Record<string, unknown>): {
  reason: { value: string }
  fieldErrors: { value: Record<string, string> }
  errorMessage: { value: string | null }
  saving: { value: boolean }
} {
  const machine = state.machine as ReturnType<typeof machineOf>
  assert.ok(machine, 'la machine n’est pas exposée par le composant')
  return machine
}

describe('manual-payments — modal d’annulation monté', () => {
  test('structure accessible : motif requis, aide bornée, textarea bornée', async () => {
    const { html, state } = await mount()
    assert.match(html, /data-label="Motif d’annulation"/)
    assert.match(html, /data-required="true"/)
    assert.match(html, /data-field-help>Motif obligatoire \(maximum 500 caractères\)\./)
    assert.match(html, /maxlength="500"/)
    assert.match(html, /Action irréversible\./)
    assert.equal(machineOf(state).reason.value, '')
  })

  test('un motif vide n’appelle pas l’API et pose l’erreur sous le champ', async () => {
    const { calls, events, state } = await mount()
    machineOf(state).reason.value = '   '

    await (state.submit as () => Promise<void>)()

    assert.equal(calls.length, 0, 'aucun POST sans motif')
    assert.match(machineOf(state).fieldErrors.value.reason ?? '', /obligatoire/)
    assert.deepEqual(events, [], 'rien ne remonte au parent sans succès')
  })

  test('succès : un POST avec le motif, puis « cancelled » et fermeture', async () => {
    const { calls, events, state } = await mount()
    machineOf(state).reason.value = '  erreur de saisie  '

    await (state.submit as () => Promise<void>)()

    assert.deepEqual(calls, [{ paymentId: 'pay-1', reason: 'erreur de saisie' }])
    assert.deepEqual(events.map(event => event.name), ['cancelled', 'update:open'])
    assert.deepEqual(events[0]?.payload, {
      paymentId: 'pay-1',
      cancelledAt: '2026-11-29T10:00:00.000Z'
    })
    assert.equal(events[1]?.payload, false, 'le modal doit se fermer après le succès')
  })

  test('un second clic pendant la requête produit un seul POST', async () => {
    let release!: (response: CancelManualPaymentResponse) => void
    const pending = new Promise<CancelManualPaymentResponse>((resolve) => {
      release = resolve
    })
    const { calls, state } = await mount({ cancel: async () => await pending })
    machineOf(state).reason.value = 'motif'

    const submit = state.submit as () => Promise<void>
    const first = submit()
    const second = submit()
    release({ paymentId: 'pay-1', cancelledAt: '2026-11-29T10:00:00.000Z' })
    await Promise.all([first, second])

    assert.equal(calls.length, 1)
    assert.equal(machineOf(state).saving.value, false)
  })

  test('refus nommé : message français, aucun anglais, modal non fermé', async () => {
    const { events, state } = await mount({
      cancel: async () => {
        throw new ApiFetchError({
          statusCode: 422,
          code: 'PAYMENT_NOT_CANCELLABLE',
          message: 'Only manual payments can be cancelled.'
        })
      }
    })
    machineOf(state).reason.value = 'motif'

    await (state.submit as () => Promise<void>)()

    assert.match(machineOf(state).errorMessage.value ?? '', /Seul un paiement manuel peut être annulé/)
    assert.equal(/Only manual|not found|already cancelled/i.test(machineOf(state).errorMessage.value ?? ''), false)
    assert.deepEqual(events, [], 'aucune fermeture ni succès sur un refus')
  })

  test('la fermeture est refusée pendant la requête (Échap compris)', async () => {
    const { events, state } = await mount()
    machineOf(state).saving.value = true

    ;(state.updateOpen as (value: boolean) => void)(false)

    assert.deepEqual(events, [], 'aucune fermeture tant que la requête court')
  })

  test('un mode nul se lit « Hors Stripe », jamais « Espèces »', async () => {
    const { html } = await mount({
      payment: appointmentPayment({ source: 'manual', method: null })
    })
    assert.match(html, /Hors Stripe/)
    assert.equal(/Espèces/.test(html), false)
  })

  test('la date du paiement suit le fuseau du calendrier', async () => {
    // 2026-11-29T02:00Z → 29 novembre à Paris, 28 novembre à Cayenne (UTC-3).
    const { html } = await mount({
      payment: appointmentPayment({ receivedAt: '2026-11-29T02:00:00.000Z' }),
      timeZone: 'America/Cayenne'
    })
    assert.match(html, /28 novembre 2026/)
  })

  test('un paiement de programme annonce l’abonnement annulé ET les séances couvertes (décision PO)', async () => {
    // Un paiement de programme n'a pas de séance : `appointmentId === null`.
    const { html } = await mount({ payment: clientPayment({ appointmentId: null }) })

    assert.match(
      html,
      /abonnement est annulé ; les séances déjà réservées restent couvertes\./,
      'la décision PO doit être dite explicitement'
    )
    assert.equal(
      /repasse à « impayée »/.test(html),
      false,
      'une annulation de programme ne retire aucune séance : ne pas promettre l’inverse'
    )
    assert.equal(/et dues/.test(html), false, '« dues » déclarerait impayées des séances que l’API laisse couvertes')
  })

  test('un paiement de séance garde le message de séance, jamais celui du programme', async () => {
    const { html } = await mount({
      payment: clientPayment({ appointmentId: 'appt-1' })
    })

    assert.match(html, /la séance repasse à « impayée »/)
    assert.equal(/abonnement est annulé/.test(html), false, 'aucune promesse d’abonnement sur une séance')
  })
})
