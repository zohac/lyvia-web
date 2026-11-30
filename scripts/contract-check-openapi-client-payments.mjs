/**
 * Contrôle de contrat des routes et des champs des paiements **cliente**
 * (`phs-6-web`).
 *
 * Pourquoi un script et pas un test unitaire : `test:unit` ne lit pas
 * `openapi.yaml` (le contrat appartient à l'autre dépôt) et n'a pas à échouer
 * sur son absence. Ce contrôle n'a de sens que dans le conteneur `web`, où
 * `repositories/lyvia-api` est monté ; il fait partie de `pnpm run contract:check`.
 *
 * Il ne compare pas des noms de schémas (`AGENTS.md` §8) :
 *  1. il résout `GET /client/payments` **depuis le web** — chemin et verbe
 *     exportés par `domain/client-payments-query.ts` — puis il **exécute** le
 *     builder de requête : le défaut vaut 20, un curseur vide n'est pas envoyé ;
 *  2. il résout `GET /payments/{id}` depuis la même source (le DTO de détail
 *     porte la même forme cliente que la liste) ;
 *  3. il croise les champs lus par `ClientPaymentListItem` avec
 *     `ClientPaymentListItemDto` **et** `GetPaymentDetailResponseDto` :
 *     présence de chaque champ lu, énumération `source`/`method` identique,
 *     `receiptUrl` nullable ;
 *  4. il vérifie l'**absence** des champs privés (`providerNote`,
 *     `cancellationReason`) dans les DTO comme dans le type web et le panneau ;
 *  5. il vérifie que les champs requis par l'API sont lus par le web (un
 *     renommage laisserait sinon `undefined` en silence) ;
 *  6. il vérifie que le panneau consomme le module de mise en forme et ne
 *     réintroduit pas de formateur `Intl` inline.
 *
 * Preuve par mutation (jouée et consignée dans la story) : renommer un champ de
 * `ClientPaymentListItemDto`, ou y ajouter `providerNote`, fait sortir le
 * script en 1.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { parse } from 'yaml'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const CLIENT_PAYMENTS_CONTRACT = 'app/features/payments/api/client-payments.contract.ts'
const PROVIDER_PAYMENTS_CONTRACT = 'app/features/payments/api/provider-payments.contract.ts'
const CLIENT_PAYMENTS_QUERY = 'app/features/payments/domain/client-payments-query.ts'
const CLIENT_PAYMENTS_SERVICE = 'app/features/payments/services/client-payments.service.ts'
const CLIENT_PAYMENTS_PANEL = 'app/components/organisms/ClientPaymentsPanel.vue'
const MANUAL_PAYMENT_CONTRACT = 'app/features/manual-payments/api/manual-payment.contract.ts'

const PRIVATE_FIELDS = ['providerNote', 'cancellationReason']

const contractCandidates = [
  process.env.LYVIA_API_PATH,
  path.resolve(root, 'lyvia-api'),
  '/lyvia-api',
  path.resolve(root, '..', 'lyvia-api'),
  path.resolve(root, '..', 'lyvia-boostrap', 'repositories', 'lyvia-api')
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

/** Valeurs d'une union de littéraux chaînes (`type X = 'a' | 'b'`). */
function stringLiteralsOf(node) {
  const members = ts.isUnionTypeNode(node) ? node.types : [node]
  return members
    .filter(member => ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal))
    .map(member => member.literal.text)
}

async function typeLiterals(relativePath, typeName) {
  const source = await readFile(path.join(root, relativePath), 'utf8')
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.ES2021, true)
  let literals = []
  file.forEachChild((node) => {
    if (!ts.isTypeAliasDeclaration(node) || node.name.text !== typeName) return
    literals = stringLiteralsOf(node.type)
  })
  assert.ok(literals.length > 0, `${typeName} introuvable dans ${relativePath}`)
  return literals
}

function normalizeIdPath(value) {
  return value
    .replace(/\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, '/{id}')
    .replace(/\$\{[^}]+\}/g, '{id}')
}

function assertRoute(paths, routePath, method, origin) {
  const pathItem = paths[routePath]
  assert.ok(pathItem, `${origin} appelle ${routePath}, absent d'openapi.yaml`)
  assert.ok(pathItem[method], `${origin} appelle ${method.toUpperCase()} ${routePath}, absent d'openapi.yaml`)
}

/** Résout une `$ref` locale `#/components/schemas/<name>` vers son schéma. */
function derefSchema(document, node, origin) {
  assert.ok(node && typeof node === 'object', `${origin} : schéma absent`)
  if (!node.$ref) return node
  const match = /^#\/components\/schemas\/([^/]+)$/.exec(node.$ref)
  assert.ok(match, `${origin} : $ref locale attendue, reçu ${node.$ref}`)
  const name = match[1]
  const schema = document.components?.schemas?.[name]
  assert.ok(schema, `${origin} : $ref ${node.$ref} introuvable dans components.schemas`)
  return schema
}

