/**
 * Contrôle de contrat des routes et des champs des paiements manuels
 * (`phs-2-web` séance, `phs-3-web` annulation, `phs-5-web` programme).
 *
 * Pourquoi un script et pas un test unitaire : `test:unit` ne lit pas
 * `openapi.yaml` (le contrat appartient à l'autre dépôt) et n'a pas à échouer
 * sur son absence. Ce contrôle-ci n'a de sens que dans le conteneur `web`, où
 * `repositories/lyvia-api` est monté ; il fait partie de `pnpm run contract:check`.
 *
 * Il ne compare pas des noms de schémas (`AGENTS.md` §8) :
 *  1. il résout les routes **par chemin et par verbe**, depuis ce que le web
 *     appelle réellement (builders pour les POST d'enregistrement — séance et
 *     programme —, le GET des paiements d'une séance et le POST d'annulation,
 *     source du consommateur pour `GET /provider/pricing/consultations`, et
 *     lecture des services pour `GET /provider/programs` et
 *     `GET /provider/clients/{clientProfileId}/payments`) ;
 *  2. il dérive les champs du **type écrit et lu** par la feature
 *     (`RecordManualPaymentRequest` / `RecordManualPaymentResponse`, et
 *     `RecordManualProgramPaymentRequest` / `…Response`, `phs-5-web`), pas d'une
 *     liste recopiée ici, et vérifie qu'ils existent au contrat, que chaque
 *     champ requis par l'API est bien envoyé, et que les champs facultatifs sont
 *     nullables (le web envoie `null`, jamais `''`) ;
 *  3. il vérifie que les libellés de mode couvrent exactement l'énumération du
 *     DTO ;
 *  4. il vérifie que chaque code d'erreur nommé que les machines traduisent
 *     existe encore dans les sources de l'API — **hors specs**, qui citent des
 *     codes qui peuvent avoir disparu du code ;
 *  5. il croise la lecture des paiements d'une séance (`payments`,
 *     `cancelledAt`, et les littéraux de `source`/`status` sur lesquels le web
 *     branche) avec `ListAppointmentPaymentsResponseDto` /
 *     `AppointmentPaymentItemDto` ;
 *  6. il croise la requête et la réponse d'annulation avec
 *     `CancelManualPaymentDto` / `CancelManualPaymentResponseDto`, **borne du
 *     motif comprise** ;
 *  7. (`phs-4-web`) il résout `GET /provider/payments` **depuis le web** — le
 *     chemin et le verbe sont exportés par `domain/provider-payments-query.ts` —
 *     puis il **exécute** le builder de requête : « Toutes » doit omettre le
 *     paramètre `source`, chaque valeur de l'énumération doit être transmise
 *     telle quelle, et aucune valeur inventée (`all`) n'est acceptée ;
 *  8. il croise les champs lus dans `ProviderPaymentListItem` **et** dans
 *     `ProviderClientPaymentItem` (le type que `PaymentLine` reçoit réellement,
 *     fiche cliente comprise) avec leurs DTO respectifs, champs requis compris ;
 *  9. les deux volumes admin (`revenueStripe` / `revenueManual`) doivent être
 *     présents et requis au contrat, et affichés séparément dans le panneau.
 *
 * Le boilerplate (`findContract`, `importTsModule`, `typeMembers`…) est recopié
 * ici plutôt qu'extrait : la revue de `phs-1-web` a rejeté l'extraction d'un
 * helper partagé (chantier d'outillage distinct, hors périmètre de story), et
 * cinq autres scripts du dépôt portent déjà leur copie. Ce qui compte ici, et
 * qui manquait à `e51ef2b`, c'est que le contrôle ne puisse pas passer vert sur
 * un contrat divergent.
 *
 * Preuve par mutation (jouée et consignée dans la story) : renommer l'opération
 * ou un champ du DTO dans une copie de `openapi.yaml` fait sortir le script en 1.
 */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { parse } from 'yaml'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REQUEST_CONTRACT = 'app/features/manual-payments/api/manual-payment.contract.ts'
