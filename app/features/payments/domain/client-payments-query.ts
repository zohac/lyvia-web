/**
 * Query of `GET /client/payments` — the route and its parameters, in one place
 * so that the service, the tests and the OpenAPI contract check read the same
 * source.
 *
 * No runtime import: `scripts/contract-check-openapi-client-payments.mjs`
 * imports this module to resolve the routes (path + verb) and to prove what
 * the panel sends, so the module must stay runnable outside Nuxt.
 *
 * `CLIENT_PAYMENT_DETAIL_PATH` has no screen consumer yet (the client payment
 * detail screen does not exist). `GetPaymentDetailResponseDto` carries the
 * fields the cliente reads — and no private field — but it also exposes the
 * fees and the Stripe identifiers (ADMIN/PROVIDER roles): those exist in the
 * DTO and are read by no client screen. The contract check therefore compares
 * the client fields against this DTO without requiring every required field of
 * the DTO to be read here.
 */
export const CLIENT_PAYMENTS_PATH = '/client/payments'
export const CLIENT_PAYMENTS_METHOD = 'GET'
export const CLIENT_PAYMENTS_DEFAULT_LIMIT = 20

export const CLIENT_PAYMENT_DETAIL_PATH = '/payments/{id}'
export const CLIENT_PAYMENT_DETAIL_METHOD = 'GET'

export type ListClientPaymentsQuery = {
  limit: number
  cursor?: string
}

export function buildListClientPaymentsQuery(input: {
  limit?: number
  cursor?: string | null
} = {}): ListClientPaymentsQuery {
  const query: ListClientPaymentsQuery = {
    limit: input.limit ?? CLIENT_PAYMENTS_DEFAULT_LIMIT
  }
  if (input.cursor) query.cursor = input.cursor
  return query
}

/** Concrete path of a payment detail, e.g. `/payments/<uuid>`. */
export function buildClientPaymentDetailPath(paymentId: string): string {
  return CLIENT_PAYMENT_DETAIL_PATH.replace('{id}', paymentId)
}
