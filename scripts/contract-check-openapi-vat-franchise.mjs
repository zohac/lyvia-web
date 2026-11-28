import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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

    const requests = await importTsModule('app/features/vat-franchise/api/vat-franchise.request.ts')

    const calls = [
      requests.buildGetVatFranchiseCall(),
      requests.buildDeclareVatFranchiseCall(),
      requests.buildRevokeVatFranchiseCall()
    ]

    for (const call of calls) {
      const openApiPath = call.path
      const pathItem = paths[openApiPath]
      const verb = call.options.method.toLowerCase()
      assert.ok(pathItem, `Le web appelle ${call.path}, absent d'openapi.yaml`)
      assert.ok(
        pathItem[verb],
        `Le web appelle ${verb.toUpperCase()} ${call.path}, absent d'openapi.yaml`
      )
    }

    // VatFranchiseResponseDto fields
    const vatSchema = document.components?.schemas?.VatFranchiseResponseDto
    assert.ok(vatSchema?.properties, 'VatFranchiseResponseDto absent du contrat API')
    assert.ok(
      Object.prototype.hasOwnProperty.call(vatSchema.properties, 'active'),
      'VatFranchiseResponseDto ne déclare pas `active`'
    )
    assert.equal(vatSchema.properties.active.type, 'boolean', '`active` doit être boolean')
    assert.ok(
      Object.prototype.hasOwnProperty.call(vatSchema.properties, 'declaredAt'),
      'VatFranchiseResponseDto ne déclare pas `declaredAt`'
    )
    assert.equal(vatSchema.properties.declaredAt.type, 'string', '`declaredAt` doit être string')
    assert.equal(vatSchema.properties.declaredAt.nullable, true, '`declaredAt` doit être nullable')

    // ProviderAccountResponseDto fields
    const accountSchema = document.components?.schemas?.ProviderAccountResponseDto
    assert.ok(accountSchema?.properties, 'ProviderAccountResponseDto absent du contrat API')
    for (const field of ['vatFranchiseActive', 'vatFranchiseDeclaredAt']) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(accountSchema.properties, field),
        `ProviderAccountResponseDto ne déclare pas \`${field}\`, lu par le web`
      )
    }
    assert.equal(accountSchema.properties.vatFranchiseActive.type, 'boolean', '`vatFranchiseActive` doit être boolean')
    assert.equal(accountSchema.properties.vatFranchiseDeclaredAt.type, 'string', '`vatFranchiseDeclaredAt` doit être string')
    assert.equal(accountSchema.properties.vatFranchiseDeclaredAt.nullable, true, '`vatFranchiseDeclaredAt` doit être nullable')

    console.log('contract:check: vat-franchise — OK')
  } catch (error) {
    console.error(`contract:check: vat-franchise — ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
