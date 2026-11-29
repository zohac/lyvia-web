/**
 * `phs-4-web` — la requête de `GET /provider/payments`, exécutée.
 *
 * Deux garanties que seul un test peut tenir :
 *  - « Toutes » n'envoie **aucun** paramètre `source` (jamais `source=all`,
 *    absent de l'énumération de l'API) ;
 *  - un filtre est transmis tel quel, et un curseur vide n'est pas envoyé.
 *
 * Mutation tuée : remplacer `if (input.source) query.source = input.source` par
 * `query.source = input.source ?? 'all'` → les deux premiers cas rougissent.
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'

import {
  PROVIDER_PAYMENTS_DEFAULT_LIMIT,
  PROVIDER_PAYMENTS_METHOD,
  PROVIDER_PAYMENTS_PATH,
  buildListProviderPaymentsQuery
} from '../../app/features/payments/domain/provider-payments-query'

describe('provider-payments-query — ce que le filtre envoie', () => {
  test('la route et le verbe sont ceux que le contrôle de contrat résout', () => {
    assert.equal(PROVIDER_PAYMENTS_PATH, '/provider/payments')
    assert.equal(PROVIDER_PAYMENTS_METHOD, 'GET')
  })

  test('« Toutes » (null) n\'envoie pas de paramètre `source`', () => {
    const query = buildListProviderPaymentsQuery({ source: null })
    assert.deepEqual(query, { limit: PROVIDER_PAYMENTS_DEFAULT_LIMIT })
    assert.ok(!('source' in query), 'la clé `source` ne doit pas exister quand le filtre vaut « Toutes »')
  })

  test('un filtre est transmis tel quel', () => {
    assert.equal(buildListProviderPaymentsQuery({ source: 'stripe' }).source, 'stripe')
    assert.equal(buildListProviderPaymentsQuery({ source: 'manual' }).source, 'manual')
  })

  test('un curseur vide ou nul n\'est pas envoyé', () => {
    assert.ok(!('cursor' in buildListProviderPaymentsQuery({ cursor: null })))
    assert.ok(!('cursor' in buildListProviderPaymentsQuery({ cursor: '' })))
    assert.equal(buildListProviderPaymentsQuery({ cursor: 'c1' }).cursor, 'c1')
  })
})
