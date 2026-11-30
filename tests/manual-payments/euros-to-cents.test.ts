import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  centsToEuros,
  dateToIsoUtc,
  eurosToCents,
  isAfterCivilDate,
  isValidCivilDate,
  todayIsoDate
} from '../../app/features/manual-payments/domain/euros-to-cents'

describe('manual-payments — eurosToCents', () => {
  test('12,50 → 1250', () => {
    assert.equal(eurosToCents('12,50'), 1250)
  })
  test('12.50 → 1250', () => {
    assert.equal(eurosToCents('12.50'), 1250)
  })
  test('12,5 → 1250', () => {
    assert.equal(eurosToCents('12,5'), 1250)
  })
  test('100 → 10000', () => {
    assert.equal(eurosToCents('100'), 10000)
  })
  test('refuse un espace au milieu du montant (« 12 50 » ≠ 1 250 €)', () => {
    assert.equal(eurosToCents('1 2,50'), null)
    assert.equal(eurosToCents('12 50'), null)
  })
  test('tolère les espaces de bord', () => {
    assert.equal(eurosToCents('  12,50  '), 1250)
  })
  test('refuse 3 décimales', () => {
    assert.equal(eurosToCents('12,500'), null)
  })
  test('refuse non numérique', () => {
    assert.equal(eurosToCents('abc'), null)
    assert.equal(eurosToCents('12,5.0'), null)
  })
  test('refuse vide', () => {
    assert.equal(eurosToCents(''), null)
    assert.equal(eurosToCents('   '), null)
  })
  test('refuse négatif', () => {
    assert.equal(eurosToCents('-5'), null)
  })
  test('centsToEuros(1250) = 12,50', () => {
    assert.equal(centsToEuros(1250), '12,50')
  })
})

describe('manual-payments — dates civiles', () => {
  test('todayIsoDate est une date civile', () => {
    assert.match(todayIsoDate(), /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(isValidCivilDate(todayIsoDate()), true)
  })

  test('isValidCivilDate refuse un jour inexistant', () => {
    assert.equal(isValidCivilDate('2026-02-30'), false)
    assert.equal(isValidCivilDate('2026-13-01'), false)
    assert.equal(isValidCivilDate('2026-00-10'), false)
  })

  test('isValidCivilDate refuse un format non ISO', () => {
    assert.equal(isValidCivilDate('28/11/2026'), false)
    assert.equal(isValidCivilDate('2026-11-28T12:00:00.000Z'), false)
    assert.equal(isValidCivilDate(''), false)
  })

  test('isValidCivilDate accepte un 29 février bissextile', () => {
    assert.equal(isValidCivilDate('2028-02-29'), true)
    assert.equal(isValidCivilDate('2027-02-29'), false)
  })

  test('isAfterCivilDate compare deux dates civiles', () => {
    assert.equal(isAfterCivilDate('2026-11-29', '2026-11-28'), true)
    assert.equal(isAfterCivilDate('2026-11-28', '2026-11-28'), false)
    assert.equal(isAfterCivilDate('2026-11-27', '2026-11-28'), false)
  })

  test('dateToIsoUtc place la date civile à midi UTC (aucun décalage de fuseau)', () => {
    assert.equal(dateToIsoUtc('2026-11-28'), '2026-11-28T12:00:00.000Z')
  })
})
