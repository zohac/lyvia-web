/**
 * `phs-5-web` (CAP-2) — la machine du paiement manuel d'un **programme**.
 *
 * `createManualProgramPayment` est le noyau de `phs-2-web`
 * (`createManualPaymentForm`) avec sa propre table de codes d'erreur nommés.
 * Sans ce fichier, cette table et son chemin `submit` ne sont exécutés par
 * rien : `scripts/contract-check-openapi-manual-payments.mjs` fusionne les deux
 * tables pour vérifier que les codes existent encore côté API, donc supprimer un
 * `case` du programme ne faisait tomber aucun gate — et l'écran retombait sur
 * « Impossible d'enregistrer le paiement » sur un refus définitif.
 *
 * Mutations tuées (vérifiées par retrait, puis restauration) :
 *  - retirer un `case` de `namedMessageProgram` → le message générique apparaît,
 *    l'assertion du code concerné tombe ;
 *  - retirer la garde `saving` de la machine → le second envoi part en double ;
 *  - retirer la validation du montant → un champ vide part à l'API.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { createManualProgramPayment } from '../../app/features/manual-payments/createManualPayment'
import type { RecordManualProgramPaymentResponse } from '../../app/features/manual-payments/api/manual-payment.contract'
import { ApiFetchError } from '../../app/services/api/api-error'

const TODAY = '2026-11-28'

const RESPONSE: RecordManualProgramPaymentResponse = {
  paymentId: 'pay-1',
  programSubscriptionId: 'sub-1',
  amountCents: 30000,
  receivedAt: '2026-11-28T12:00:00.000Z'
}

function namedError(statusCode: number, code: string, details?: Record<string, unknown>): ApiFetchError {
  return new ApiFetchError({ statusCode, code, message: 'API message in English', details })
}

function machine(overrides: Partial<Parameters<typeof createManualProgramPayment>[0]> = {}) {
  return createManualProgramPayment({
    record: async () => RESPONSE,
    notify: () => {},
    prefillAmountCents: null,
    today: () => TODAY,
    ...overrides
  })
}

describe('manual-payments — createManualProgramPayment', () => {
  test('état initial : montant pré-rempli depuis le prix du programme', () => {
    const m = machine({ prefillAmountCents: 30000 })
    assert.equal(m.amountEuros.value, '300,00')
    assert.equal(m.method.value, 'bank_transfer')
    assert.equal(m.receivedAt.value, TODAY)
    assert.equal(m.saving.value, false)
  })

  test('sans prix connu : champ vide, aucun montant inventé', () => {
    const m = machine()
    assert.equal(m.amountEuros.value, '')
  })

  test('succès : un seul appel, la réponse 200 est renvoyée telle quelle', async () => {
    let calls = 0
    const m = machine({
      prefillAmountCents: 30000,
      record: async (fields) => {
        calls += 1
        assert.equal(fields.amountCents, 30000)
        assert.equal(fields.method, 'bank_transfer')
        assert.equal(fields.receivedAt, '2026-11-28T12:00:00.000Z')
        assert.equal(fields.reference, null, 'une référence vide part en `null`, jamais en `\'\'`')
        assert.equal(fields.providerNote, null)
        return RESPONSE
      }
    })
    const result = await m.submit()
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.response.programSubscriptionId, 'sub-1')
    assert.equal(calls, 1)
    assert.equal(m.saving.value, false)
    assert.equal(m.errorMessage.value, null)
  })

  test('second envoi pendant la requête : ignoré, un seul appel réseau', async () => {
    let calls = 0
    let release!: (value: RecordManualProgramPaymentResponse) => void
    const pending = new Promise<RecordManualProgramPaymentResponse>((resolve) => {
      release = resolve
    })
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => {
        calls += 1
        return await pending
      }
    })
    const first = m.submit()
    const second = m.submit()
    release(RESPONSE)
    const [firstResult, secondResult] = await Promise.all([first, second])
    assert.equal(calls, 1, 'le second clic ne doit produire aucun second POST')
    assert.equal(firstResult.ok, true)
    assert.equal(secondResult.ok, false)
    assert.equal(m.saving.value, false)
  })

  test('montant vide : aucun appel, message sous le champ', async () => {
    let calls = 0
    const m = machine({
      record: async () => {
        calls += 1
        return RESPONSE
      }
    })
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.amountCents ?? '', /Montant invalide/)
  })

  test('date d’encaissement dans le futur : refusée sans appel réseau', async () => {
    let calls = 0
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => {
        calls += 1
        return RESPONSE
      }
    })
    m.receivedAt.value = '2026-11-29'
    const result = await m.submit()
    assert.equal(result.ok, false)
    assert.equal(calls, 0)
    assert.match(m.fieldErrors.value.receivedAt ?? '', /ne peut pas être dans le futur/)
  })

  test('setPrefill n’écrase pas un montant déjà modifié', () => {
    const m = machine({ prefillAmountCents: 30000 })
    m.amountEuros.value = '150,00'
    m.setPrefill(45000)
    assert.equal(m.amountEuros.value, '150,00', 'une saisie modifiée reste la sienne')
  })

  test('setPrefill suit le prix quand la saisie n’a pas été touchée', () => {
    const m = machine({ prefillAmountCents: 30000 })
    m.setPrefill(45000)
    assert.equal(m.amountEuros.value, '450,00')
  })

  test('VAT_FRANCHISE_NOT_DECLARED → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'VAT_FRANCHISE_NOT_DECLARED') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /franchise en base de TVA/)
    assert.equal(/VAT_FRANCHISE|not declared|API message/i.test(m.errorMessage.value ?? ''), false)
  })

  test('INVALID_PAYMENT_AMOUNT → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'INVALID_PAYMENT_AMOUNT') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /supérieur à zéro/)
  })

  test('PROGRAM_NOT_FOUND → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(404, 'PROGRAM_NOT_FOUND') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Programme introuvable/)
  })

  test('PROGRAM_NOT_ACTIVE → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'PROGRAM_NOT_ACTIVE') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Ce programme n’est pas actif/)
    assert.equal(/PROGRAM_NOT_ACTIVE|not active/i.test(m.errorMessage.value ?? ''), false)
  })

  test('CLIENT_NOT_FOUND → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(404, 'CLIENT_NOT_FOUND') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Cliente introuvable/)
  })

  test('PROGRAM_SUBSCRIPTION_ALREADY_PAID → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'PROGRAM_SUBSCRIPTION_ALREADY_PAID') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /déjà réglé pour cette cliente/)
  })

  test('PROGRAM_SUBSCRIPTION_CONFLICT → message français dédié, pas « réessayer »', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'PROGRAM_SUBSCRIPTION_CONFLICT') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /déjà un abonnement actif à ce programme/)
    assert.equal(/réessayer/i.test(m.errorMessage.value ?? ''), false, 'un refus définitif n’invite pas à réessayer')
  })

  test('FORBIDDEN → message français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(403, 'FORBIDDEN') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /Accès non autorisé/)
  })

  test('VALIDATION_ERROR → message générique français', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(422, 'VALIDATION_ERROR') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /invalides/)
  })

  test('session expirée (401) → message de reconnexion', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => { throw namedError(401, 'UNAUTHORIZED') }
    })
    await m.submit()
    assert.match(m.errorMessage.value ?? '', /session a expiré/)
  })

  test('un 422 de class-validator ne fuit pas ses contraintes anglaises sous le champ', async () => {
    const m = machine({
      prefillAmountCents: 30000,
      record: async () => {
        throw namedError(422, 'VALIDATION_ERROR', {
          validationErrors: [{
            property: 'amountCents',
            constraints: { isInt: 'amountCents must be an integer number' }
          }]
        })
      }
    })
    await m.submit()
    assert.deepEqual(m.fieldErrors.value, {}, 'les messages de l’API ne sont pas des messages de champ du web')
    assert.equal(/must be an integer|amountCents must/i.test(m.errorMessage.value ?? ''), false)
  })
})
