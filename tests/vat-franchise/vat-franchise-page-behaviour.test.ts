/**
 * `phs-1-web` (CAP-7) — la page « Paramètres de paiement » **montée et pilotée**.
 *
 * Le task de dispatch exige que la page soit montée et le comportement exercé
 * (`AGENTS.md` §11.6 : une assertion de source ne prouve pas un comportement).
 * Les tests de `payments-page-wiring.test.ts` ne lisent que le fichier : ils
 * restent comme garde de forme, jamais comme preuve. Ici :
 *
 *  - le vrai SFC est monté (`renderSfc`), les vrais `onMounted` enregistrés par
 *    la page sont invoqués (le harnais rend en SSR, où Vue ne les exécute pas —
 *    `vue` est donc remplacé par le vrai module dont seul `onMounted` est
 *    intercepté) ;
 *  - `update:modelValue` est ÉMIS sur le VNode `UCheckbox` rendu (`fire`), donc
 *    le câblage `@update:model-value` → `onToggle` → service est exécuté ;
 *  - l'état affiché est relu en re-rendant la fonction `render` de la page avec
 *    l'état courant : c'est ce qui prouve que la case ET la date viennent de la
 *    réponse du POST, pas d'une valeur optimiste.
 *
 * Mutations tuées par ce fichier (vérifiées par retrait, puis restauration) :
 *  - retirer `declare:` du service → « déclarer » n'appelle plus rien ;
 *  - retirer la relecture de `response.declaredAt` → la date reste celle d'avant ;
 *  - retirer le rollback de `declaredAt` → la date survit à un 409 de retrait ;
 *  - retirer la garde `saving` → le second toggle produit un second appel ;
 *  - retirer `stateLoaded` du `v-if` de la carte → le 409/404 escamote la carte ;
 *  - retirer `Europe/Paris` du formateur → le 23:30Z s'affiche la veille en UTC.
 */
import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import { renderToString } from '@vue/server-renderer'
import * as Vue from 'vue'

import { ApiFetchError, isErrorResponse } from '../../app/services/api/api-error'
import { renderSfc } from '../helpers/render-sfc'
import { collect, fire } from '../helpers/sfc-vnode-harness'

const PAGE = 'app/pages/provider/settings/payments.vue'
const SERVICE = path.resolve(process.cwd(), 'app/features/vat-franchise/services/vat-franchise.service.ts')
const API_ERROR = path.resolve(process.cwd(), 'app/services/api/api-error.ts')

interface State {
  active: boolean
  declaredAt: string | null
}

type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

/** Stub qui HONORE `update:modelValue` : il expose le listener au harnais. */
const UCheckbox = {
  name: 'UCheckbox',
  props: ['modelValue', 'disabled', 'label', 'onUpdate:modelValue'],
  setup: (props: Record<string, unknown>) => () =>
    Vue.h('div', {
      'data-component': 'UCheckbox',
      'data-checked': props.modelValue === true ? 'true' : 'false',
      'data-disabled': String(props.disabled ?? false)
    }, [Vue.h('span', { 'data-label': '' }, String(props.label ?? ''))])
}

const UCard = {
  name: 'UCard',
  props: [],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-component': 'UCard' }, slots.default?.() ?? [])
}

