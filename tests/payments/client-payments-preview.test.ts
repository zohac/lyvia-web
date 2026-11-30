/**
 * `phs-6-web` — l'aperçu de paiements du tableau de bord cliente, prouvé sur le
 * module pur.
 *
 * Le tableau de bord appliquait sa propre règle (`status === 'succeeded'`) : un
 * paiement annulé comptait comme encaissé, sa pastille était verte et sa date
 * venait de `createdAt`. Ces tests tuent la seconde machine (AGENTS §11.6).
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

import type { ClientPaymentListItem } from '../../app/features/payments/api/client-payments.contract'
import {
  resolveClientPaymentsSummaryLabel,
  toClientPaymentPreviewLine,
  toClientPaymentPreviewLines
} from '../../app/features/payments/domain/client-payments-preview'

function normalizeSpaces(value: string): string {
  return value.replace(/[\s\u00a0\u202f]/g, ' ')
}

function payment(overrides: Partial<ClientPaymentListItem> = {}): ClientPaymentListItem {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    status: 'succeeded',
    amountCents: 8000,
    currency: 'EUR',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-02T09:00:00.000Z',
    cancelledAt: null,
    ...overrides
  }
}

describe('toClientPaymentPreviewLine — pastille, date et montant', () => {
  test('une ligne payée est verte et datée de son encaissement', () => {
    const line = toClientPaymentPreviewLine(payment())

    assert.equal(line.tone, 'success')
    assert.equal(line.cancelled, false)
    assert.equal(line.date, '2 novembre 2026')
    assert.equal(normalizeSpaces(line.amount), '80,00 €')
  })

  test('un paiement annulé n\'est jamais vert et porte « Annulé »', () => {
    const line = toClientPaymentPreviewLine(payment({ cancelledAt: '2026-11-05T08:00:00.000Z' }))

    assert.equal(line.tone, 'danger')
    assert.equal(line.cancelled, true)
  })

  test('sans receivedAt, la date retombe sur createdAt', () => {
    const line = toClientPaymentPreviewLine(payment({ receivedAt: null }))

    assert.equal(line.date, '1 novembre 2026')
  })

  test('une ligne Stripe sans date d\'encaissement utilise createdAt', () => {
    const line = toClientPaymentPreviewLine(payment({
      source: 'stripe',
      method: null,
      receivedAt: null,
      createdAt: '2026-11-03T10:00:00.000Z'
    }))

    assert.equal(line.date, '3 novembre 2026')
  })

  test('les lignes suivent l\'ordre des paiements', () => {
    const lines = toClientPaymentPreviewLines([
      payment({ id: 'a' }),
      payment({ id: 'b' })
    ])

    assert.deepEqual(lines.map(line => line.id), ['a', 'b'])
  })
})

describe('resolveClientPaymentsSummaryLabel — les encaissements réels seulement', () => {
  test('les états de chargement, d\'erreur et d\'absence priment', () => {
    assert.equal(resolveClientPaymentsSummaryLabel({ pending: true, errorMessage: null, payments: [] }), 'Chargement...')
    assert.equal(resolveClientPaymentsSummaryLabel({ pending: false, errorMessage: 'nope', payments: [] }), 'Erreur')
    assert.equal(resolveClientPaymentsSummaryLabel({ pending: false, errorMessage: null, payments: [] }), 'Aucun paiement')
  })

  test('une liste composée uniquement d\'annulés ne compte aucun paiement effectué', () => {
    const label = resolveClientPaymentsSummaryLabel({
      pending: false,
      errorMessage: null,
      payments: [payment({ cancelledAt: '2026-11-05T08:00:00.000Z' })]
    })

    assert.equal(label, 'Aucun paiement effectué')
  })

  test('un paiement annulé n\'entre ni dans le compte ni dans la somme', () => {
    const label = resolveClientPaymentsSummaryLabel({
      pending: false,
      errorMessage: null,
      payments: [
        payment({ id: 'cancelled', amountCents: 8000, cancelledAt: '2026-11-05T08:00:00.000Z' }),
        payment({ id: 'paid', amountCents: 5000 })
      ]
    })

    assert.equal(normalizeSpaces(label), '1 paiement · 50,00 €')
  })

  test('deux encaissements sont comptés au pluriel', () => {
    const label = resolveClientPaymentsSummaryLabel({
      pending: false,
      errorMessage: null,
      payments: [payment({ id: 'a', amountCents: 5000 }), payment({ id: 'b', amountCents: 3000 })]
    })

    assert.equal(normalizeSpaces(label), '2 paiements · 80,00 €')
  })
})
