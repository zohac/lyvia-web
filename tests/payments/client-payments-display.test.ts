/**
 * `phs-6-web` — la mise en forme cliente d'un paiement, prouvée sur le module
 * pur (aucun rendu).
 *
 * Ce que ces tests tuent :
 * - faire dépendre le reçu de la présence d'une URL plutôt que de `source` :
 *   une ligne manuelle porterait alors un lien de reçu ;
 * - oublier `cancelledAt` dans le statut : une ligne annulée repasserait
 *   « Payé » alors que son `status` reste `succeeded` ;
 * - compter une ligne annulée (ou non aboutie) dans « Total réglé » ou dans
 *   « Dernier paiement ».
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

import type { ClientPaymentListItem } from '../../app/features/payments/api/client-payments.contract'
import {
  isClientPaymentCashIn,
  resolveClientPaymentMethodLabel,
  resolveClientPaymentReceipt,
  resolveClientPaymentStatus,
  summarizeClientPayments,
  toClientPaymentLine
} from '../../app/features/payments/domain/client-payment-display'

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

describe('resolveClientPaymentReceipt — le reçu suit la source', () => {
  test('une ligne manuelle n\'a jamais de lien, même si l\'API renvoyait une URL', () => {
    assert.deepEqual(
      resolveClientPaymentReceipt(payment({ source: 'manual', receiptUrl: 'https://pay.stripe.com/receipts/x' })),
      { kind: 'none' }
    )
  })

  test('une ligne Stripe avec reçu porte son lien', () => {
    assert.deepEqual(
      resolveClientPaymentReceipt(payment({ source: 'stripe', method: null, receiptUrl: 'https://pay.stripe.com/receipts/x' })),
      { kind: 'link', url: 'https://pay.stripe.com/receipts/x' }
    )
  })

  test('une ligne Stripe sans reçu dit « non disponible » sans jamais inventer de lien', () => {
    assert.deepEqual(
      resolveClientPaymentReceipt(payment({ source: 'stripe', method: null, receiptUrl: null })),
      { kind: 'unavailable' }
    )
  })
})

describe('resolveClientPaymentStatus — l\'annulation prime sur le statut', () => {
  test('un paiement annulé lit « Annulé » malgré status = succeeded', () => {
    assert.deepEqual(
      resolveClientPaymentStatus(payment({ status: 'succeeded', cancelledAt: '2026-11-05T08:00:00.000Z' })),
      { label: 'Annulé', tone: 'danger' }
    )
  })

  test('les libellés des statuts non annulés viennent de getPaymentStatusDisplay', () => {
    assert.deepEqual(resolveClientPaymentStatus(payment({ status: 'pending' })), { label: 'En attente', tone: 'neutral' })
    assert.deepEqual(resolveClientPaymentStatus(payment({ status: 'succeeded' })), { label: 'Payé', tone: 'success' })
    assert.deepEqual(resolveClientPaymentStatus(payment({ status: 'failed' })), { label: 'Échoué', tone: 'danger' })
  })
})

describe('resolveClientPaymentMethodLabel — Stripe n\'affiche aucun mode', () => {
  test('un paiement manuel affiche son mode lisible', () => {
    assert.equal(resolveClientPaymentMethodLabel(payment({ method: 'bank_transfer' })), 'Virement')
    assert.equal(resolveClientPaymentMethodLabel(payment({ method: 'cheque' })), 'Chèque')
    assert.equal(resolveClientPaymentMethodLabel(payment({ method: 'cash' })), 'Espèces')
  })

  test('un paiement Stripe n\'affiche rien', () => {
    assert.equal(resolveClientPaymentMethodLabel(payment({ source: 'stripe', method: null })), null)
  })
})

describe('toClientPaymentLine — la ligne telle qu\'elle sera rendue', () => {
  test('une ligne manuelle porte sa date d\'encaissement et aucun reçu', () => {
    const line = toClientPaymentLine(payment())
    assert.equal(line.methodLabel, 'Virement')
    assert.equal(normalizeSpaces(line.amount), '80,00 €')
    assert.equal(line.paymentDate, '2 novembre 2026')
    assert.deepEqual(line.receipt, { kind: 'none' })
    assert.equal(line.cancelledDate, null)
  })

  test('une ligne Stripe utilise createdAt faute de date d\'encaissement', () => {
    const line = toClientPaymentLine(payment({ source: 'stripe', method: null, receivedAt: null }))
    assert.equal(line.methodLabel, null)
    assert.equal(line.paymentDate, '1 novembre 2026')
  })

  test('une ligne annulée porte sa date d\'annulation', () => {
    const line = toClientPaymentLine(payment({ cancelledAt: '2026-11-05T08:00:00.000Z' }))
    assert.equal(line.isCancelled, true)
    assert.equal(line.status.label, 'Annulé')
    assert.equal(line.cancelledDate, '5 novembre 2026')
  })
})

describe('summarizeClientPayments — les encaissements réels seulement', () => {
  test('une ligne annulée n\'entre ni dans le total ni dans le dernier paiement', () => {
    const summary = summarizeClientPayments([
      payment({ id: 'cancelled', amountCents: 8000, cancelledAt: '2026-11-05T08:00:00.000Z', receivedAt: '2026-11-05T08:00:00.000Z' }),
      payment({ id: 'paid', amountCents: 5000, receivedAt: '2026-11-02T09:00:00.000Z' })
    ])

    assert.equal(normalizeSpaces(summary.totalLabel), '50,00 €')
    assert.equal(summary.lastPaymentDate, '2 novembre 2026')
  })

  test('un paiement non abouti n\'est pas un encaissement', () => {
    assert.equal(isClientPaymentCashIn(payment({ status: 'pending' })), false)
    assert.equal(isClientPaymentCashIn(payment({ status: 'failed' })), false)
    assert.equal(isClientPaymentCashIn(payment({ status: 'succeeded' })), true)
  })

  test('sans aucun encaissement : total à zéro et aucun dernier paiement', () => {
    const summary = summarizeClientPayments([
      payment({ cancelledAt: '2026-11-05T08:00:00.000Z' })
    ])

    assert.equal(normalizeSpaces(summary.totalLabel), '0,00 €')
    assert.equal(summary.lastPaymentDate, null)
  })

  test('le dernier paiement est le plus récent des encaissements réels', () => {
    const summary = summarizeClientPayments([
      payment({ id: 'old', receivedAt: '2026-10-01T09:00:00.000Z' }),
      payment({ id: 'new', receivedAt: '2026-11-20T09:00:00.000Z' })
    ])

    assert.equal(summary.lastPaymentDate, '20 novembre 2026')
  })
})