/**
 * Schéma JSON de la réponse 200 d'une opération, en **suivant la `$ref`**.
 *
 * Chercher un schéma par son nom (l'ancien comportement) laissait le contrôle
 * vert quand l'opération pointait vers un autre DTO : c'est le faux vert
 * d'AGENTS §8. Ici la comparaison porte sur le schéma réellement servi.
 */
function responseSchema(document, paths, routePath, method) {
  const operation = paths[routePath]?.[method]
  assert.ok(operation, `${method.toUpperCase()} ${routePath} absent d'openapi.yaml`)
  const response = operation.responses?.['200']
  assert.ok(response, `${method.toUpperCase()} ${routePath} n'a pas de réponse 200`)
  const schema = response.content?.['application/json']?.schema
  assert.ok(schema, `${method.toUpperCase()} ${routePath} n'a pas de schéma JSON sur sa réponse 200`)
  return derefSchema(document, schema, `${method.toUpperCase()} ${routePath}`)
}

/**
 * Croise les membres du type web avec un DTO : chaque champ lu existe au
 * contrat, chaque champ requis par l'API est lu par le web.
 *
 * `requireAllRead` est faux pour `GetPaymentDetailResponseDto` : il porte des
 * champs (identifiants internes) qu'aucun écran cliente ne lit aujourd'hui. Ce
 * qui compte est que les champs **du type cliente** y existent, et qu'aucun
 * champ privé n'y figure.
 */
function assertShapeMatches(webMembers, schema, schemaName, requireAllRead = true) {
  assert.ok(schema?.properties, `${schemaName} absent du contrat API`)

  for (const member of webMembers) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(schema.properties, member),
      `${member} est lu par le web cliente, absent de ${schemaName}`
    )
  }
  if (requireAllRead) {
    for (const required of schema.required ?? []) {
      assert.ok(
        webMembers.includes(required),
        `${schemaName} exige le champ ${required}, que le type web cliente ne lit pas`
      )
    }
  }
  for (const privateField of PRIVATE_FIELDS) {
    assert.ok(
      !Object.prototype.hasOwnProperty.call(schema.properties, privateField),
      `${privateField} est un champ privé mais figure dans ${schemaName}`
    )
    assert.ok(
      !webMembers.includes(privateField),
      `${privateField} est un champ privé lu par le type web cliente`
    )
  }
}

function assertEnums(schema, schemaName, sourceValues, methodValues) {
  const sourceEnum = [...(schema.properties.source?.enum ?? [])].sort()
  assert.deepEqual(
    sourceEnum,
    [...sourceValues].sort(),
    `l'énumération \`source\` de ${schemaName} diffère de PaymentSource`
  )
  const methodEnum = [...(schema.properties.method?.enum ?? [])].sort()
  assert.deepEqual(
    methodEnum,
    [...methodValues].sort(),
    `l'énumération \`method\` de ${schemaName} ne correspond pas à MANUAL_PAYMENT_METHOD_LABELS`
  )
  assert.equal(
    schema.properties.method?.nullable,
    true,
    `method doit être nullable dans ${schemaName} (null pour un paiement Stripe)`
  )
  assert.equal(
    schema.properties.receiptUrl?.nullable,
    true,
    `receiptUrl doit être nullable dans ${schemaName}`
  )
}

/** L'énumération `status` du DTO doit être exactement l'union `PaymentStatus` du web. */
function assertStatusEnum(schema, schemaName, statusValues) {
  const statusEnum = [...(schema.properties.status?.enum ?? [])].sort()
  assert.deepEqual(
    statusEnum,
    [...statusValues].sort(),
    `l'énumération \`status\` de ${schemaName} diffère de PaymentStatus`
  )
}

const contract = await findContract()

