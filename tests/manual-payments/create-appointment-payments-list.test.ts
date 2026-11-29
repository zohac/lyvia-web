/**
 * `phs-3-web` — la liste des paiements de la séance ouverte, EXÉCUTÉE.
 *
 * Aucun test ne monte `app/pages/provider/calendar.vue` : la lecture et son état
 * vivent donc dans `createAppointmentPaymentsList`, testée ici avec un `list`
 * injecté.
 *
 * Deux défauts réels sont couverts, chacun par une mutation tuée (vérifiée par
 * retrait puis restauration, `## Verification`) :
 *  - **pas de propriété de la réponse** : une réponse tardive pour une autre
 *    séance s'affichait sous la séance ouverte, et « Annuler le paiement »
 *    pointait le paiement d'une autre séance ;
 *  - **un échec n'est pas une absence** : la lecture en échec vidait la liste et
 *    le tiroir affirmait « Aucun paiement enregistré ».
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { ListAppointmentPaymentsResponse } from '../../app/features/manual-payments/api/manual-payment.contract'
import { createAppointmentPaymentsList } from '../../app/features/manual-payments/createAppointmentPaymentsList'
import { appointmentPayment } from './fixtures'

function response(...ids: string[]): ListAppointmentPaymentsResponse {
  return { payments: ids.map(id => appointmentPayment({ id })) }
}

describe('manual-payments — liste des paiements d’une séance', () => {
  test('la lecture affecte la liste et retombe à « pas en chargement »', async () => {
    const calls: string[] = []
    const list = createAppointmentPaymentsList({
      list: async (appointmentId) => {
        calls.push(appointmentId)
        return response('pay-1', 'pay-2')
      }
    })

    const pending = list.load('appt-1')
    assert.equal(list.loading.value, true)
    await pending

    assert.deepEqual(calls, ['appt-1'])
    assert.equal(list.loading.value, false)
    assert.equal(list.errorMessage.value, null)
    assert.deepEqual(list.payments.value.map(payment => payment.id), ['pay-1', 'pay-2'])
  })

  test('une réponse tardive d’une autre séance ne remplace pas la sélection courante', async () => {
    const resolvers = new Map<string, (value: ListAppointmentPaymentsResponse) => void>()
    const list = createAppointmentPaymentsList({
      list: async appointmentId => await new Promise<ListAppointmentPaymentsResponse>((resolve) => {
        resolvers.set(appointmentId, resolve)
      })
    })

    const slowA = list.load('appt-A')
    const fastB = list.load('appt-B')

    // B répond d'abord : c'est la sélection courante.
    resolvers.get('appt-B')?.(response('pay-B'))
    await fastB
    assert.deepEqual(list.payments.value.map(payment => payment.id), ['pay-B'])
    assert.equal(list.loading.value, false)

    // A répond ensuite : sa réponse appartient à une séance refermée.
    resolvers.get('appt-A')?.(response('pay-A'))
    await slowA

    assert.deepEqual(
      list.payments.value.map(payment => payment.id),
      ['pay-B'],
      'la liste doit rester celle de la séance ouverte'
    )
    assert.equal(list.loading.value, false, 'une réponse périmée ne doit pas relancer le chargement')
  })

  test('une réponse périmée ne relâche pas le chargement de la sélection courante', async () => {
    const resolvers = new Map<string, (value: ListAppointmentPaymentsResponse) => void>()
    const list = createAppointmentPaymentsList({
      list: async appointmentId => await new Promise<ListAppointmentPaymentsResponse>((resolve) => {
        resolvers.set(appointmentId, resolve)
      })
    })

    const slowA = list.load('appt-A')
    const slowB = list.load('appt-B')

    resolvers.get('appt-A')?.(response('pay-A'))
    await slowA

    assert.equal(list.loading.value, true, 'B est toujours en vol : le tiroir doit encore dire « Chargement »')
    assert.equal(list.payments.value.length, 0)

    resolvers.get('appt-B')?.(response('pay-B'))
    await slowB
    assert.deepEqual(list.payments.value.map(payment => payment.id), ['pay-B'])
  })

  test('un échec de lecture a son message, la liste est vide, pas de chargement résiduel', async () => {
    const list = createAppointmentPaymentsList({
      list: async () => {
        throw new Error('network down')
      }
    })

    await list.load('appt-1')

    assert.deepEqual(list.payments.value, [])
    assert.equal(list.loading.value, false)
    assert.equal(list.errorMessage.value, 'Impossible de charger les paiements.')
  })

  test('une lecture réussie efface le message d’échec précédent', async () => {
    let fail = true
    const list = createAppointmentPaymentsList({
      list: async () => {
        if (fail) throw new Error('boom')
        return response('pay-1')
      }
    })

    await list.load('appt-1')
    assert.ok(list.errorMessage.value)

    fail = false
    await list.load('appt-1')

    assert.equal(list.errorMessage.value, null)
    assert.deepEqual(list.payments.value.map(payment => payment.id), ['pay-1'])
  })
})
