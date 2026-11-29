/**
 * `phs-3-web` — l'annulation écrite localement, EXÉCUTÉE en entier.
 *
 * Aucun test ne monte `app/pages/provider/calendar.vue` (top-level
 * `await useProviderCalendar()`, que le harnais SSR ne peut pas rendre). Les
 * DEUX écritures que la page fait au succès vivent donc ici :
 *
 *  1. la séance repasse à `unpaid` — vérifié par le MÊME prédicat d'affichage
 *     que les vues semaine/mois (`getAppointmentDisplayStatus` → « À payer »),
 *     pas par le champ brut ;
 *  2. la ligne de paiement reçoit le `cancelledAt` de la réponse — elle reste
 *     lisible « Annulé le … » et ne propose plus son annulation.
 *
 * La seconde vivait en ligne dans la page : la retirer laissait 3148 tests au
 * vert alors que la ligne annulée continuait d'afficher « Annuler le paiement ».
 *
 * Mutations tuées (vérifiées par retrait puis restauration, `## Verification`) :
 *  - retirer l'écriture du statut → « À payer » n'est plus rendu ;
 *  - retirer l'écriture du `cancelledAt` → la ligne reste active ;
 *  - écrire le `cancelledAt` sur la première ligne trouvée sans comparer l'id
 *    → la ligne d'une autre séance est marquée.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { getAppointmentDisplayStatus } from '../../app/features/calendar/presentation/appointment-style'
import { applyManualPaymentCancelled } from '../../app/features/manual-payments/domain/apply-manual-payment-cancelled'
import { appointmentPayment, consultationAppointment } from './fixtures'

const CANCELLED_AT = '2026-11-29T10:00:00.000Z'

describe('manual-payments — annulation remontée à la liste', () => {
  test('la séance repasse à « À payer » et la ligne est marquée annulée', () => {
    const target = consultationAppointment({ id: 'appt-1', paymentStatus: 'paid' })
    const other = consultationAppointment({ id: 'appt-2', paymentStatus: 'paid' })
    const payment = appointmentPayment({ id: 'pay-1' })
    const otherPayment = appointmentPayment({ id: 'pay-2', cancelledAt: null })

    assert.equal(getAppointmentDisplayStatus(target), 'paid')

    const result = applyManualPaymentCancelled({
      appointments: [target, other],
      appointmentId: 'appt-1',
      payments: [payment, otherPayment],
      paymentId: 'pay-1',
      cancelledAt: CANCELLED_AT
    })

    assert.deepEqual(result, { appointmentUpdated: true, paymentUpdated: true })
    assert.equal(target.paymentStatus, 'unpaid')
    assert.equal(getAppointmentDisplayStatus(target), 'planned', 'la ligne de la semaine ne doit plus lire « Payé »')
    assert.equal(other.paymentStatus, 'paid', 'les autres séances ne bougent pas')
    assert.equal(payment.cancelledAt, CANCELLED_AT)
    assert.equal(otherPayment.cancelledAt, null, 'les autres paiements ne bougent pas')
  })

  test('un paiement absent de la liste ne touche aucune autre ligne', () => {
    const appointments = [consultationAppointment({ id: 'appt-1', paymentStatus: 'paid' })]
    const only = appointmentPayment({ id: 'pay-1' })

    const result = applyManualPaymentCancelled({
      appointments,
      appointmentId: 'appt-1',
      payments: [only],
      paymentId: 'pay-inconnu',
      cancelledAt: CANCELLED_AT
    })

    assert.deepEqual(result, { appointmentUpdated: true, paymentUpdated: false })
    assert.equal(only.cancelledAt, null)
  })

  test('une séance absente de la fenêtre n’empêche pas de marquer le paiement', () => {
    const appointments = [consultationAppointment({ id: 'appt-1' })]
    const payment = appointmentPayment({ id: 'pay-1' })

    const result = applyManualPaymentCancelled({
      appointments,
      appointmentId: 'appt-hors-fenetre',
      payments: [payment],
      paymentId: 'pay-1',
      cancelledAt: CANCELLED_AT
    })

    assert.deepEqual(result, { appointmentUpdated: false, paymentUpdated: true })
    assert.equal(payment.cancelledAt, CANCELLED_AT)
    assert.equal(appointments[0]?.paymentStatus, 'unpaid')
  })
})
