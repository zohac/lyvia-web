/**
 * `phs-1-web` — garde statique de la page « Paramètres de paiement ».
 *
 * Ce fichier ne prouve AUCUN comportement : `AGENTS.md` §11.6 rappelle qu'une
 * assertion de source passe sur du markup mort. Le comportement de la page est
 * prouvé par `vat-franchise-page-behaviour.test.ts`, qui monte le vrai SFC,
 * invoque les `onMounted` enregistrés et ÉMET `update:modelValue` sur le VNode
 * de la case.
 *
 * Il ne reste ici que ce que ni le rendu ni les tests de service ne peuvent
 * voir :
 *  - `definePageMeta` est une macro compilée par Nuxt, absente du rendu : une
 *    page qui perd `middleware: 'auth-provider'` s'afficherait sans garde.
 *  - l'interdiction d'appeler l'API autrement que par le proxy Nitro (constatée
 *    en exécutant le service dans `vat-franchise-service.test.ts`) se
 *    contournerait par un `$fetch` écrit dans la page.
 */
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import test from 'node:test'

const PAGE = path.resolve(process.cwd(), 'app/pages/provider/settings/payments.vue')

test('la page reste derrière la garde du layout praticienne', () => {
  const source = fs.readFileSync(PAGE, 'utf-8')
  assert.match(source, /middleware:\s*'auth-provider'/)
  assert.match(source, /layout:\s*'provider'/)
})

test('la page n’appelle jamais l’API directement (proxy Nitro uniquement)', () => {
  const source = fs.readFileSync(PAGE, 'utf-8')
  assert.equal(/\bapiFetch\s*\(/.test(source), false, 'les appels passent par le service de la feature')
  assert.equal(/\$fetch\s*\(/.test(source), false, 'aucun fetch direct depuis la page')
  assert.match(source, /from '\.\.\/\.\.\/\.\.\/features\/vat-franchise\/services\/vat-franchise\.service'/)
})
