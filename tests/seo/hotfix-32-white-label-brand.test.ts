import * as assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { getDomainContext } from '../../shared/utils/domain-context'
import { resolveSiteName, stripPlatformSuffix } from '../../shared/utils/site-brand'

// hotfix-32: on a practitioner's own domain, the platform never signs the page.

const source = (...path: string[]) => {
  const file = join(process.cwd(), ...path)
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}
const siteNameOf = (host: string) => resolveSiteName(getDomainContext(host, 'keova.fr', 'keova.app'))

test('site name: Keova on every platform host', () => {
  for (const host of ['keova.fr', 'www.keova.fr', 'keova.app', 'localhost:3000']) {
    assert.equal(siteNameOf(host), 'Keova', host)
  }
})

test('site name: the domain itself on a practitioner\'s own domain', () => {
  assert.equal(siteNameOf('sophiejouan.fr'), 'sophiejouan.fr')
  assert.equal(siteNameOf('www.sophiejouan.fr'), 'sophiejouan.fr')
  assert.equal(siteNameOf('SophieJouan.fr:443'), 'sophiejouan.fr')
})

test('title: the platform signature is removed whatever the separator', () => {
  for (const separator of ['|', '-', '–', '—', '·']) {
    assert.equal(stripPlatformSuffix(`Appel découverte ${separator} Keova`), 'Appel découverte', separator)
  }
  assert.equal(
    stripPlatformSuffix('Appel découverte gratuit - Sophie Jouan | Keova'),
    'Appel découverte gratuit - Sophie Jouan'
  )
  assert.equal(stripPlatformSuffix('Appel découverte | keova '), 'Appel découverte')
})

test('title: only a trailing signature is removed', () => {
  for (const title of ['Sophie Jouan', 'Keova', 'Keova — Sophie Jouan', 'Pourquoi Keova', 'Sophie | Keovalis']) {
    assert.equal(stripPlatformSuffix(title), title)
  }
})

test('head: a plugin neutralises the title suffix and the Keova social defaults', () => {
  const plugin = source('app', 'plugins', 'white-label-head.ts')
  assert.match(plugin, /if \(!isWhiteLabel\) return/)
  assert.match(plugin, /titleTemplate: '%s'/)
  assert.match(plugin, /ogSiteName: siteName/)
  assert.match(plugin, /ogImage: null/)
})

test('head: the per-request site config carries the resolved site name', () => {
  assert.match(source('server', 'middleware', 'site-config.ts'), /name: resolveSiteName\(ctx\)/)
})

test('head: titles coming from the API are cleaned on a practitioner\'s own domain', () => {
  assert.match(source('app', 'features', 'seo', 'usePublicSeo.ts'), /stripPlatformSuffix\(response\.title\)/)
})

test('legal pages: name and description follow the tenant instead of being read once', () => {
  assert.doesNotMatch(source('app', 'features', 'seo', 'useLegalPageSeo.ts'), /Keova/)
  for (const page of ['cgu', 'confidentialite', 'mentions-legales']) {
    const src = source('app', 'pages', 'legal', `${page}.vue`)
    assert.match(src, /siteName: siteDisplayName,/, page)
    assert.match(src, /description: seoDescription,/, page)
  }
})
