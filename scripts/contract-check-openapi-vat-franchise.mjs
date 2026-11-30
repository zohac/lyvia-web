/**
 * `phs-1-web` — contrôle de contrat des routes de franchise en base de TVA.
 *
 * Pourquoi un script et pas un test unitaire : `test:unit` ne lit pas
 * `openapi.yaml` (le contrat appartient à l'autre dépôt) et n'a pas à échouer
 * sur son absence. Ce contrôle-ci n'a de sens que dans le conteneur
 * `web`, où `repositories/lyvia-api` est monté ; il fait donc partie de
 * `pnpm run contract:check`.
 *
 * Il ne se contente pas de comparer des noms de schémas (`AGENTS.md` §8) :
 *  - il résout les trois routes **par chemin et par verbe**, en partant de ce
 *    que le web appelle réellement (les builders de requête) ;
 *  - il dérive les champs attendus du **type lu par la page**
 *    (`VatFranchiseState`), pas d'une liste recopiée ici ;
 *  - il vérifie que ces champs sont **requis** dans le contrat : un
 *    `declaredAt` qui cesserait d'être envoyé rendrait la case « non
 *    déclarée » en silence ;
 *  - il vérifie que chaque code d'erreur nommé que la machine traduit existe
 *    encore dans les sources de l'API.
 *
 * Un contrat introuvable est une ERREUR, jamais un succès : un contrôle croisé
 * silencieusement ignoré est un faux vert.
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

/** Membres d'un `type X = { ... }` déclaré dans un fichier TypeScript. */
async function typeMembers(relativePath, typeName) {
  const source = await readFile(path.join(root, relativePath), 'utf8')
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.ES2021, true)
  const members = []
  file.forEachChild((node) => {
    if (!ts.isTypeAliasDeclaration(node) || node.name.text !== typeName) return
    if (!ts.isTypeLiteralNode(node.type)) return
    for (const member of node.type.members) {
      if (ts.isPropertySignature(member) && member.name && ts.isIdentifier(member.name)) {
        members.push(member.name.text)
      }
    }
  })
  assert.ok(members.length > 0, `${typeName} introuvable dans ${relativePath}`)
  return members
}

/** Tous les littéraux `/provider/...` écrits dans une arborescence. */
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

/** Codes d'erreur nommés que la machine traduit (`case 'CODE':`). */
async function handledErrorCodes() {
  const source = await readFile(path.join(root, 'app/features/vat-franchise/createVatFranchise.ts'), 'utf8')
  return [...new Set([...source.matchAll(/case '([A-Z][A-Z_]+)'/g)].map(match => match[1]))]
}

/** Toutes les sources TypeScript de l'API, concaténées. */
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
    'contract:check: vat-franchise — contrat API introuvable '
    + `(cherché dans : ${contractCandidates.join(', ')}). `
    + 'Le contrôle croisé ne peut pas être silencieusement ignoré.'
  )
  process.exitCode = 1
} else {
  try {
    const document = parse(contract.source)
    const paths = document.paths ?? {}

    // 1. Les routes, résolues par chemin ET par verbe, depuis les builders.
    const requests = await importTsModule('app/features/vat-franchise/api/vat-franchise.request.ts')
    const calls = [
      requests.buildGetVatFranchiseCall(),
      requests.buildDeclareVatFranchiseCall(),
      requests.buildRevokeVatFranchiseCall()
    ]
    for (const call of calls) {
      const pathItem = paths[call.path]
      const verb = call.options.method.toLowerCase()
      assert.ok(pathItem, `Le web appelle ${call.path}, absent d'openapi.yaml`)
      assert.ok(pathItem[verb], `Le web appelle ${verb.toUpperCase()} ${call.path}, absent d'openapi.yaml`)
    }

    // 2. Aucun autre chemin `/provider/...` codé en dur dans la feature : un
    //    littéral de travers dans le service passerait sinon inaperçu.
    const declared = new Set(calls.map(call => call.path))
    for (const literal of await providerPathsIn(path.join(root, 'app/features/vat-franchise'))) {
      assert.ok(
        declared.has(literal),
        `Le chemin ${literal} est écrit dans la feature vat-franchise mais aucun builder ne l'appelle`
      )
      assert.ok(paths[literal], `Le chemin ${literal} est écrit dans la feature vat-franchise mais absent d'openapi.yaml`)
    }

    // 3. Les champs LUS PAR LA PAGE, dérivés de leur type — pas recopiés ici.
    const vatSchema = document.components?.schemas?.VatFranchiseResponseDto
    assert.ok(vatSchema?.properties, 'VatFranchiseResponseDto absent du contrat API')
    const stateMembers = await typeMembers('app/features/vat-franchise/api/vat-franchise.contract.ts', 'VatFranchiseState')
    for (const member of stateMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(vatSchema.properties, member),
        `VatFranchiseState.${member} est lu par la page, absent de VatFranchiseResponseDto`
      )
      assert.ok(
        (vatSchema.required ?? []).includes(member),
        `VatFranchiseResponseDto ne déclare pas \`${member}\` comme requis : absent, il rendrait la case « non déclarée » en silence`
      )
    }
    assert.equal(vatSchema.properties.active.type, 'boolean', '`active` doit être boolean')
    assert.equal(vatSchema.properties.declaredAt.type, 'string', '`declaredAt` doit être string')
    assert.equal(vatSchema.properties.declaredAt.nullable, true, '`declaredAt` doit être nullable')

    // 4. Les miroirs du compte praticienne (lecture seule, non utilisés par la
    //    page dans cette story) restent présents au contrat.
    const accountSchema = document.components?.schemas?.ProviderAccountResponseDto
    assert.ok(accountSchema?.properties, 'ProviderAccountResponseDto absent du contrat API')
    for (const field of ['vatFranchiseActive', 'vatFranchiseDeclaredAt']) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(accountSchema.properties, field),
        `ProviderAccountResponseDto ne déclare pas \`${field}\``
      )
    }
    assert.equal(accountSchema.properties.vatFranchiseActive.type, 'boolean', '`vatFranchiseActive` doit être boolean')
    assert.equal(accountSchema.properties.vatFranchiseDeclaredAt.type, 'string', '`vatFranchiseDeclaredAt` doit être string')
    assert.equal(accountSchema.properties.vatFranchiseDeclaredAt.nullable, true, '`vatFranchiseDeclaredAt` doit être nullable')

    // 5. Chaque code d'erreur nommé traduit par la machine existe encore côté API.
    const codes = await handledErrorCodes()
    assert.ok(codes.length >= 3, 'aucun code d’erreur nommé trouvé dans la machine — le contrôle ne prouverait rien')
    const api = await apiSources(path.join(contract.root, 'src'))
    for (const code of codes) {
      assert.ok(
        api.includes(`'${code}'`) || api.includes(`"${code}"`),
        `Le web traduit le code ${code}, absent des sources de l'API (renommé ?)`
      )
    }

    console.log('contract:check: vat-franchise — OK')
  } catch (error) {
    console.error(`contract:check: vat-franchise — ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
