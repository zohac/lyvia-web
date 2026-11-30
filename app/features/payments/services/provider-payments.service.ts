import { apiFetch } from '../../../services/api/apiFetch'
import type { ListProviderPaymentsResponse } from '../api/provider-payments.contract'
import {
  PROVIDER_PAYMENTS_METHOD,
  PROVIDER_PAYMENTS_PATH,
  buildListProviderPaymentsQuery,
  type ListProviderPaymentsQuery
} from '../domain/provider-payments-query'

/**
 * Lists the practitioner payments. The query is built by
 * `buildListProviderPaymentsQuery`: "Toutes" sends no `source` parameter, it
 * never sends `source=all` (absent from the API enum).
 */
export async function listProviderPayments(
  input: Partial<ListProviderPaymentsQuery> = {}
): Promise<ListProviderPaymentsResponse> {
  return await apiFetch<ListProviderPaymentsResponse>(PROVIDER_PAYMENTS_PATH, {
    method: PROVIDER_PAYMENTS_METHOD,
    withAuth: true,
    query: buildListProviderPaymentsQuery(input)
  })
}
