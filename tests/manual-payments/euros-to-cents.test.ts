import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { eurosToCents, centsToEuros, todayIsoDate, dateToIsoUtc } from '../../app/features/manual-payments/domain/euros-to-cents'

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
  test('refuse 3 décimales', () => {
    assert.equal(eurosToCents('12,500'), null)
  })
  test('refuse non numérique', () => {
    assert.equal(eurosToCents('abc'), null)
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
  test('todayIsoDate format', () => {
    assert.match(todayIsoDate(), /^\d{4}-\d{2}-\d{2}$/)
  })
  test('dateToIsoUtc', () => {
    assert.match(dateToIsoUtc('2026-11-28'), /^2026-11-28T12:00:00\.000Z$/)
  })
})
