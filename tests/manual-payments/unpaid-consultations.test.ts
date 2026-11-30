/**
 * `phs-7-web` — le domaine « consultation impayée », exécuté.
 *
 * Une seule définition de « consultation payable manuellement » sert la fiche
 * cliente, Finance et la carte Paiements. Ces tests prouvent le filtre, la
 * conversion `scheduledAt` → `startAt` et le filtre anti-doublon de
 * « À encaisser ».
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer `status === 'scheduled'` → une séance annulée redevient encaissable ;
 *  - retirer `paymentStatus === 'unpaid'` → une séance déjà payée est proposée ;
 *  - retirer l'exclusion par `appointmentId` → la consultation apparaît deux fois ;
 *  - exclure aussi les paiements annulés → une séance redevenue impayée reste
 *    impossible à encaisser en attendant le rechargement.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  awaitingCollection,
  selectUnpaidConsultations,
  toManualPaymentAppointment,
  type ManualPaymentAppointment
} from '../../app/features/manual-payments/domain/unpaid-consultations'
import { formatAppointmentDateTime } from '../../app/features/manual-payments/domain/appointment-date-label'

type Candidate = {
  id: string
  type: 'discovery' | 'consultation' | 'free_followup'
  status: 'scheduled' | 'cancelled' | 'completed'
  paymentStatus: 'not_required' | 'unpaid' | 'paid' | 'covered_by_program'
}

function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: 'appt-1',
    type: 'consultation',
    status: 'scheduled',
    paymentStatus: 'unpaid',
    ...overrides
  }
}

function manualAppointment(overrides: Partial<ManualPaymentAppointment> = {}): ManualPaymentAppointment {
  return {
    id: 'appt-1',
    type: 'consultation',
    startAt: '2026-11-28T10:00:00.000Z',
    durationMinutes: 60,
    pricePlanId: 'plan-60',
    firstname: 'Marie',
    lastname: 'Dupont',
    ...overrides
  }
}

describe('phs-7-web — consultations impayées', () => {
  test('seule une consultation planifiée et impayée est payable', () => {
    const payable = candidate({ id: 'payable' })
    const selected = selectUnpaidConsultations([
      payable,
      candidate({ id: 'paid', paymentStatus: 'paid' }),
      candidate({ id: 'covered', paymentStatus: 'covered_by_program' }),
      candidate({ id: 'not-required', paymentStatus: 'not_required' }),
      candidate({ id: 'cancelled', status: 'cancelled' }),
      candidate({ id: 'completed', status: 'completed' }),
      candidate({ id: 'discovery', type: 'discovery' }),
      candidate({ id: 'free', type: 'free_followup' })
    ])

    assert.deepEqual(selected, [payable])
  })

  test('le filtre ne modifie pas les objets reçus (pas de copie)', () => {
    const appointment = candidate()
    const selected = selectUnpaidConsultations([appointment])
    assert.equal(selected[0], appointment)
  })

  test('la conversion joint la cliente et renomme scheduledAt en startAt', () => {
    const converted = toManualPaymentAppointment(
      {
        id: 'appt-42',
        type: 'consultation',
        scheduledAt: '2026-12-01T09:30:00.000Z',
        durationMinutes: 45,
        pricePlanId: 'plan-45'
      },
      { firstname: 'Jeanne', lastname: 'Martin' }
    )

    assert.deepEqual(converted, {
      id: 'appt-42',
      type: 'consultation',
      startAt: '2026-12-01T09:30:00.000Z',
      durationMinutes: 45,
      pricePlanId: 'plan-45',
      firstname: 'Jeanne',
      lastname: 'Martin'
    })
  })

  test('une consultation portée par un paiement en attente n’est pas répétée', () => {
    const consultations = [
      manualAppointment({ id: 'appt-1' }),
      manualAppointment({ id: 'appt-2' })
    ]

    const shown = awaitingCollection(consultations, [
      { appointmentId: 'appt-1', status: 'pending', cancelledAt: null },
      { appointmentId: null, status: 'pending' }
    ])

    assert.deepEqual(shown.map(consultation => consultation.id), ['appt-2'])
  })

  test('seul un paiement en attente masque : failed et succeeded ne cachent rien', () => {
    const consultations = [manualAppointment({ id: 'appt-1' })]

    assert.deepEqual(
      awaitingCollection(consultations, [{ appointmentId: 'appt-1', status: 'failed', cancelledAt: null }])
        .map(item => item.id),
      ['appt-1'],
      'un paiement échoué n’a rien encaissé : la consultation reste à encaisser'
    )
    assert.deepEqual(
      awaitingCollection(consultations, [{ appointmentId: 'appt-1', status: 'succeeded', cancelledAt: null }])
        .map(item => item.id),
      ['appt-1'],
      'un paiement réussi ne fait pas partie de « à encaisser » par cette règle'
    )
    assert.deepEqual(
      awaitingCollection(consultations, [{ appointmentId: 'appt-1', status: 'pending', cancelledAt: null }]),
      [],
      'seul l’attente masque'
    )
  })

  test('un paiement annulé ne masque plus la consultation', () => {
    const shown = awaitingCollection(
      [manualAppointment({ id: 'appt-1' })],
      [{ appointmentId: 'appt-1', status: 'pending', cancelledAt: '2026-11-29T10:00:00.000Z' }]
    )

    assert.deepEqual(shown.map(consultation => consultation.id), ['appt-1'])
  })

  test('aucun paiement chargé : toutes les consultations restent à encaisser', () => {
    const consultations = [manualAppointment({ id: 'appt-1' }), manualAppointment({ id: 'appt-2' })]
    assert.deepEqual(awaitingCollection(consultations, []).map(item => item.id), ['appt-1', 'appt-2'])
  })

  test('la date d’une consultation est formatée une fois pour la liste et la modale', () => {
    const label = formatAppointmentDateTime('2026-11-28T10:00:00.000Z', 'Europe/Paris')
    assert.match(String(label), /nov\./)
    assert.match(String(label), /11:00/, 'la séance est datée dans le fuseau de la praticienne')

    // Une date illisible ne casse pas le rendu d'une liste.
    assert.equal(formatAppointmentDateTime('pas-une-date', 'Europe/Paris'), null)
    assert.equal(formatAppointmentDateTime(null, 'Europe/Paris'), null)
  })
})