if (!contract) {
  console.error(
    'contract:check: client-payments — contrat API introuvable '
    + `(cherché dans : ${contractCandidates.join(', ')}). `
    + 'Le contrôle croisé ne peut pas être silencieusement ignoré.'
  )
  process.exitCode = 1
} else {
  try {
    const document = parse(contract.source)
    const paths = document.paths ?? {}

    // 1. Routes, résolues par chemin ET par verbe, depuis le web.
    const query = await importTsModule(CLIENT_PAYMENTS_QUERY)
    assert.equal(query.CLIENT_PAYMENTS_METHOD, 'GET', 'la liste cliente n’appelle plus GET')
    assertRoute(paths, query.CLIENT_PAYMENTS_PATH, 'get', CLIENT_PAYMENTS_QUERY)

    assert.equal(query.CLIENT_PAYMENT_DETAIL_METHOD, 'GET', 'le détail de paiement n’appelle plus GET')
    assertRoute(
      paths,
      normalizeIdPath(query.CLIENT_PAYMENT_DETAIL_PATH),
      'get',
      CLIENT_PAYMENTS_QUERY
    )
    assert.equal(
      normalizeIdPath(query.buildClientPaymentDetailPath('00000000-0000-0000-0000-000000000000')),
      '/payments/{id}',
      'buildClientPaymentDetailPath ne produit plus la route du contrat'
    )

    // 2. Ce que le panneau envoie RÉELLEMENT : le builder est exécuté.
    assert.deepEqual(
      query.buildListClientPaymentsQuery(),
      { limit: 20 },
      'la requête par défaut doit demander 20 lignes, sans curseur'
    )
    assert.ok(
      !('cursor' in query.buildListClientPaymentsQuery({ cursor: null })),
      'un curseur nul ne doit pas être envoyé'
    )
    assert.equal(query.buildListClientPaymentsQuery({ cursor: 'c1' }).cursor, 'c1')

    const serviceSource = await readFile(path.join(root, CLIENT_PAYMENTS_SERVICE), 'utf8')
    assert.ok(
      serviceSource.includes('buildListClientPaymentsQuery(')
      && serviceSource.includes('CLIENT_PAYMENTS_PATH'),
      'client-payments.service.ts ne construit plus sa requête avec le builder vérifié ici'
    )

    // 3. Champs lus vs DTO, en suivant la chaîne `$ref` de chaque opération.
    //    Une opération repointée vers un autre DTO ne peut plus passer verte.
    const webMembers = await typeMembers(CLIENT_PAYMENTS_CONTRACT, 'ClientPaymentListItem')

    const listResponseSchema = responseSchema(document, paths, query.CLIENT_PAYMENTS_PATH, 'get')
    const listItemsRef = listResponseSchema.properties?.payments?.items
    assert.ok(
      listItemsRef,
      'la réponse 200 de GET /client/payments n\'expose pas `payments.items`'
    )
    const listSchema = derefSchema(
      document,
      listItemsRef,
      'GET /client/payments → payments.items'
    )
    assertShapeMatches(webMembers, listSchema, 'ClientPaymentListItemDto référencé par GET /client/payments')

    const detailPath = normalizeIdPath(query.CLIENT_PAYMENT_DETAIL_PATH)
    const detailSchema = responseSchema(document, paths, detailPath, 'get')
    assertShapeMatches(webMembers, detailSchema, 'GetPaymentDetailResponseDto (GET ' + detailPath + ')', false)

    // 4. Énumérations de `source`, `method` et `status`, sur les deux DTO.
    const sourceValues = await typeLiterals(PROVIDER_PAYMENTS_CONTRACT, 'PaymentSource')
    const statusValues = await typeLiterals(CLIENT_PAYMENTS_CONTRACT, 'PaymentStatus')
    const manualModule = await importTsModule(MANUAL_PAYMENT_CONTRACT)
    const methodValues = Object.keys(manualModule.MANUAL_PAYMENT_METHOD_LABELS ?? {}).sort()
    assert.ok(methodValues.length === 3, 'MANUAL_PAYMENT_METHOD_LABELS ne couvre plus les trois modes')

    assertEnums(listSchema, 'ClientPaymentListItemDto référencé par GET /client/payments', sourceValues, methodValues)
    assertEnums(detailSchema, 'GetPaymentDetailResponseDto (GET ' + detailPath + ')', sourceValues, methodValues)
    assertStatusEnum(listSchema, 'ClientPaymentListItemDto référencé par GET /client/payments', statusValues)
    assertStatusEnum(detailSchema, 'GetPaymentDetailResponseDto (GET ' + detailPath + ')', statusValues)

    // `receivedAt` / `cancelledAt` sont nullables : le web les lit comme tels.
    for (const [schema, name] of [
      [listSchema, 'ClientPaymentListItemDto référencé par GET /client/payments'],
      [detailSchema, 'GetPaymentDetailResponseDto (GET ' + detailPath + ')']
    ]) {
      for (const field of ['receivedAt', 'cancelledAt']) {
        assert.equal(
          schema.properties[field]?.nullable,
          true,
          `${field} doit être nullable dans ${name}`
        )
        assert.ok(
          (schema.required ?? []).includes(field),
          `${field} doit être requis dans ${name}`
        )
      }
    }

    // 5. Le panneau consomme le module pur et garde l'absence de champs privés.
    const panelSource = await readFile(path.join(root, CLIENT_PAYMENTS_PANEL), 'utf8')
    for (const privateField of PRIVATE_FIELDS) {
      assert.ok(
        !panelSource.includes(privateField),
        `${privateField} est un champ privé mais le panneau cliente le référence`
      )
    }
    assert.ok(
      panelSource.includes('toClientPaymentLine') && panelSource.includes('summarizeClientPayments'),
      'ClientPaymentsPanel ne consomme plus le module de mise en forme cliente'
    )
    assert.ok(
      !panelSource.includes('new Intl.'),
      'ClientPaymentsPanel réintroduit un formateur `Intl` inline au lieu du module partagé'
    )
    assert.ok(
      !panelSource.includes('Bientôt disponible'),
      'ClientPaymentsPanel promet encore un reçu « Bientôt disponible »'
    )

    console.log('contract:check: client-payments — OK')
  } catch (error) {
    console.error(`contract:check: client-payments — ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