/** Le bouton de `DsErrorState` : son `onClick` déclenche l'émission `retry`. */
const UButton = {
  name: 'UButton',
  props: ['label', 'onClick', 'disabled', 'loading'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('button', {
      'data-component': 'UButton',
      'onClick': props.onClick as (() => void) | undefined
    }, slots.default?.() ?? [])
}

const STUBS = { UCard, UCheckbox, UButton }

/** Les réfs que le `<script setup>` expose, dépliées (`proxyRefs`). */
interface PageState {
  loading: boolean
  saving: boolean
  errorMessage: string | null
  active: boolean
  declaredAt: string | null
  stateLoaded: boolean
}

/** L'instance du SFC rendu, réduite à ce dont le test a besoin. */
interface SfcInstance {
  render: (...args: unknown[]) => Vue.VNode
  proxy: unknown
  props: Record<string, unknown>
  setupState: PageState
  data: Record<string, unknown>
  ctx: Record<string, unknown>
}

interface Mounted {
  /** HTML du premier rendu (état initial : lecture en cours). */
  html: string
  /** Vue courante : re-rend le SFC avec l'état des refs à cet instant. */
  view: () => Promise<string>
  /** Invoque les `onMounted` que la page a réellement enregistrés. */
  mount: () => Promise<void>
  /** Clique le bouton « Réessayer » rendu par `DsErrorState`. */
  retry: () => Promise<void>
  /** VNode `UCheckbox` de l'état courant (re-rendu à l'appel). */
  checkbox: () => Promise<Vue.VNode>
  /** Réfs exposées par le `<script setup>` (proxyRefs : valeurs dépliées). */
  page: PageState
  notices: Array<{ title?: string, color?: string }>
  calls: { get: number, declare: number, revoke: number }
  service: {
    getVatFranchise: () => Promise<State>
    declareVatFranchise: () => Promise<State>
    revokeVatFranchise: () => Promise<State>
  }
}

interface ServiceBehaviour {
  get?: () => Promise<State>
  declare?: () => Promise<State>
  revoke?: () => Promise<State>
}

/** Laisse les promesses déjà résolues se dérouler. */
async function flush(): Promise<void> {
  await new Promise<void>(resolve => setTimeout(resolve, 0))
}

async function mountPage(behaviour: ServiceBehaviour = {}): Promise<Mounted> {
  const calls = { get: 0, declare: 0, revoke: 0 }
  const notices: Array<{ title?: string, color?: string }> = []
  const mountedHooks: Array<() => unknown> = []

  const service = {
    getVatFranchise: async () => {
      calls.get += 1
      return await (behaviour.get ?? (async () => ({ active: false, declaredAt: null })))()
    },
    declareVatFranchise: async () => {
      calls.declare += 1
      return await (behaviour.declare ?? (async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })))()
    },
    revokeVatFranchise: async () => {
      calls.revoke += 1
      return await (behaviour.revoke ?? (async () => ({ active: false, declaredAt: null })))()
    }
  }

  let instance: SfcInstance | undefined

  const html = await renderSfc(PAGE, {
    globals: {
      definePageMeta: () => {},
      useToast: () => ({ add: (notice: { title?: string, color?: string }) => notices.push(notice) })
    },
    // `vue` réel, `onMounted` capturé : le rendu SSR ne les exécute pas, la page
    // les enregistre pour de vrai. `api-error` est la MÊME classe que celle du
    // test : sans cela le harnais en charge une seconde copie et
    // `instanceof ApiFetchError` échoue (deux instances de module).
    mocks: {
      vue: { ...Vue, onMounted: (hook: () => unknown) => { mountedHooks.push(hook) } },
      [API_ERROR]: { ApiFetchError, isErrorResponse },
      [SERVICE]: service
    },
    stubs: STUBS,
    inspect: (mounted) => {
      instance = mounted as unknown as SfcInstance
    }
  })

  const current = (): SfcInstance => {
    if (!instance) throw new Error('instance SFC absente')
    return instance
  }

  /**
   * Re-rend la page depuis son état courant.
   *
   * La fonction `render` de la page est rappelée **dans le rendu d'une racine
   * d'application** qui porte les stubs : c'est ce qui donne à
   * `resolveComponent` l'instance courante et le `appContext` nécessaires.
   * Appelée seule, `resolveComponent` rend les noms bruts (`<UCheckbox>`) et
   * toute assertion de rendu porterait sur du markup mort.
   */
  async function renderNow(): Promise<{ html: string, all: Vue.VNode[] }> {
    const self = current()
    let tree: Vue.VNode | undefined
    const render = self.render
    const app = Vue.createSSRApp(Vue.defineComponent({
      render: () => (tree = render.call(
        self.proxy,
        self.proxy,
        [],
        self.props,
        self.setupState,
        self.data,
        self.ctx
      ))
    }))
    app.component('UIcon', {
      name: 'UIcon',
      props: ['name', 'class'],
      setup: () => () => Vue.h('i', { 'data-stub': 'UIcon' })
    })
    for (const [name, stub] of Object.entries(STUBS)) app.component(name, stub as Vue.Component)
    const renderedHtml = await renderToString(app)
    return { html: renderedHtml, all: collect(tree) }
  }

  function findOne(all: Vue.VNode[], type: unknown): Vue.VNode {
    const found = all.filter(vnode => vnode.type === type)
    assert.equal(found.length, 1, 'un seul composant de ce type attendu dans le rendu')
    return found[0] as Vue.VNode
  }

  return {
    html,
    notices,
    calls,
    service,
    get page() { return current().setupState },
    async view() { return (await renderNow()).html },
    async mount() {
      assert.equal(mountedHooks.length, 1, 'la page doit enregistrer son chargement au montage')
      mountedHooks[0]!()
      await flush()
    },
    async checkbox() {
      const { all } = await renderNow()
      return findOne(all, UCheckbox)
    },
    async retry() {
      const { all } = await renderNow()
      const button = all
        .filter(vnode => vnode.type === UButton)
        .find(vnode => typeof (vnode.props ?? {}).onClick === 'function')
      assert.ok(button, 'bouton « Réessayer » attendu')
      const click = (button?.props ?? {}).onClick as () => unknown
      await click()
      await flush()
    }
  }
}

