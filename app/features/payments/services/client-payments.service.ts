import { apiFetch } from '../../../services/api/apiFetch'
import type { ListClientPaymentsResponse } from '../api/client-payments.contract'
import {
  CLIENT_PAYMENTS_METHOD,
  CLIENT_PAYMENTS_PATH,
  buildListClientPaymentsQuery,
  type ListClientPaymentsQuery
} from '../domain/client-payments-query'

/**
 * Lists the payments of the signed-in client. The query is built by
 * `buildListClientPaymentsQuery` so the contract check can execute the same
 * builder the panel uses (never a copy of the path).
 */
export async function listClientPayments(
  input: Partial<ListClientPaymentsQuery> = {}
): Promise<ListClientPaymentsResponse> {
  return await apiFetch<ListClientPaymentsResponse>(CLIENT_PAYMENTS_PATH, {
    method: CLIENT_PAYMENTS_METHOD,
    withAuth: true,
    query: buildListClientPaymentsQuery(input)
  })
}
