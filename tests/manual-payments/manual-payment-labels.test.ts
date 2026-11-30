/**
 * `phs-3-web` — le libellé d'un paiement, une seule implémentation.
 *
 * Le tiroir et le modal d'annulation portaient chacun leur copie, avec deux
 * replis qui se contredisaient : un mode nul s'affichait « Espèces » dans la
 * confirmation et « Hors Stripe » dans le tiroir. Le helper vit désormais dans
 * le contrat, à côté de `MANUAL_PAYMENT_METHOD_LABELS`.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  MANUAL_PAYMENT_METHOD_LABELS,
  paymentMethodLabel
} from '../../app/features/manual-payments/api/manual-payment.contract'

describe('manual-payments — libellés de paiement', () => {
  test('un paiement Stripe se lit « Stripe », quel que soit son mode', () => {
    assert.equal(paymentMethodLabel({ source: 'stripe', method: null }), 'Stripe')
  })

  test('chaque mode manuel a son libellé du contrat', () => {
    for (const [method, label] of Object.entries(MANUAL_PAYMENT_METHOD_LABELS)) {
      assert.equal(
        paymentMethodLabel({ source: 'manual', method: method as keyof typeof MANUAL_PAYMENT_METHOD_LABELS }),
        label
      )
    }
  })

  test('un mode manuel nul n’est jamais nommé « Espèces »', () => {
    assert.equal(paymentMethodLabel({ source: 'manual', method: null }), 'Hors Stripe')
  })
})