/**
 * Émet `update:modelValue` sur la case rendue — le chemin réel du template
 * (`@update:model-value="onToggle"`).
 *
 * Volontairement **non async** : la case est rendue avant (`page.checkbox()`),
 * puis l'émission part de façon synchrone et la promesse du handler est rendue
 * telle quelle. Une fonction `async` enchaînerait cette promesse, et un test ne
 * pourrait plus observer `saving` pendant la requête.
 */
function emitToggle(checkbox: Vue.VNode, value: boolean): Promise<void> {
  return fire(checkbox, 'onUpdate:modelValue', value) as Promise<void>
}

function namedError(statusCode: number, code: string): ApiFetchError {
  return new ApiFetchError({ statusCode, code, message: 'API message in English' })
}

describe('phs-1-web — page Paramètres de paiement, montée et pilotée', () => {
  test('au montage la page lit l’état et ne montre aucune case avant de le connaître', async () => {
    const page = await mountPage()

    // Premier rendu (lecture en cours) : le titre et l'engagement sont là, mais
    // aucune case — une case décochée affirmerait « pas de déclaration ».
    assert.match(page.html, /Franchise en base de TVA/)
    assert.match(page.html, /Cette déclaration vous engage ; Keova ne la vérifie pas\./)
    assert.match(page.html, /Chargement de votre déclaration…/)
    assert.equal(/data-component="UCheckbox"/.test(page.html), false)

    await page.mount()

    assert.equal(page.calls.get, 1, 'le montage déclenche une lecture')
    assert.equal(page.page.loading, false)
    assert.equal(page.page.stateLoaded, true)
    const rendered = await page.view()
    assert.match(rendered, /data-checked="false"/)
    assert.match(rendered, /data-disabled="false"/)
    assert.equal(/Chargement de votre déclaration…/.test(rendered), false)
  })

  test('la case est décrite par le texte d’engagement rendu à côté', async () => {
    const page = await mountPage()
    await page.mount()

    const html = await page.view()
    assert.match(html, /id="vat-franchise-notice"/)
    assert.match(html, /aria-describedby="vat-franchise-notice"/)
  })

  test('déclarer : le toggle émet, appelle le service, et l’état + la date viennent de la RÉPONSE', { timeout: 5000 }, async () => {
    let release!: (value: State) => void
    const pending = new Promise<State>((resolve) => {
      release = resolve
    })
    const page = await mountPage({ declare: async () => await pending })
    await page.mount()

    // `toggle` invoque le listener `update:modelValue` du VNode `UCheckbox`
    // rendu : s'il manquait, `fire` lèverait « Handler absent du VNode ».
    const toggling = emitToggle(await page.checkbox(), true)

    // Pendant la requête : `saving` posé, case désactivée, aucune date inventée.
    assert.equal(page.page.saving, true)
    const during = await page.view()
    assert.match(during, /data-disabled="true"/)

    release({ active: true, declaredAt: '2026-11-28T23:30:00.000Z' })
    await toggling

    assert.equal(page.calls.declare, 1, 'la déclaration appelle declareVatFranchise')
    assert.equal(page.calls.revoke, 0)
    assert.equal(page.page.active, true)
    assert.equal(page.page.declaredAt, '2026-11-28T23:30:00.000Z', 'la date vient de la réponse')
    assert.equal(page.page.saving, false)

    // Le 28/11 à 23:30 UTC est le 29/11 en France : la date affichée est la date
    // civile française, pas celle d'un poste en UTC.
    const after = await page.view()
    assert.match(after, /data-checked="true"/)
    assert.match(after, /Déclaration active depuis le 29\s*novembre\s*2026\./)
  })

  test('la date affichée ne dépend pas du fuseau du poste (23:30Z un 28/11)', async () => {
    const page = await mountPage({
      get: async () => ({ active: true, declaredAt: '2026-11-27T23:30:00.000Z' })
    })
    await page.mount()

    const html = await page.view()
    assert.match(html, /Déclaration active depuis le 28\s*novembre\s*2026\./)
    assert.equal(/27\s*novembre\s*2026/.test(html), false, 'un poste en UTC afficherait la veille')
  })

  test('retirer : le toggle décoché appelle revoke et efface la date depuis la réponse', async () => {
    const page = await mountPage({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })
    })
    await page.mount()
    assert.match(await page.view(), /data-testid="vat-declared-at"/)

    await emitToggle(await page.checkbox(), false)

    assert.equal(page.calls.revoke, 1)
    assert.equal(page.calls.declare, 0)
    assert.equal(page.page.active, false)
    assert.equal(page.page.declaredAt, null, 'la date est effacée depuis la réponse')
    const after = await page.view()
    assert.match(after, /data-checked="false"/)
    assert.equal(/data-testid="vat-declared-at"/.test(after), false)
  })

  test('un second toggle pendant `saving` est refusé : un seul appel réseau', { timeout: 5000 }, async () => {
    // Une seule promesse pour toutes les déclarations : si la garde tombe, les
    // deux appels se résolvent ensemble et le test échoue sur le compte, au lieu
    // de rester suspendu sur une promesse que personne ne libère.
    let release!: (value: State) => void
    const pending = new Promise<State>((resolve) => {
      release = resolve
    })
    const page = await mountPage({ declare: async () => await pending })
    await page.mount()

    const box = await page.checkbox()
    const first = emitToggle(box, true)
    // Rendue une seule fois : l'émission suivante part pendant `saving`.
    const second = emitToggle(box, false)
    const third = emitToggle(box, true)
    release({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' })
    await Promise.all([first, second, third])

    assert.equal(page.calls.declare, 1, 'le double clic ne produit qu’une déclaration')
    assert.equal(page.calls.revoke, 0)
    assert.equal(page.page.active, true)
  })

  test('409 « déjà déclarée » : rollback, message français dédié, et la carte reste', async () => {
    const page = await mountPage({
      declare: async () => {
        throw namedError(409, 'VAT_FRANCHISE_ALREADY_DECLARED')
      }
    })
    await page.mount()

    await emitToggle(await page.checkbox(), true)

    assert.equal(page.page.active, false, 'l’état optimiste est annulé')
    assert.equal(page.page.saving, false)
    const html = await page.view()
    assert.match(html, /Vous avez déjà déclaré être en franchise en base de TVA\./)
    // La surface survit : la carte et la case restent rendues sous le message.
    assert.match(html, /data-component="UCard"/)
    assert.match(html, /data-component="UCheckbox"/)
    assert.equal(/already|not\s*found|forbidden|unauthorized/i.test(html), false, 'aucun anglais de l’API')
    assert.ok(page.notices.some(notice => /déjà déclaré/.test(notice.title ?? '')))
  })

  test('409 « non déclarée » au retrait : la date déjà connue survit (rollback complet)', async () => {
    const page = await mountPage({
      get: async () => ({ active: true, declaredAt: '2026-11-28T10:00:00.000Z' }),
      revoke: async () => {
        throw namedError(409, 'VAT_FRANCHISE_NOT_DECLARED')
      }
    })
    await page.mount()

    await emitToggle(await page.checkbox(), false)

    assert.equal(page.page.active, true)
    assert.equal(page.page.declaredAt, '2026-11-28T10:00:00.000Z', 'la date doit revenir avec le booléen')
    const html = await page.view()
    assert.match(html, /Aucune déclaration de franchise en base de TVA n’est active\./)
    assert.match(html, /Déclaration active depuis le 28\s*novembre\s*2026\./)
    assert.match(html, /data-component="UCheckbox"/)
  })

  test('404 « profil introuvable » : message dédié, pas l’anglais de l’API', async () => {
    const page = await mountPage({
      declare: async () => {
        throw namedError(404, 'PROVIDER_PROFILE_NOT_FOUND')
      }
    })
    await page.mount()

    await emitToggle(await page.checkbox(), true)

    const html = await page.view()
    assert.match(html, /Profil praticienne introuvable\./)
    assert.equal(page.page.active, false)
    assert.equal(/not\s*found/i.test(html), false)
  })

  test('un code inconnu (403 sans code) retombe sur un message neutre français', async () => {
    const page = await mountPage({
      declare: async () => {
        throw new ApiFetchError({ statusCode: 403, code: 'UNKNOWN_ERROR', message: 'Forbidden' })
      }
    })
    await page.mount()

    await emitToggle(await page.checkbox(), true)

    const html = await page.view()
    assert.match(html, /Impossible d’enregistrer la déclaration\. Veuillez réessayer\./)
    assert.equal(/forbidden/i.test(html), false)
  })

  test('échec de lecture : la case n’est pas rendue (état inconnu) et « Réessayer » relit', async () => {
    let attempt = 0
    const page = await mountPage({
      get: async () => {
        attempt += 1
        if (attempt === 1) throw new Error('offline')
        return { active: true, declaredAt: '2026-11-28T10:00:00.000Z' }
      }
    })
    await page.mount()

    const failed = await page.view()
    assert.match(failed, /Impossible de charger l’état de la déclaration\./)
    assert.equal(/data-component="UCheckbox"/.test(failed), false, 'une case décochée mentirait sur l’état')

    await page.retry()

    assert.equal(page.calls.get, 2, '« Réessayer » relit l’état')
    const recovered = await page.view()
    assert.match(recovered, /data-component="UCheckbox"/)
    assert.match(recovered, /data-checked="true"/)
    assert.match(recovered, /Déclaration active depuis le 28\s*novembre\s*2026\./)
  })

  test('un code nommé à la LECTURE garde son message (profil manquant)', async () => {
    const page = await mountPage({
      get: async () => {
        throw namedError(404, 'PROVIDER_PROFILE_NOT_FOUND')
      }
    })
    await page.mount()

    const html = await page.view()
    assert.match(html, /Profil praticienne introuvable\./)
    assert.equal(/Impossible de charger l’état de la déclaration\./.test(html), false)
    assert.equal(/not\s*found/i.test(html), false, 'aucun anglais de l’API')
  })
})
