/**
 * `phs-2-web` — la remontée du succès à la liste du calendrier, EXÉCUTÉE.
 *
 * Aucun test ne monte `app/pages/provider/calendar.vue` (son `<script setup>`
 * fait un top-level `await useProviderCalendar()`, que le harnais SSR ne peut
 * pas rendre) : la mutation locale est donc extraite dans
 * `applyManualPaymentPaid` et prouvée ici, avec le MÊME prédicat d'affichage
 * que les vues semaine/mois et le tiroir (`getAppointmentDisplayStatus`).
 *
 * Mutation tuée par ce fichier (vérifiée par retrait, puis restauration) :
 * retirer `appointment.paymentStatus = 'paid'` laisse la séance « Planifié ».
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { getAppointmentDisplayStatus } from '../../app/features/calendar/presentation/appointment-style'
import { applyManualPaymentPaid } from '../../app/features/manual-payments/domain/apply-manual-payment'
import { consultationAppointment } from './fixtures'

describe('manual-payments — remontée du succès à la liste', () => {
  test('la séance visée passe à « Payé » dans la liste affichée', () => {
    const target = consultationAppointment({ id: 'appt-1' })
    const other = consultationAppointment({ id: 'appt-2' })
    const appointments = [target, other]

    assert.equal(getAppointmentDisplayStatus(target), 'planned')

    const applied = applyManualPaymentPaid(appointments, 'appt-1')

    assert.equal(applied, true)
    assert.equal(appointments[0]?.paymentStatus, 'paid')
    assert.equal(getAppointmentDisplayStatus(appointments[0]!), 'paid', 'la ligne de la semaine doit lire « Payé »')
    assert.equal(appointments[1]?.paymentStatus, 'unpaid', 'les autres séances ne bougent pas')
  })

  test('une séance absente de la fenêtre ne casse rien et le dit', () => {
    const appointments = [consultationAppointment({ id: 'appt-1' })]
    assert.equal(applyManualPaymentPaid(appointments, 'appt-hors-fenetre'), false)
    assert.equal(appointments[0]?.paymentStatus, 'unpaid')
  })
})
