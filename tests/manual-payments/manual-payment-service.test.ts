import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import * as ts from 'typescript'

const SERVICE_TS = path.resolve(process.cwd(), 'app/features/manual-payments/services/manual-payment.service.ts')
const REQUEST_TS = path.resolve(process.cwd(), 'app/features/manual-payments/api/manual-payment.request.ts')
const API_FETCH_SPECIFIER = '../../../services/api/apiFetch'

interface LoadedCall {
  path: string
  options: { method: string, withAuth?: boolean, body?: unknown }
}

interface ManualPaymentServiceModule {
  recordManualPayment: (appointmentId: string, body: unknown) => Promise<unknown>
  listAppointmentPayments: (appointmentId: string) => Promise<unknown>
  cancelManualPayment: (paymentId: string, body: unknown) => Promise<unknown>
  recordManualProgramPayment: (body: unknown) => Promise<unknown>
}

function transpile(file: string): string {
  return ts.transpileModule(fs.readFileSync(file, 'utf-8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true }
  }).outputText
}

function evaluate<T>(file: string, requireShim: (specifier: string) => unknown): T {
  const moduleRecord: { exports: Record<string, unknown> } = { exports: {} }
  const factory = new Function('exports', 'require', 'module', transpile(file))
  factory(moduleRecord.exports, requireShim, moduleRecord)
  return moduleRecord.exports as T
}

/**
 * Le service est EXÉCUTÉ : les builders seuls ne prouvent pas que le corps
 * envoyé à `apiFetch` est celui du contrat. Une revue a montré qu'un
 * `body: { text: body.reason }` (accepté par `NitroFetchOptions`) laissait
 * typecheck, lint, tests et `contract:check` au vert — l'annulation arrivait
 * sans motif et l'API répondait `CANCELLATION_REASON_REQUIRED` sur un champ
 * rempli.
 */
function loadService(calls: Array<{ path: string, method: string, withAuth: boolean | undefined, body: unknown }>) {
  const requests = evaluate<Record<string, () => LoadedCall>>(REQUEST_TS, () => {
    throw new Error('unexpected import')
  })
  return evaluate<ManualPaymentServiceModule>(SERVICE_TS, (specifier) => {
    if (specifier === API_FETCH_SPECIFIER) {
      return {
        apiFetch: async (requestPath: string, options: { method: string, withAuth?: boolean, body?: unknown }) => {
          calls.push({ path: requestPath, method: options.method, withAuth: options.withAuth, body: options.body })
          return { paymentId: 'p', appointmentId: 'a', amountCents: 100, receivedAt: 'x', cancelledAt: 'y', payments: [] }
        }
      }
    }
    if (specifier === '../api/manual-payment.request') return requests
    throw new Error(`import inattendu : ${specifier}`)
  })
}

describe('manual-payments — service (chemin + verbe)', () => {
  test('recordManualPayment poste sur /provider/appointments/{id}/manual-payment', async () => {
    const calls: Parameters<typeof loadService>[0] = []
    const module = loadService(calls)

    await module.recordManualPayment('appt-42', { method: 'cash', receivedAt: '2026-11-28T12:00:00.000Z', amountCents: 100 })

    assert.deepEqual(calls, [{
      path: '/provider/appointments/appt-42/manual-payment',
      method: 'POST',
      withAuth: true,
      body: { method: 'cash', receivedAt: '2026-11-28T12:00:00.000Z', amountCents: 100 }
    }])
  })

  test('listAppointmentPayments lit /provider/appointments/{id}/payments en GET, sans corps', async () => {
    const calls: Parameters<typeof loadService>[0] = []
    const module = loadService(calls)

    await module.listAppointmentPayments('appt-42')

    assert.deepEqual(calls, [{
      path: '/provider/appointments/appt-42/payments',
      method: 'GET',
      withAuth: true,
      body: undefined
    }])
  })

  test('cancelManualPayment poste le motif sur /provider/payments/{id}/cancel', async () => {
    const calls: Parameters<typeof loadService>[0] = []
    const module = loadService(calls)

    await module.cancelManualPayment('pay-9', { reason: 'erreur de saisie' })

    assert.deepEqual(calls, [{
      path: '/provider/payments/pay-9/cancel',
      method: 'POST',
      withAuth: true,
      body: { reason: 'erreur de saisie' }
    }])
  })

  test('recordManualProgramPayment poste le corps intact sur /provider/payments/program', async () => {
    const calls: Parameters<typeof loadService>[0] = []
    const module = loadService(calls)

    const body = {
      programId: 'program-1',
      clientProfileId: 'client-1',
      method: 'bank_transfer',
      receivedAt: '2026-11-28T12:00:00.000Z',
      amountCents: 30000,
      reference: null,
      providerNote: null
    }
    await module.recordManualProgramPayment(body)

    assert.deepEqual(calls, [{
      path: '/provider/payments/program',
      method: 'POST',
      withAuth: true,
      body
    }], 'le corps part tel quel : `programId` et `clientProfileId` compris')
  })
})
