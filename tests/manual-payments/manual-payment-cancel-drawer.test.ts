import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import { renderSfc } from '../helpers/render-sfc'
import { collect } from '../helpers/sfc-vnode-harness'
import { consultationAppointment } from './fixtures'

const DRAWER = 'app/components/organisms/ProviderCalendarAppointmentDrawer.vue'

const USlideover = {
  name: 'USlideover',
  props: ['open', 'dismissible', 'title', 'ui'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: Record<string, (() => Vue.VNode[]) | undefined> }) => () =>
    Vue.h('div', { 'data-stub': 'USlideover' }, [
      ...(slots.title?.() ?? []),
      ...(slots.description?.() ?? []),
      ...(slots.body?.() ?? []),
      ...(slots.default?.() ?? []),
      ...(slots.footer?.() ?? [])
    ])
}
const UButton = {
  name: 'UButton',
  props: ['color', 'variant', 'size', 'icon', 'loading', 'disabled'],
  setup: (props: Record<string, unknown>, { slots }: { slots: Record<string, (() => Vue.VNode[]) | undefined> }) => () =>
    Vue.h('button', {
      'data-stub': 'UButton',
      'data-icon': String(props.icon ?? ''),
      'data-disabled': String(props.disabled ?? false),
      'disabled': Boolean(props.disabled)
    }, slots.default?.() ?? [])
}
const UTooltip = {
  name: 'UTooltip',
  props: ['text'],
  setup: (_props: Record<string, unknown>, { slots }: { slots: Record<string, (() => Vue.VNode[]) | undefined> }) => () =>
    Vue.h('div', { 'data-stub': 'UTooltip' }, slots.default?.() ?? [])
}
const UAlert = { name: 'UAlert', props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' }) }

const STUBS = { USlideover, UButton, UTooltip, UAlert }

describe('manual-payments — tiroir : paiements et annulation', () => {
  test('affiche la mention « Annulé » pour une ligne annulée', async () => {
    const html = await renderSfc(DRAWER, {
      props: {
        open: true,
        appointment: consultationAppointment({ paymentStatus: 'paid' }),
        timeZone: 'Europe/Paris',
        payments: [
          {
            id: 'pay-1',
            source: 'manual',
            method: 'bank_transfer',
            amountCents: 6000,
            receivedAt: '2026-11-28T10:00:00.000Z',
            cancelledAt: '2026-11-29T10:00:00.000Z',
            status: 'succeeded'
          }
        ]
      },
      globals: { ...Vue, useToast: () => ({ add: () => {} }) },
      stubs: STUBS
    })
    assert.match(html, /Annulé le/)
  })

  test('propose « Annuler le paiement » pour une ligne manuelle non annulée', async () => {
    const html = await renderSfc(DRAWER, {
      props: {
        open: true,
        appointment: consultationAppointment({ paymentStatus: 'paid' }),
        timeZone: 'Europe/Paris',
        payments: [
          {
            id: 'pay-1',
            source: 'manual',
            method: 'bank_transfer',
            amountCents: 6000,
            receivedAt: '2026-11-28T10:00:00.000Z',
            cancelledAt: null,
            status: 'succeeded'
          }
        ]
      },
      globals: { ...Vue, useToast: () => ({ add: () => {} }) },
      stubs: STUBS
    })
    assert.match(html, /Annuler le paiement/)
  })

  test('aucun bouton « Annuler le paiement » pour une ligne Stripe', async () => {
    const html = await renderSfc(DRAWER, {
      props: {
        open: true,
        appointment: consultationAppointment({ paymentStatus: 'paid' }),
        timeZone: 'Europe/Paris',
        payments: [
          {
            id: 'pay-2',
            source: 'stripe',
            method: null,
            amountCents: 6000,
            receivedAt: null,
            cancelledAt: null,
            status: 'succeeded'
          }
        ]
      },
      globals: { ...Vue, useToast: () => ({ add: () => {} }) },
      stubs: STUBS
    })
    assert.equal(/Annuler le paiement/.test(html), false)
  })

  test('aucun bouton « Annuler le paiement » pour une ligne déjà annulée', async () => {
    const html = await renderSfc(DRAWER, {
      props: {
        open: true,
        appointment: consultationAppointment({ paymentStatus: 'paid' }),
        timeZone: 'Europe/Paris',
        payments: [
          {
            id: 'pay-1',
            source: 'manual',
            method: 'bank_transfer',
            amountCents: 6000,
            receivedAt: '2026-11-28T10:00:00.000Z',
            cancelledAt: '2026-11-29T10:00:00.000Z',
            status: 'succeeded'
          }
        ]
      },
      globals: { ...Vue, useToast: () => ({ add: () => {} }) },
      stubs: STUBS
    })
    assert.equal(/Annuler le paiement/.test(html), false)
  })
})