const PRICING_SERVICE = 'app/features/pricing/services/provider-consultation-pricing.service.ts'
const MACHINE = 'app/features/manual-payments/createManualPayment.ts'
const CANCEL_MACHINE = 'app/features/manual-payments/createCancelManualPayment.ts'
const PROVIDER_PAYMENTS_CONTRACT = 'app/features/payments/api/provider-payments.contract.ts'
const PROVIDER_PAYMENTS_QUERY = 'app/features/payments/domain/provider-payments-query.ts'
const CLIENTS_CONTRACT = 'app/features/clients/api/clients.contract.ts'
const ADMIN_ANALYTICS_PANEL = 'app/components/organisms/AdminAnalyticsPanel.vue'
const PROGRAMS_SERVICE = 'app/features/programs/services/provider-programs.service.ts'
const CLIENT_PAYMENTS_SERVICE = 'app/features/clients/services/provider-client-payments.service.ts'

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

/** Valeurs d'une union de littéraux chaînes (`type X = 'a' | 'b'`). */
function stringLiteralsOf(node) {
  const members = ts.isUnionTypeNode(node) ? node.types : [node]
  return members
    .filter(member => ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal))
    .map(member => member.literal.text)
}

/** Valeurs d'un `type X = 'a' | 'b'` déclaré dans un fichier TypeScript. */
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

/** Valeurs de l'union écrite en ligne sur une propriété d'un `type X = { ... }`. */
async function propertyLiterals(relativePath, typeName, propertyName) {
  const source = await readFile(path.join(root, relativePath), 'utf8')
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.ES2021, true)
  let literals = []
  file.forEachChild((node) => {
    if (!ts.isTypeAliasDeclaration(node) || node.name.text !== typeName) return
    if (!ts.isTypeLiteralNode(node.type)) return
    for (const member of node.type.members) {
      if (!ts.isPropertySignature(member) || !member.name || !ts.isIdentifier(member.name)) continue
      if (member.name.text !== propertyName) continue
      literals = stringLiteralsOf(member.type)
    }
  })
  assert.ok(literals.length > 0, `${typeName}.${propertyName} introuvable dans ${relativePath}`)
  return literals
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

/**
 * Codes d'erreur nommés que les machines traduisent, dans les deux formes
 * qu'elles utilisent : `case 'CODE':` et `code === 'CODE'` (un ternaire n'est
 * pas un case). Les deux machines (enregistrement, annulation) sont lues : un
 * code ajouté à l'une doit exister côté API comme pour l'autre.
 */
async function handledErrorCodes() {
  const sources = await Promise.all([
    readFile(path.join(root, MACHINE), 'utf8'),
    readFile(path.join(root, CANCEL_MACHINE), 'utf8')
  ])
  const codes = new Set()
  for (const source of sources) {
    for (const match of source.matchAll(/case '([A-Z][A-Z_]+)'/g)) codes.add(match[1])
    for (const match of source.matchAll(/code === '([A-Z][A-Z_]+)'/g)) codes.add(match[1])
  }
  return [...codes]
}

/**
 * Toutes les sources TypeScript de l'API, concaténées — **sans les specs** : un
 * code qui ne survit que dans un `*.spec.ts` a disparu du produit, et le
 * contrôle n'a pas à s'en contenter.
 */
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
    if (!entry.name.endsWith('.ts') || entry.name.endsWith('.spec.ts')) continue
    source += `${await readFile(full, 'utf8')}\n`
  }
  return source
}

/** Remplace un identifiant concret (uuid ou template literal) par `{id}`. */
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

/**
 * La route que le web appelle, LUE dans le service qui l'appelle.
 *
 * Recopier un chemin ici (`'/provider/programs'`) ferait vert sur un renommage
 * côté service : c'est exactement le faux vert d'epic diffusion, où le script
 * restait vert pendant qu'un écran répondait 404. Le service porte donc son
 * ancre, et son déplacement fait échouer ce contrôle.
 */
