/**
 * `phs-4-web` — la machine d'état de la liste des paiements praticienne,
 * exécutée avec un transport factice (aucun contexte Nuxt).
 *
 * Ce que ces tests tuent :
 * - retirer le jeton de propriété (`if (token !== generation) return`) → le
 *   premier test de course réinstalle les lignes du filtre précédent ;
 * - retirer `if (!('source' in query))` du builder (ou forcer `source` à `'all'`)
 *   → le test « Toutes » voit un paramètre ;
 * - retirer `pending.value` du refus de `loadMore` → la page 2 du filtre
 *   précédent s'ajoute sous le nouveau ;
 * - retirer `nextCursor.value = null` du début de `refresh` → un curseur périmé
 *   reste proposé après une erreur.
 */
import * as assert from 'node:assert/strict'
import test, { describe } from 'node:test'
import { nextTick, ref } from 'vue'

import { createProviderPaymentsList } from '../../app/features/payments/createProviderPaymentsList'
import type {
  ListProviderPaymentsResponse,
  ProviderPaymentListItem
} from '../../app/features/payments/api/provider-payments.contract'
import type { ListProviderPaymentsQuery } from '../../app/features/payments/domain/provider-payments-query'

function payment(id: string): ProviderPaymentListItem {
  return {
    id,
    status: 'succeeded',
    amountCents: 8000,
    platformFeeCents: 0,
    stripeFeeCents: 0,
    netAmountCents: 8000,
    currency: 'EUR',
    receiptUrl: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    clientProfileId: 'client-1',
    client: { firstname: 'Alice', lastname: 'Martin', stage: 'active' },
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-01T10:00:00.000Z',
    cancelledAt: null
  }
}

function page(ids: string[], nextCursor: string | null = null): ListProviderPaymentsResponse {
  return {
    payments: ids.map(payment),
    page: { limit: 20, nextCursor }
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type Call = {
  query: ListProviderPaymentsQuery
  settle: (value: ListProviderPaymentsResponse) => void
  fail: (reason: unknown) => void
}

/** Transport factice : chaque appel reste en attente jusqu'à `settle`/`fail`. */
function recorder() {
  const calls: Call[] = []
  return {
    calls,
    list: (query: ListProviderPaymentsQuery) => {
      const pending = deferred<ListProviderPaymentsResponse>()
      calls.push({ query, settle: pending.resolve, fail: pending.reject })
      return pending.promise
    }
  }
}

describe('createProviderPaymentsList — filtre et course', () => {
  test('« Toutes » n\'envoie pas de paramètre `source`', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>(null)
    const list = createProviderPaymentsList({ list: transport.list, source })

    const initial = list.refresh()
    assert.ok(!('source' in transport.calls[0]!.query))
    transport.calls[0]!.settle(page(['a']))
    await initial
    await nextTick()

    assert.deepEqual(transport.calls.map(call => call.query), [{ limit: 20 }])
    assert.deepEqual(list.payments.value.map(item => item.id), ['a'])
  })

  test('changer de filtre relance la première page avec la valeur du filtre', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>(null)
    const list = createProviderPaymentsList({ list: transport.list, source })

    const initial = list.refresh()
    transport.calls[0]!.settle(page(['stripe-1'], 'cursor-stripe'))
    await initial
    await nextTick()

    source.value = 'manual'
    await nextTick()

    assert.equal(transport.calls.length, 2)
    assert.deepEqual(transport.calls[1]!.query, { limit: 20, source: 'manual' })
    transport.calls[1]!.settle(page(['manual-1']))
    await nextTick()
    await nextTick()

    assert.deepEqual(list.payments.value.map(item => item.id), ['manual-1'])
  })

  test('une réponse périmée n\'écrase pas le filtre courant', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>('stripe')
    const list = createProviderPaymentsList({ list: transport.list, source })

    // Première requête (Stripe) laissée en vol, puis bascule sur « Hors Stripe ».
    const first = list.refresh()
    source.value = 'manual'
    await nextTick()

    assert.equal(transport.calls.length, 2)
    assert.equal(transport.calls[0]!.query.source, 'stripe')
    assert.equal(transport.calls[1]!.query.source, 'manual')

    // La réponse du nouveau filtre arrive d'abord…
    transport.calls[1]!.settle(page(['manual-1']))
    await nextTick()

    // … puis l'ancienne, en retard : elle doit être ignorée.
    transport.calls[0]!.settle(page(['stripe-1']))
    await first
    await nextTick()

    assert.deepEqual(list.payments.value.map(item => item.id), ['manual-1'])
    assert.equal(list.nextCursor.value, null)
    assert.equal(list.pending.value, false)
  })

  test('un `loadMore` en vol ne s\'ajoute pas après un changement de filtre', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>('stripe')
    const list = createProviderPaymentsList({ list: transport.list, source })

    const initial = list.refresh()
    transport.calls[0]!.settle(page(['stripe-1'], 'cursor-1'))
    await initial
    await nextTick()

    const more = list.loadMore()
    assert.equal(transport.calls[1]!.query.cursor, 'cursor-1')

    // Le filtre change pendant que la page 2 est en vol.
    source.value = 'manual'
    await nextTick()
    assert.equal(transport.calls[2]!.query.source, 'manual')

    // La page 2 de Stripe arrive après la nouvelle première page : ignorée.
    transport.calls[2]!.settle(page(['manual-1']))
    await nextTick()
    transport.calls[1]!.settle(page(['stripe-2']))
    await more
    await nextTick()

    assert.deepEqual(list.payments.value.map(item => item.id), ['manual-1'])
  })

  test('`loadMore` est refusé pendant le chargement d\'une première page', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>('stripe')
    const list = createProviderPaymentsList({ list: transport.list, source })

    const initial = list.refresh()
    transport.calls[0]!.settle(page(['stripe-1'], 'cursor-1'))
    await initial
    await nextTick()

    const change = list.refresh()
    await list.loadMore()
    assert.equal(transport.calls.length, 2, 'loadMore ne doit pas partir avant la nouvelle première page')

    transport.calls[1]!.settle(page(['stripe-1'], 'cursor-1'))
    await change
  })

  test('une erreur de chargement ne vide pas la liste et garde un message', async () => {
    const transport = recorder()
    const source = ref<'stripe' | 'manual' | null>(null)
    const list = createProviderPaymentsList({ list: transport.list, source })

    const initial = list.refresh()
    transport.calls[0]!.settle(page(['a'], 'cursor-a'))
    await initial
    await nextTick()

    const failing = list.refresh()
    transport.calls[1]!.fail(new Error('boom'))
    await failing

    assert.match(String(list.errorMessage.value), /Impossible de charger les paiements/)
    assert.equal(list.nextCursor.value, null, 'un curseur périmé ne doit pas rester proposé après une erreur')
    assert.equal(list.pending.value, false)
  })
})
