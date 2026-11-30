// Vérifié par `scripts/contract-check-openapi-vat-franchise.mjs` (exécuté par
// `pnpm run contract:check`) : les membres de `VatFranchiseState` doivent être
// exactement les propriétés requises de `VatFranchiseResponseDto` dans
// `openapi.yaml`. Renommer un champ ici sans l'API fait échouer le gate.

/**
 * État courant de la déclaration de franchise en base de TVA (`phs-1-web`).
 *
 * - `active` : une déclaration est active aujourd'hui.
 * - `declaredAt` : horodatage ISO 8601 **UTC** de la déclaration active, `null`
 *   quand aucune ne l'est. La date affichée est la date civile française
 *   (`Europe/Paris`), voir `domain/format-declared-at.ts`.
 */
export type VatFranchiseState = {
  active: boolean
  declaredAt: string | null
}
