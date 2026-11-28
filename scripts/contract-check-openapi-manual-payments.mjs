/**
 * `phs-2-web` — contrôle de contrat des routes du paiement manuel d'une séance.
 *
 * Résout par chemin + verbe :
 *  - POST /provider/appointments/{id}/manual-payment
 *  - GET  /provider/vat-franchise
 *  - GET  /provider/pricing/consultations
 *
 * Vérifie aussi que les codes d'erreur nommés traduits par la machine existent
 * côté API, et qu'aucun chemin `/provider/...` n'est écrit en dur hors des
 * builders de la feature.
 */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const contractCandidates = [
  process.env.LYVIA_API_PATH,
  path.resolve(root, 'lyvia-api'),
  '/lyvia-api',
  path.resolve(root, '..', 'lyvia-api')
].filter(Boolean)

async function findContract() {
  for (const candidate of contractCandidates) {
    try {
      const source = await readFile(path.join(candidate, 'openapi.yaml'), 'utf8')
      return { root: candidate, source }
    } catch {
      // Emplacement absent : on essaie le suivant.
    }
  }
  return null
}

async function importTsModule(relativePath) {
  const source = await readFile(path.join(root, relativePath), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 }
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}

async function providerPathsIn(directory) {
  const found = new Set()
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      for (const nested of await providerPathsIn(full)) found.add(nested)
      continue
    }
    if (!entry.name.endsWith('.ts')) continue
    const source = await readFile(full, 'utf8')
    for (const match of source.matchAll(/['"`](\/provider\/[^'"`]*)['"`]/g)) {
      if (match[1]) found.add(match[1])
    }
  }
  return found
}

async function handledErrorCodes() {
  const source = await readFile(path.join(root, 'app/features/manual-payments/createManualPayment.ts'), 'utf8')
  return [...new Set([...source.matchAll(/case '([A-Z][A-Z_]+)'/g)].map(match => match[1]))]
}

async function apiSources(directory) {
  let source = ''
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue
      source += await apiSources(full)
      continue
    }
    if (entry.name.endsWith('.ts')) source += `${await readFile(full, 'utf8')}\n`
  }
  return source
}

const contract = await findContract()

if (!contract) {
  console.error(
    'contract:check: manual-payments — contrat API introuvable '
    + `(cherché dans : ${contractCandidates.join(', ')}). `
    + 'Le contrôle croisé ne peut pas être silencieusement ignoré.'
  )
  process.exitCode = 1
} else {
  try {
    const document = parse(contract.source)
    const paths = document.paths ?? {}

    // 1. Les routes, résolues par chemin ET par verbe, depuis les builders.
    const mpRequests = await importTsModule('app/features/manual-payments/api/manual-payment.request.ts')
    const vfRequests = await importTsModule('app/features/vat-franchise/api/vat-franchise.request.ts')

    const calls = [
      mpRequests.buildRecordManualPaymentCall('00000000-0000-0000-0000-000000000000'),
      vfRequests.buildGetVatFranchiseCall(),
      mpRequests.buildListConsultationPricePlansCall()
    ]
    for (const call of calls) {
      const normalizedPath = call.path.replace(/\/[0-9a-f-]{36}/g, '/{id}')
      const pathItem = paths[normalizedPath] ?? paths[call.path]
      const verb = call.options.method.toLowerCase()
      assert.ok(pathItem, `Le web appelle ${call.path}, absent d'openapi.yaml`)
      assert.ok(pathItem[verb], `Le web appelle ${verb.toUpperCase()} ${call.path}, absent d'openapi.yaml`)
    }

    // 2. Aucun autre chemin `/provider/...` codé en dur dans la feature.
    const declared = new Set(calls.map(call => call.path))
    // Le builder manual-payment utilise un id dynamique : on normalise le chemin.
    declared.add('/provider/appointments/{id}/manual-payment')
    for (const literal of await providerPathsIn(path.join(root, 'app/features/manual-payments'))) {
      // Normalise les chemins dynamiques (uuid ou template literal ${...}).
      const normalized = literal
        .replace(/\/[0-9a-f-]{36}/g, '/{id}')
        .replace(/\$\{[^}]+\}/g, '{id}')
      assert.ok(
        declared.has(normalized) || declared.has(literal),
        `Le chemin ${literal} est écrit dans la feature manual-payments mais aucun builder ne l'appelle`
      )
      assert.ok(paths[normalized] || paths[literal], `Le chemin ${literal} est écrit dans la feature manual-payments mais absent d'openapi.yaml`)
    }

    // 3. Les codes d'erreur nommés traduits par la machine existent côté API.
    const codes = await handledErrorCodes()
    assert.ok(codes.length >= 5, 'aucun code d’erreur nommé trouvé dans la machine — le contrôle ne prouverait rien')
    const api = await apiSources(path.join(contract.root, 'src'))
    for (const code of codes) {
      assert.ok(
        api.includes(`'${code}'`) || api.includes(`"${code}"`),
        `Le web traduit le code ${code}, absent des sources de l'API (renommé ?)`
      )
    }

    console.log('contract:check: manual-payments — OK')
  } catch (error) {
    console.error(`contract:check: manual-payments — ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
