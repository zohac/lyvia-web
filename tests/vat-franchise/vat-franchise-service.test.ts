/**
 * `phs-1-web` (CAP-7) — le module de transport, EXÉCUTÉ.
 *
 * Les trois fonctions du service sont trois lignes quasi identiques : rien
 * n'empêche une inversion de copier-coller (`declare` qui appelle le builder de
 * `revoke`). Le typecheck ne la voit pas (mêmes types), `contract:check`
 * n'inspecte que les builders, et tous les autres tests remplacent le service.
 * Une inversion livrait donc : cocher la case appelle `revoke`, l'API répond
 * 409, la machine annule et la praticienne ne peut plus jamais se déclarer.
 *
 * Le module est donc chargé à l'exécution (`ts.transpileModule`) avec
 * `apiFetch` remplacé par un espion, et l'on vérifie **chemin + verbe + auth**
 * de chaque appel — c'est la faute que `tests/appointments/appointments-request`
 * documente (deux actions provider en 404 pendant huit mois, `test:unit` vert).
 */
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import * as ts from 'typescript'

const SERVICE_TS = path.resolve(process.cwd(), 'app/features/vat-franchise/services/vat-franchise.service.ts')
const REQUEST_TS = path.resolve(process.cwd(), 'app/features/vat-franchise/api/vat-franchise.request.ts')
const API_FETCH_SPECIFIER = '../../../services/api/apiFetch'

interface RecordedCall {
  path: string
  method: string
  withAuth: boolean | undefined
}

function transpile(file: string): string {
  return ts.transpileModule(fs.readFileSync(file, 'utf-8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      esModuleInterop: true
    }
  }).outputText
}

interface LoadedCall {
  path: string
  options: { method: string, withAuth?: boolean }
}

interface VatFranchiseRequests {
  buildGetVatFranchiseCall: () => LoadedCall
  buildDeclareVatFranchiseCall: () => LoadedCall
  buildRevokeVatFranchiseCall: () => LoadedCall
}

interface VatFranchiseServiceModule {
  getVatFranchise: () => Promise<unknown>
  declareVatFranchise: () => Promise<unknown>
  revokeVatFranchise: () => Promise<unknown>
}

function evaluate<T>(file: string, requireShim: (specifier: string) => unknown): T {
  const moduleRecord: { exports: Record<string, unknown> } = { exports: {} }
  const factory = new Function('exports', 'require', 'module', transpile(file))
  factory(moduleRecord.exports, requireShim, moduleRecord)
  return moduleRecord.exports as T
}

/** Charge le VRAI service, avec `apiFetch` remplacé par un espion. */
function loadService(resolved: unknown): {
  calls: RecordedCall[]
  module: VatFranchiseServiceModule
} {
  const calls: RecordedCall[] = []
  const requests = evaluate<VatFranchiseRequests>(REQUEST_TS, (specifier) => {
    throw new Error(`import inattendu dans le module de requêtes : ${specifier}`)
  })

  const module = evaluate<VatFranchiseServiceModule>(SERVICE_TS, (specifier) => {
    if (specifier === API_FETCH_SPECIFIER) {
      return {
        apiFetch: async (requestPath: string, options: { method: string, withAuth?: boolean }) => {
          calls.push({ path: requestPath, method: options.method, withAuth: options.withAuth })
          return resolved
        }
      }
    }
    if (specifier === '../api/vat-franchise.request') return requests
    throw new Error(`import inattendu dans le service : ${specifier}`)
  })

  return { calls, module }
}

describe('phs-1-web — service vat-franchise : chaque fonction atteint SA route', () => {
  test('getVatFranchise lit GET /provider/vat-franchise, authentifié', async () => {
    const state = { active: true, declaredAt: '2026-11-28T10:00:00.000Z' }
    const { calls, module } = loadService(state)

    const result = await module.getVatFranchise()

    assert.deepEqual(calls, [{ path: '/provider/vat-franchise', method: 'GET', withAuth: true }])
    assert.deepEqual(result, state, 'la réponse de l’API est rendue telle quelle')
  })

  test('declareVatFranchise poste sur /provider/vat-franchise/declare', async () => {
    const { calls, module } = loadService({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })

    await module.declareVatFranchise()

    assert.deepEqual(calls, [{ path: '/provider/vat-franchise/declare', method: 'POST', withAuth: true }])
  })

  test('revokeVatFranchise poste sur /provider/vat-franchise/revoke', async () => {
    const { calls, module } = loadService({ active: false, declaredAt: null })

    await module.revokeVatFranchise()

    assert.deepEqual(calls, [{ path: '/provider/vat-franchise/revoke', method: 'POST', withAuth: true }])
  })
})
