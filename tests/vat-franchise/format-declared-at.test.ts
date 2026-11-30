/**
 * `phs-1-web` (CAP-7) — la date d'une déclaration fiscale est une date
 * française, pas la date civile du fuseau du navigateur.
 *
 * L'API renvoie un ISO **UTC**. `toLocaleDateString('fr-FR')` sans `timeZone`
 * affichait `28/11/2026` sur un poste en UTC et `29/11/2026` à Paris pour la
 * même déclaration : deux dates pour une seule ligne. Le formateur épingle
 * `Europe/Paris`.
 *
 * Le cas 23:30Z est le seul qui distingue les deux lectures : en UTC il tombe
 * le 28, à Paris le 29. Une assertion « 28 novembre » resterait verte sans le
 * fuseau ; celle-ci tombe.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { formatVatDeclaredAt } from '../../app/features/vat-franchise/domain/format-declared-at'

describe('formatVatDeclaredAt', () => {
  test('23:30 UTC un 28 novembre s’affiche le 29 : date civile française', () => {
    assert.equal(formatVatDeclaredAt('2026-11-28T23:30:00.000Z'), '29 novembre 2026')
  })

  test('la même déclaration ne peut pas s’afficher la veille', () => {
    assert.notEqual(formatVatDeclaredAt('2026-11-28T23:30:00.000Z'), '28 novembre 2026')
  })

  test('01:30 UTC un 28 novembre reste le 28 à Paris', () => {
    assert.equal(formatVatDeclaredAt('2026-11-28T01:30:00.000Z'), '28 novembre 2026')
  })

  test('une valeur non analysable est rendue telle quelle, jamais « Invalid Date »', () => {
    assert.equal(formatVatDeclaredAt('pas-une-date'), 'pas-une-date')
  })
})
