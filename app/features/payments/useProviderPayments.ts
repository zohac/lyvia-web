import type { PaymentSourceFilter } from './api/provider-payments.contract'
import { createProviderPaymentsList } from './createProviderPaymentsList'
import { listProviderPayments } from './services/provider-payments.service'

export type { PaymentSourceFilter } from './api/provider-payments.contract'

/**
 * Practitioner payments list (finance page).
 *
 * The state machine and its race guards live in `createProviderPaymentsList`,
 * which is executed by `tests/payments/create-provider-payments-list.test.ts`;
 * this composable only wires Nuxt's transport and performs the first load.
 */
export async function useProviderPayments(source?: Ref<PaymentSourceFilter>) {
  const state = createProviderPaymentsList({
    list: listProviderPayments,
    source
  })

  await state.refresh()

  return state
}
