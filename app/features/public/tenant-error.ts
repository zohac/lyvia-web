import { ApiFetchError } from '~/services/api/api-error'

/**
 * Hotfix 29 — « praticienne introuvable » et « API en panne » sont deux réponses.
 *
 * Un 404 dit à la visiteuse que la page n'existe pas, et à un moteur de recherche qu'il peut la retirer.
 * Seule l'API peut l'affirmer. Quand elle ne répond pas, la page répond 503 : à réessayer plus tard.
 */
const UNAVAILABLE_STATUS = 503

/** L'API n'a rien dit de la praticienne : aucune réponse (0), trop d'appels, ou erreur de son côté. */
export function isApiUnavailable(err: unknown): boolean {
  if (!(err instanceof ApiFetchError)) return true
  const { statusCode } = err.apiError
  return statusCode === 0 || statusCode === 429 || statusCode >= 500
}

/** `fatal` : sans lui, Nuxt n'affiche pas la page d'erreur quand on arrive par un lien de l'app. */
export function createApiUnavailableError() {
  return createError({ statusCode: UNAVAILABLE_STATUS, statusMessage: 'Une erreur est survenue', fatal: true })
}

/**
 * L'erreur d'une page qui n'a pas sa praticienne.
 *
 * @param loadError l'`error` rendue par le composable qui a chargé la praticienne
 */
export function createMissingTenantError(loadError: { statusCode?: number } | null | undefined, options: { fatal?: boolean } = {}) {
  if (loadError?.statusCode === UNAVAILABLE_STATUS) return createApiUnavailableError()
  return createError({ statusCode: 404, statusMessage: 'Coach introuvable', ...options })
}
