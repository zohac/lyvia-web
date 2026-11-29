import type { ProviderPaymentListItem } from './api/provider-payments.contract'
import { mapClientPaymentsErrorToMessage } from './api/client-payments-error'
import { listProviderPayments } from './services/provider-payments.service'

export type PaymentSourceFilter = 'stripe' | 'manual' | null

export async function useProviderPayments(source?: Ref<PaymentSourceFilter>) {
  const pending = ref(true)
  const errorMessage = ref<string | null>(null)
  const payments = ref<ProviderPaymentListItem[]>([])
  const nextCursor = ref<string | null>(null)

  const loadMorePending = ref(false)
  const loadMoreErrorMessage = ref<string | null>(null)

  function currentSource(): 'stripe' | 'manual' | undefined {
    return source?.value ?? undefined
  }

  async function refresh() {
    pending.value = true
    errorMessage.value = null

    try {
      const response = await listProviderPayments({ limit: 20, source: currentSource() })
      payments.value = response.payments
      nextCursor.value = response.page.nextCursor
    } catch (err) {
      errorMessage.value = mapClientPaymentsErrorToMessage(err, 'Impossible de charger les paiements.')
    } finally {
      pending.value = false
    }
  }

  async function loadMore() {
    if (loadMorePending.value) return
    if (!nextCursor.value) return

    loadMorePending.value = true
    loadMoreErrorMessage.value = null

    try {
      const response = await listProviderPayments({ limit: 20, cursor: nextCursor.value, source: currentSource() })
      payments.value = [...payments.value, ...response.payments]
      nextCursor.value = response.page.nextCursor
    } catch (err) {
      loadMoreErrorMessage.value = mapClientPaymentsErrorToMessage(err, 'Impossible de charger plus de paiements.')
    } finally {
      loadMorePending.value = false
    }
  }

  await refresh()

  if (source) {
    watch(source, () => {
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
