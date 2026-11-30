/**
 * Stubs des composants Nuxt UI partagés par les suites `manual-payments`.
 *
 * `phs-2-web` portait sa copie des stubs dans deux fichiers, et `phs-3-web` en
 * ajoutait une troisième (puis une quatrième) : `AGENTS.md` §11.6 et la revue
 * de `phs-3-web` demandent de ne pas multiplier le harnais. Les morceaux
 * génériques vivent ici ; chaque suite garde ses assertions.
 *
 * Les handlers sont INVOLVÉS par `fire` du `sfc-vnode-harness` (`vnode.props.onClick`),
 * jamais lus en regex : un stub qui ne rend pas ses slots ferait passer une
 * assertion négative sans rien prouver.
 */
import * as Vue from 'vue'

export type SlotMap = Record<string, (() => Vue.VNode[]) | undefined>

export const UButton = {
  name: 'UButton',
  props: {
    color: { type: String, default: undefined },
    variant: { type: String, default: undefined },
    size: { type: String, default: undefined },
    icon: { type: String, default: '' },
    loading: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false }
  },
  emits: ['click'],
  // Un `<button disabled>` natif ne dispatche pas `click` : le stub fait pareil,
  // sinon « bloqué pendant la requête » serait inécrivable.
  setup: (props: Record<string, unknown>, { slots, emit }: { slots: SlotMap, emit: (event: string) => void }) => () =>
    Vue.h('button', {
      'data-stub': 'UButton',
      'data-icon': String(props.icon ?? ''),
      'data-disabled': String(props.disabled ?? false),
      'disabled': Boolean(props.disabled),
      'onClick': () => { if (!props.disabled) emit('click') }
    }, slots.default?.() ?? [])
}

export const UModal = {
  name: 'UModal',
  props: ['open', 'fullscreen', 'dismissible', 'title'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UModal', 'data-open': String(props.open ?? false) }, [
      Vue.h('h2', { 'data-stub': 'UModalTitle' }, String(props.title ?? '')),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
}

export const USlideover = {
  name: 'USlideover',
  props: ['open', 'dismissible', 'title', 'ui'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'USlideover' }, [
      ...(slots.title?.() ?? []),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.default?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
}

export const UFormField = {
  name: 'UFormField',
  props: {
    label: { type: String, default: '' },
    name: { type: String, default: '' },
    error: { type: [Boolean, String], default: undefined },
    help: { type: String, default: '' },
    ui: { type: Object, default: undefined },
    // `required` est un booléen côté Nuxt UI : un attribut statique arrive en
    // chaîne vide, que seul un prop typé convertit en `true`.
    required: { type: Boolean, default: false }
  },
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', {
      'data-form-field': String(props.name ?? ''),
      'data-required': String(props.required ?? false)
    }, [
      Vue.h('label', { 'data-label': String(props.label ?? ''), 'for': String(props.name ?? '') }, String(props.label ?? '')),
      ...(slots.default?.() ?? []),
      props.error ? Vue.h('p', { 'data-field-error': '' }, String(props.error)) : null,
      props.help ? Vue.h('p', { 'data-field-help': '' }, String(props.help)) : null
    ])
}

/** `v-model` réel : le champ laisse le test saisir et lire la valeur. */
export const UTextarea = {
  name: 'UTextarea',
  props: ['modelValue', 'rows', 'disabled', 'maxlength', 'placeholder'],
  emits: ['update:modelValue'],
  setup: (props: Record<string, unknown>, { attrs, emit }: { attrs: Record<string, unknown>, emit: (event: string, value: string) => void }) => () =>
    Vue.h('textarea', {
      ...attrs,
      'data-stub': 'UTextarea',
      'value': props.modelValue ?? '',
      'maxlength': props.maxlength as number | string | undefined,
      'disabled': Boolean(props.disabled),
      'onInput': (event: Event) => emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
    })
}

export const UTooltip = {
  name: 'UTooltip',
  props: ['text'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('div', { 'data-stub': 'UTooltip' }, slots.default?.() ?? [])
}

export const UAlert = {
  name: 'UAlert',
  props: ['color', 'variant', 'title', 'description', 'icon'],
  setup: (props: Record<string, unknown>) => () =>
    Vue.h('div', { 'data-stub': 'UAlert', 'data-alert-title': String(props.title ?? '') }, String(props.description ?? ''))
}

export const UBadge = {
  name: 'UBadge',
  props: ['color', 'variant', 'size'],
  setup: (props: Record<string, unknown>, { slots }: { slots: SlotMap }) => () =>
    Vue.h('span', { 'data-stub': 'UBadge', 'data-color': String(props.color ?? '') }, slots.default?.() ?? [])
}

export const USelect = {
  name: 'USelect',
  props: ['modelValue', 'items', 'disabled'],
  emits: ['update:modelValue'],
  setup: () => () => Vue.h('div', { 'data-stub': 'USelect' })
}

export const UInput = {
  name: 'UInput',
  props: ['modelValue', 'type', 'inputmode', 'placeholder', 'disabled'],
  emits: ['update:modelValue'],
  setup: () => () => Vue.h('div', { 'data-stub': 'UInput' })
}

export const NUXT_UI_STUBS = {
  UButton,
  UModal,
  USlideover,
  UFormField,
  UTextarea,
  UTooltip,
  UAlert,
  UBadge,
  USelect,
  UInput
}
