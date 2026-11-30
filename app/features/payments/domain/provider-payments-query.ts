/**
 * Query of `GET /provider/payments` — the route and its parameters, in one
 * place so that the service, the tests and the OpenAPI contract check read the
 * same source.
 *
 * No runtime import: `scripts/contract-check-openapi-manual-payments.mjs` imports
 * this module to resolve the route (path + verb) and to prove what the filter
 * sends, so the module must stay runnable outside Nuxt.
 *
 * "Toutes" is an `undefined` `source`, and `undefined` is not a key of the
 * returned query: `ufo` drops undefined values, and `source=all` does not exist
 * in the API enum. Omitting the key here makes that explicit and testable.
 */
import type { PaymentSource } from '../api/provider-payments.contract'

export const PROVIDER_PAYMENTS_PATH = '/provider/payments'
export const PROVIDER_PAYMENTS_METHOD = 'GET'
export const PROVIDER_PAYMENTS_DEFAULT_LIMIT = 20

export type ListProviderPaymentsQuery = {
  limit: number
  cursor?: string
  source?: PaymentSource
}

export function buildListProviderPaymentsQuery(input: {
  limit?: number
  cursor?: string | null
  source?: PaymentSource | null
} = {}): ListProviderPaymentsQuery {
  const query: ListProviderPaymentsQuery = {
    limit: input.limit ?? PROVIDER_PAYMENTS_DEFAULT_LIMIT
  }
  if (input.cursor) query.cursor = input.cursor
  if (input.source) query.source = input.source
  return query
}
