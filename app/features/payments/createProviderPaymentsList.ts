/**
 * The practitioner payments list state machine: pagination cursor, load-more,
 * the Stripe / hors Stripe filter, and the guards that keep a slow response
 * from landing under another filter.
 *
 * Why it is a factory and not the composable itself: `useProviderPayments`
 * needs Nuxt's auto-imported `ref`/`watch`, so no test could execute it. This
 * module imports `vue` explicitly and takes its transport as an argument, so
 * `tests/payments/create-provider-payments-list.test.ts` runs every guard with a
 * fake loader (the `createProviderContents` pattern, AGENTS §11.6).
 *
 * The generation token: a filter change starts a new request while the previous
 * one may still be in flight. Without the token the older response writes last
 * and shows the previous filter's rows under the new filter's label — the exact
 * defect `createContentsList` was given a token for.
 */
import { ref, watch, type Ref } from 'vue'
import type {
  ListProviderPaymentsResponse,
  PaymentSource,
  PaymentSourceFilter,
  ProviderPaymentListItem
} from './api/provider-payments.contract'
import { mapClientPaymentsErrorToMessage } from './api/client-payments-error'
import {
  PROVIDER_PAYMENTS_DEFAULT_LIMIT,
  buildListProviderPaymentsQuery,
  type ListProviderPaymentsQuery
} from './domain/provider-payments-query'

export type ListProviderPayments = (
  query: ListProviderPaymentsQuery
) => Promise<ListProviderPaymentsResponse>

export type CreateProviderPaymentsListOptions = {
  list: ListProviderPayments
  pageSize?: number
  /**
   * When given, any change of the filter reloads the first page. The watcher
   * lives here so that the page only holds a `ref`.
   */
  source?: Ref<PaymentSourceFilter>
}

export type ProviderPaymentsList = {
  pending: Ref<boolean>
  errorMessage: Ref<string | null>
  payments: Ref<ProviderPaymentListItem[]>
  nextCursor: Ref<string | null>
  loadMorePending: Ref<boolean>
  loadMoreErrorMessage: Ref<string | null>
  refresh: () => Promise<void>
  loadMore: () => Promise<void>
}

export function createProviderPaymentsList(options: CreateProviderPaymentsListOptions): ProviderPaymentsList {
  const pageSize = options.pageSize ?? PROVIDER_PAYMENTS_DEFAULT_LIMIT

  const pending = ref(true)
  const errorMessage = ref<string | null>(null)
  const payments = ref<ProviderPaymentListItem[]>([])
  const nextCursor = ref<string | null>(null)
  const loadMorePending = ref(false)
  const loadMoreErrorMessage = ref<string | null>(null)

  /**
   * Ownership token. Only the request that holds the current generation may
   * write the state: a response from a superseded request is dropped, never
   * merged.
   */
  let generation = 0

  function requestedSource(): PaymentSource | undefined {
    return options.source?.value ?? undefined
  }

  async function refresh(): Promise<void> {
    const token = ++generation
    pending.value = true
    errorMessage.value = null
    loadMoreErrorMessage.value = null
    // A cursor belongs to the list it paginates: the filter may have changed.
    nextCursor.value = null

    try {
      const response = await options.list(buildListProviderPaymentsQuery({
        limit: pageSize,
        source: requestedSource()
      }))
      if (token !== generation) return
      payments.value = response.payments
      nextCursor.value = response.page.nextCursor
    } catch (err) {
      if (token !== generation) return
      errorMessage.value = mapClientPaymentsErrorToMessage(err, 'Impossible de charger les paiements.')
    } finally {
      if (token === generation) pending.value = false
    }
  }

  async function loadMore(): Promise<void> {
    // Refused while the first page is loading: its cursor and its `source` are
    // both in flight, so page 2 cannot be known yet.
    if (loadMorePending.value || pending.value) return
    if (!nextCursor.value) return

    const token = generation
    loadMorePending.value = true
    loadMoreErrorMessage.value = null

    try {
      const response = await options.list(buildListProviderPaymentsQuery({
        limit: pageSize,
        cursor: nextCursor.value,
        source: requestedSource()
      }))
      if (token !== generation) return
      payments.value = [...payments.value, ...response.payments]
      nextCursor.value = response.page.nextCursor
    } catch (err) {
      if (token !== generation) return
      loadMoreErrorMessage.value = mapClientPaymentsErrorToMessage(err, 'Impossible de charger plus de paiements.')
    } finally {
      if (token === generation) loadMorePending.value = false
    }
  }

  if (options.source) {
    watch(options.source, () => {
      void refresh()
    })
  }

  return {
    pending,
    errorMessage,
    payments,
    nextCursor,
    refresh,
    loadMore,
    loadMorePending,
    loadMoreErrorMessage
  }
}
