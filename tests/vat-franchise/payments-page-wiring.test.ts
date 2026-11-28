import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import test from 'node:test'

const PAGE = path.resolve(process.cwd(), 'app/pages/provider/settings/payments.vue')

function readPage(): string {
  return fs.readFileSync(PAGE, 'utf-8')
}

test('payments page loads VAT state on mount', () => {
  const source = readPage()
  assert.match(source, /onMounted\(\s*\(\)\s*=>\s*\{\s*void load\(\)/)
})

test('payments page wires createVatFranchise to the service functions', () => {
  const source = readPage()
  assert.match(source, /createVatFranchise\(\{/)
  assert.match(source, /get:\s*getVatFranchise/)
  assert.match(source, /declare:\s*declareVatFranchise/)
  assert.match(source, /revoke:\s*revokeVatFranchise/)
})

test('payments page toggles through onToggle', () => {
  const source = readPage()
  assert.match(source, /@update:model-value="onToggle"/)
  assert.match(source, /await setDeclared\(value\)/)
})

test('payments page disables the checkbox while loading or saving', () => {
  const source = readPage()
  assert.match(source, /:disabled="loading \|\| saving"/)
})

test('payments page retries loading on error', () => {
  const source = readPage()
  assert.match(source, /@click="load\(\)"/)
})

test('payments page renders the declared-at date conditionally', () => {
  const source = readPage()
  assert.match(source, /v-if="active && declaredAt"/)
  assert.match(source, /data-testid="vat-declared-at"/)
  assert.match(source, /formatDate\(declaredAt\)/)
})
