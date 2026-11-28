import * as assert from 'node:assert/strict'
import * as path from 'node:path'
import { describe, test } from 'node:test'

import * as Vue from 'vue'

import { renderSfc } from '../helpers/render-sfc'

const MODAL = 'app/components/organisms/ProviderCalendarManualPaymentModal.vue'
const SERVICE = path.resolve(process.cwd(), 'app/features/manual-payments/services/manual-payment.service.ts')

describe('manual-payments — modal monté', () => {
  test('rend les champs du formulaire et l’aide sous la note', async () => {
    const html = await renderSfc(MODAL, {
      props: {
        open: true,
        appointment: {
          id: 'appt-1',
          firstname: 'Marie',
          lastname: 'Dupont',
          type: 'consultation',
          status: 'scheduled',
          paymentStatus: 'unpaid',
          durationMinutes: 60,
          pricePlanId: null,
          startAt: '2026-11-28T10:00:00.000Z',
          endAt: '2026-11-28T11:00:00.000Z'
        },
        timeZone: 'Europe/Paris',
        consultationPricePlansById: {}
      },
      globals: {
        useToast: () => ({ add: () => {} }),
        useMediaQuery: () => ({ value: true })
      },
      stubs: {
        UModal: { props: [], setup: (_p: unknown, { slots }: { slots: Record<string, () => unknown[]> }) => () => Vue.h('div', { 'data-stub': 'UModal' }, (slots.default?.() ?? []).concat(slots.description?.() ?? [], slots.body?.() ?? [], slots.footer?.() ?? []) as any) },
        UAlert: { props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UAlert' }) },
        USelect: { props: [], setup: () => () => Vue.h('div', { 'data-stub': 'USelect' }) },
        UInput: { props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UInput' }) },
        UTextarea: { props: [], setup: () => () => Vue.h('div', { 'data-stub': 'UTextarea' }) },
        UButton: { props: [], setup: (_p: unknown, { slots }: { slots: Record<string, () => unknown[]> }) => () => Vue.h('button', { 'data-stub': 'UButton' }, (slots.default?.() ?? []) as any) }
      },
      mocks: {
        [SERVICE]: { recordManualPayment: async () => ({ paymentId: 'p', appointmentId: 'appt-1', amountCents: 100, receivedAt: 'x' }) }
      }
    })
    assert.match(html, /Mode de paiement/)
    assert.match(html, /Date d'encaissement/)
    assert.match(html, /Montant/)
    assert.match(html, /N&#39;écrivez pas de données de santé dans cette note\./)
    assert.match(html, /Enregistrer le paiement/)
  })
})