async function routeFromService(relativePath, pattern, label) {
  const source = await readFile(path.join(root, relativePath), 'utf8')
  const match = source.match(pattern)
  assert.ok(
    match?.[1],
    `${relativePath} n'écrit plus la route de ${label} que ce contrôle vérifie : `
    + 'la résoudre depuis le service, jamais la recopier ici'
  )
  return match[1]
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
    const schemas = document.components?.schemas ?? {}

    // 1. Les routes, résolues par chemin ET par verbe.
    const manualRequests = await importTsModule('app/features/manual-payments/api/manual-payment.request.ts')
    const vatRequests = await importTsModule('app/features/vat-franchise/api/vat-franchise.request.ts')

    const recordCall = manualRequests.buildRecordManualPaymentCall('00000000-0000-0000-0000-000000000000')
    assertRoute(paths, normalizeIdPath(recordCall.path), recordCall.options.method.toLowerCase(), 'manual-payment.request.ts')
    assertRoute(paths, vatRequests.buildGetVatFranchiseCall().path, 'get', 'vat-franchise.request.ts')

    const listPaymentsCall = manualRequests.buildListAppointmentPaymentsCall('00000000-0000-0000-0000-000000000000')
    assertRoute(paths, normalizeIdPath(listPaymentsCall.path), listPaymentsCall.options.method.toLowerCase(), 'manual-payment.request.ts')
    const cancelCall = manualRequests.buildCancelManualPaymentCall('00000000-0000-0000-0000-000000000000')
    assertRoute(paths, normalizeIdPath(cancelCall.path), cancelCall.options.method.toLowerCase(), 'manual-payment.request.ts')
    const programPaymentCall = manualRequests.buildRecordManualProgramPaymentCall()
    assertRoute(paths, normalizeIdPath(programPaymentCall.path), programPaymentCall.options.method.toLowerCase(), 'manual-payment.request.ts')

    // Les deux listes que la fiche cliente charge pour proposer l'action : leurs
    // routes sont LUES dans les services, pas recopiées ici.
    const programsRoute = await routeFromService(
      PROGRAMS_SERVICE,
      /apiFetch<ProgramListResponse>\(\s*'(\/provider\/programs)'\s*,\s*\{\s*method:\s*'GET'/,
      'listMyPrograms'
    )
    assertRoute(paths, programsRoute, 'get', PROGRAMS_SERVICE)

    const clientPaymentsRoute = (await routeFromService(
      CLIENT_PAYMENTS_SERVICE,
      /const url = `(\/provider\/clients\/\$\{[A-Za-z0-9_]+\}\/payments)/,
      'getProviderClientPayments'
    )).replace(/\$\{([A-Za-z0-9_]+)\}/g, '{$1}')
    assertRoute(paths, clientPaymentsRoute, 'get', CLIENT_PAYMENTS_SERVICE)

    // `GET /provider/pricing/consultations` n'a pas de builder dans cette
    // feature : le tarif pré-rempli vient de `useProviderCalendar`, qui appelle
    // `listMyConsultationPricePlans`. On résout la route depuis ce consommateur.
    const pricingSource = await readFile(path.join(root, PRICING_SERVICE), 'utf8')
    assert.ok(
      /apiFetch<[^>]*>\(\s*'\/provider\/pricing\/consultations'\s*,\s*\{[^}]*method:\s*'GET'/.test(pricingSource),
      `${PRICING_SERVICE} n'appelle plus GET /provider/pricing/consultations : le tarif pré-rempli du formulaire n'a plus de source`
    )
    assertRoute(paths, '/provider/pricing/consultations', 'get', 'provider-consultation-pricing.service.ts')

    // 2. Aucun autre chemin `/provider/...` codé en dur dans la feature.
    const declared = new Set([
      normalizeIdPath(recordCall.path),
      normalizeIdPath(listPaymentsCall.path),
      normalizeIdPath(cancelCall.path),
      normalizeIdPath(programPaymentCall.path)
    ])
    for (const literal of await providerPathsIn(path.join(root, 'app/features/manual-payments'))) {
      const normalized = normalizeIdPath(literal)
      assert.ok(
        declared.has(normalized),
        `Le chemin ${literal} est écrit dans la feature manual-payments mais aucun builder ne l'appelle`
      )
      assert.ok(paths[normalized], `Le chemin ${literal} est écrit dans la feature manual-payments mais absent d'openapi.yaml`)
    }

    // 3. Les champs ÉCRITS et LUS, dérivés de leurs types (pas recopiés ici).
    const requestSchema = schemas.RecordManualConsultationPaymentDto
    assert.ok(requestSchema?.properties, 'RecordManualConsultationPaymentDto absent du contrat API')
    const requestMembers = await typeMembers(REQUEST_CONTRACT, 'RecordManualPaymentRequest')
    for (const member of requestMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(requestSchema.properties, member),
        `RecordManualPaymentRequest.${member} est envoyé par le web, absent du DTO API`
      )
      const required = (requestSchema.required ?? []).includes(member)
      if (!required) {
        assert.equal(
          requestSchema.properties[member].nullable,
          true,
          `${member} est facultatif côté API mais pas nullable : le web envoie \`null\`, jamais \`''\``
        )
      }
    }
    for (const required of requestSchema.required ?? []) {
      assert.ok(
        requestMembers.includes(required),
        `RecordManualConsultationPaymentDto exige \`${required}\`, que RecordManualPaymentRequest n'envoie pas`
      )
    }

    const responseSchema = schemas.RecordManualConsultationPaymentResponseDto
    assert.ok(responseSchema?.properties, 'RecordManualConsultationPaymentResponseDto absent du contrat API')
    const responseMembers = await typeMembers(REQUEST_CONTRACT, 'RecordManualPaymentResponse')
    for (const member of responseMembers) {
      assert.ok(
        (responseSchema.required ?? []).includes(member),
        `RecordManualPaymentResponse.${member} est lu par le web mais n'est pas requis au contrat (absent → \`undefined\` en silence)`
      )
    }

    // 3bis. Paiement manuel d'un programme (`phs-5-web`) : les mêmes contrôles
    // de champs, contre `RecordManualProgramPaymentDto` et sa réponse. Sans
    // eux, renommer `clientProfileId` ou `programSubscriptionId` laissait le
    // contrôle vert et l'écran en 422 / `undefined`.
    const programRequestSchema = schemas.RecordManualProgramPaymentDto
    assert.ok(programRequestSchema?.properties, 'RecordManualProgramPaymentDto absent du contrat API')
    const programRequestMembers = await typeMembers(REQUEST_CONTRACT, 'RecordManualProgramPaymentRequest')
    for (const member of programRequestMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(programRequestSchema.properties, member),
        `RecordManualProgramPaymentRequest.${member} est envoyé par le web, absent du DTO API`
      )
      const required = (programRequestSchema.required ?? []).includes(member)
      if (!required) {
        assert.equal(
          programRequestSchema.properties[member].nullable,
          true,
          `${member} est facultatif côté API mais pas nullable : le web envoie \`null\`, jamais \`''\``
        )
      }
    }
    for (const required of programRequestSchema.required ?? []) {
      assert.ok(
        programRequestMembers.includes(required),
        `RecordManualProgramPaymentDto exige \`${required}\`, que RecordManualProgramPaymentRequest n'envoie pas`
      )
    }

    const programResponseSchema = schemas.RecordManualProgramPaymentResponseDto
    assert.ok(programResponseSchema?.properties, 'RecordManualProgramPaymentResponseDto absent du contrat API')
    const programResponseMembers = await typeMembers(REQUEST_CONTRACT, 'RecordManualProgramPaymentResponse')
    for (const member of programResponseMembers) {
      assert.ok(
        (programResponseSchema.required ?? []).includes(member),
        `RecordManualProgramPaymentResponse.${member} est lu par le web mais n'est pas requis au contrat (absent → \`undefined\` en silence)`
      )
    }
    for (const required of programResponseSchema.required ?? []) {
      assert.ok(
        programResponseMembers.includes(required),
        `RecordManualProgramPaymentResponseDto renvoie \`${required}\`, que RecordManualProgramPaymentResponse ne lit pas`
      )
    }

    // 4. Les libellés de mode couvrent exactement l'énumération du DTO.
    const contractModule = await importTsModule(REQUEST_CONTRACT)
    const labelledMethods = Object.keys(contractModule.MANUAL_PAYMENT_METHOD_LABELS ?? {}).sort()
    const apiMethods = [...(requestSchema.properties.method?.enum ?? [])].sort()
    assert.deepEqual(
      labelledMethods,
      apiMethods,
      'MANUAL_PAYMENT_METHOD_LABELS ne couvre pas exactement l’énumération `method` du DTO'
    )

    // 5. Chaque code d'erreur nommé traduit par la machine existe côté API.
    const codes = await handledErrorCodes()
    assert.ok(codes.length >= 6, 'trop peu de codes d’erreur nommés trouvés dans la machine — le contrôle ne prouverait rien')
    const api = await apiSources(path.join(contract.root, 'src'))
    for (const code of codes) {
      assert.ok(
        api.includes(`'${code}'`) || api.includes(`"${code}"`),
        `Le web traduit le code ${code}, absent des sources de l'API (renommé ?)`
      )
    }

    // 6. Lecture des paiements d'une séance : champs lus vs contrat.
    const listResponseSchema = schemas.ListAppointmentPaymentsResponseDto
    assert.ok(listResponseSchema?.properties, 'ListAppointmentPaymentsResponseDto absent du contrat API')
    assert.ok((listResponseSchema.required ?? []).includes('payments'), 'payments non requis au contrat')
    const itemSchema = schemas.AppointmentPaymentItemDto
    assert.ok(itemSchema?.properties, 'AppointmentPaymentItemDto absent du contrat API')
    const itemMembers = await typeMembers(REQUEST_CONTRACT, 'AppointmentPaymentItem')
    for (const member of itemMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(itemSchema.properties, member),
        `AppointmentPaymentItem.${member} est lu par le web, absent du DTO API`
      )
    }
    for (const required of itemSchema.required ?? []) {
      assert.ok(
        itemMembers.includes(required),
        `AppointmentPaymentItemDto exige le champ ${required}, qu'AppointmentPaymentItem ne lit pas`
      )
    }
    // `cancelledAt` est lu par le web et doit exister au contrat (mention « Annulé »).
    assert.ok(Object.prototype.hasOwnProperty.call(itemSchema.properties, 'cancelledAt'),
      'cancelledAt absent du DTO API — la mention « Annulé » ne peut pas être affichée')

    // Les VALEURS sur lesquelles le web branche : renommer `manual` côté API
    // retirerait le bouton « Annuler le paiement » partout, sans qu'aucun champ
    // ne change.
    const sourceLiterals = await typeLiterals(REQUEST_CONTRACT, 'AppointmentPaymentSource')
    const apiSourceEnum = itemSchema.properties.source?.enum ?? []
    for (const value of sourceLiterals) {
      assert.ok(
        apiSourceEnum.includes(value),
        `AppointmentPaymentSource « ${value} » (branchement du bouton d'annulation) absent de l'énumération \`source\` du DTO`
      )
    }
    for (const value of apiSourceEnum) {
      assert.ok(
        sourceLiterals.includes(value),
        `source « ${value} » du DTO n'est couverte par AppointmentPaymentSource`
      )
    }

    // `status` décide de la mention « En attente » / « Échoué » : l'union du web
    // doit être exactement celle du DTO.
    const statusLiterals = await propertyLiterals(REQUEST_CONTRACT, 'AppointmentPaymentItem', 'status')
    const apiStatusEnum = itemSchema.properties.status?.enum ?? []
    for (const value of statusLiterals) {
      assert.ok(
        apiStatusEnum.includes(value),
        `AppointmentPaymentItem.status « ${value} » absent de l'énumération du DTO`
      )
    }
    for (const value of apiStatusEnum) {
      assert.ok(
        statusLiterals.includes(value),
        `status « ${value} » du DTO n'est couverte par AppointmentPaymentItem.status`
      )
    }

    // 7. Annulation : requête (reason) et réponse (paymentId, cancelledAt).
    const cancelRequestSchema = schemas.CancelManualPaymentDto
    assert.ok(cancelRequestSchema?.properties, 'CancelManualPaymentDto absent du contrat API')
    const cancelRequestMembers = await typeMembers(REQUEST_CONTRACT, 'CancelManualPaymentRequest')
    for (const member of cancelRequestMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(cancelRequestSchema.properties, member),
        `CancelManualPaymentRequest.${member} est envoyé par le web, absent du DTO API`
      )
    }
    for (const required of cancelRequestSchema.required ?? []) {
      assert.ok(
        cancelRequestMembers.includes(required),
        `CancelManualPaymentDto exige le champ ${required}, que CancelManualPaymentRequest n'envoie pas`
      )
    }
    // `reason` est requis côté API : le web doit l'envoyer, borné à la même
    // longueur que sa constante (une borne divergente refuserait en 422
    // `VALIDATION_ERROR` une saisie que le formulaire laisse passer).
    assert.ok(cancelRequestMembers.includes('reason'), 'reason absent de CancelManualPaymentRequest')
    assert.equal(
      cancelRequestSchema.properties.reason?.maxLength,
      contractModule.CANCEL_PAYMENT_REASON_MAX_LENGTH,
      'la borne du motif côté web (CANCEL_PAYMENT_REASON_MAX_LENGTH) diffère de CancelManualPaymentDto.reason.maxLength'
    )

    const cancelResponseSchema = schemas.CancelManualPaymentResponseDto
    assert.ok(cancelResponseSchema?.properties, 'CancelManualPaymentResponseDto absent du contrat API')
    const cancelResponseMembers = await typeMembers(REQUEST_CONTRACT, 'CancelManualPaymentResponse')
    for (const member of cancelResponseMembers) {
      assert.ok(
        (cancelResponseSchema.required ?? []).includes(member),
        `CancelManualPaymentResponse.${member} est lu par le web mais n'est pas requis au contrat`
      )
    }
    assert.ok(Object.prototype.hasOwnProperty.call(cancelResponseSchema.properties, 'cancelledAt'),
      'cancelledAt absent de la reponse annulation')

    // 8. GET /provider/payments : la route est résolue DEPUIS le web (chemin et
    // verbe exportés par le module de requête), pas recopiée ici.
    const paymentsQuery = await importTsModule(PROVIDER_PAYMENTS_QUERY)
    assert.equal(
      paymentsQuery.PROVIDER_PAYMENTS_METHOD,
      'GET',
      'la liste des paiements praticienne n appelle plus GET'
    )
    const providerPaymentsRoute = normalizeIdPath(paymentsQuery.PROVIDER_PAYMENTS_PATH)
    assertRoute(paths, providerPaymentsRoute, 'get', PROVIDER_PAYMENTS_QUERY)
    const providerPaymentsPath = paths[providerPaymentsRoute]
    const sourceParam = (providerPaymentsPath.get.parameters ?? []).find(p => p.name === 'source' && p.in === 'query')
    assert.ok(sourceParam, 'le paramètre de requête `source` est absent de GET /provider/payments')
    const sourceEnum = [...(sourceParam.schema?.enum ?? [])].sort()
    assert.deepEqual(
      sourceEnum,
      ['manual', 'stripe'],
      'l\'énumération `source` de GET /provider/payments a changé'
    )

    // Ce que le filtre envoie RÉELLEMENT : le builder est exécuté, pas lu.
    // « Toutes » omet le paramètre (jamais `source=all`, absent de l'énumération).
    assert.deepEqual(
      paymentsQuery.buildListProviderPaymentsQuery({ limit: 20, source: null }),
      { limit: 20 },
      '« Toutes » doit omettre le paramètre `source`'
    )
    assert.ok(
      !('source' in paymentsQuery.buildListProviderPaymentsQuery({ limit: 20, source: null })),
      'la clé `source` est présente alors que le filtre vaut « Toutes »'
    )
    for (const value of sourceEnum) {
      assert.equal(
        paymentsQuery.buildListProviderPaymentsQuery({ limit: 20, source: value }).source,
        value,
        `le filtre « ${value} » n'est pas transmis tel quel au paramètre \`source\``
      )
    }
    // Le service passe par ce builder : le contrôle porte donc sur la requête envoyée.
    const providerPaymentsService = await readFile(
      path.join(root, 'app/features/payments/services/provider-payments.service.ts'),
      'utf8'
    )
    assert.ok(
      providerPaymentsService.includes('buildListProviderPaymentsQuery(')
      && providerPaymentsService.includes('PROVIDER_PAYMENTS_PATH'),
      'provider-payments.service.ts ne construit plus sa requête avec le builder vérifié ici'
    )

    // 9. Lecture de la liste des paiements praticienne : champs lus vs contrat.
    const providerItemSchema = schemas.ProviderPaymentListItemDto
    assert.ok(providerItemSchema?.properties, 'ProviderPaymentListItemDto absent du contrat API')
    const providerItemMembers = await typeMembers(PROVIDER_PAYMENTS_CONTRACT, 'ProviderPaymentListItem')
    for (const member of providerItemMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(providerItemSchema.properties, member),
        `ProviderPaymentListItem.${member} est lu par le web, absent du DTO API`
      )
    }
    for (const required of providerItemSchema.required ?? []) {
      assert.ok(
        providerItemMembers.includes(required),
        `ProviderPaymentListItemDto exige le champ ${required}, que ProviderPaymentListItem ne lit pas`
      )
    }
    // Champs critiques pour cette story.
    for (const field of ['source', 'method', 'receivedAt', 'cancelledAt', 'netAmountCents']) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(providerItemSchema.properties, field),
        `${field} absent de ProviderPaymentListItemDto`
      )
    }

    // Littéraux `source` du web vs énumération API.
    // On dérive les littéraux depuis le type alias exporté `PaymentSource`.
    const webSourceValues = await typeLiterals(PROVIDER_PAYMENTS_CONTRACT, 'PaymentSource')
    const apiProviderSourceEnum = providerItemSchema.properties.source?.enum ?? []
    for (const value of webSourceValues) {
      assert.ok(apiProviderSourceEnum.includes(value), `PaymentSource « ${value} » absent de l'énumération source du DTO`)
    }
    for (const value of apiProviderSourceEnum) {
      assert.ok(webSourceValues.includes(value), `source « ${value} » du DTO non couverte par PaymentSource`)
    }

    // Littéraux `method` du web vs énumération API. Le web n'a qu'une table de
    // libellés (`phs-3-web`) : c'est elle qui doit couvrir l'énumération.
    const webMethodValues = Object.keys(contractModule.MANUAL_PAYMENT_METHOD_LABELS ?? {}).sort()
    const apiMethodEnum = [...(providerItemSchema.properties.method?.enum ?? [])].sort()
    assert.deepEqual(
      webMethodValues,
      apiMethodEnum,
      'MANUAL_PAYMENT_METHOD_LABELS ne couvre pas exactement l’énumération `method` du paiement praticienne'
    )

    // 9bis. La fiche cliente EST le consommateur de `PaymentLine` : les champs
    // qu'il lit pour le mode et la mention « Annulé » sont ceux de
    // `ProviderClientPaymentHistoryItemDto`. Sans ce croisement, renommer
    // `cancelledAt` côté API vide l'affichage sans qu'aucun gate ne rougisse.
    const clientPaymentSchema = schemas.ProviderClientPaymentHistoryItemDto
    assert.ok(clientPaymentSchema?.properties, 'ProviderClientPaymentHistoryItemDto absent du contrat API')
    const clientPaymentMembers = await typeMembers(CLIENTS_CONTRACT, 'ProviderClientPaymentItem')
    for (const member of clientPaymentMembers) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(clientPaymentSchema.properties, member),
        `ProviderClientPaymentItem.${member} est lu par le web, absent du DTO API`
      )
    }
    for (const required of clientPaymentSchema.required ?? []) {
      assert.ok(
        clientPaymentMembers.includes(required),
        `ProviderClientPaymentHistoryItemDto exige le champ ${required}, que ProviderClientPaymentItem ne lit pas`
      )
    }
    for (const field of ['source', 'method', 'receivedAt', 'cancelledAt']) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(clientPaymentSchema.properties, field),
        `${field} absent de ProviderClientPaymentHistoryItemDto — PaymentLine ne peut pas l'afficher`
      )
    }
    const clientMethodEnum = [...(clientPaymentSchema.properties.method?.enum ?? [])].sort()
    assert.deepEqual(
      clientMethodEnum,
      apiMethodEnum,
      'l’énumération `method` de la fiche cliente diffère de celle des paiements praticienne'
    )

    // 10. Admin analytics : revenueStripe / revenueManual présents et requis.
    for (const schemaName of ['AdminAnalyticsKpisDto', 'TopProviderDto', 'TenantStatDto']) {
      const schema = schemas[schemaName]
      assert.ok(schema?.properties, `${schemaName} absent du contrat API`)
      for (const field of ['revenueStripe', 'revenueManual']) {
        assert.ok(
          Object.prototype.hasOwnProperty.call(schema.properties, field),
          `${field} absent de ${schemaName}`
        )
        assert.ok(
          (schema.required ?? []).includes(field),
          `${field} doit être requis dans ${schemaName}`
        )
      }
    }

    // Le panneau admin doit référencer les deux volumes — séparément.
    const adminPanelSource = await readFile(path.join(root, ADMIN_ANALYTICS_PANEL), 'utf8')
    assert.ok(
      adminPanelSource.includes('revenueStripe'),
      'AdminAnalyticsPanel ne référence pas revenueStripe'
    )
    assert.ok(
      adminPanelSource.includes('revenueManual'),
      'AdminAnalyticsPanel ne référence pas revenueManual'
    )
    assert.ok(
      /label="Revenus Stripe"[\s\S]{0,120}?revenueStripe/.test(adminPanelSource)
      && /label="Revenus hors Stripe"[\s\S]{0,120}?revenueManual/.test(adminPanelSource),
      'les deux volumes admin ne sont plus affichés séparément, chacun sous son libellé'
    )

    console.log('contract:check: manual-payments — OK')
  } catch (error) {
    console.error(`contract:check: manual-payments — ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
