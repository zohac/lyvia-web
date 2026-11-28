import { formatPaymentDate } from '../../clients/domain/clients'

/**
 * `phs-1-web` (CAP-7) — date de la déclaration de franchise, telle qu'affichée.
 *
 * La déclaration est un engagement **fiscal français** : sa date est la date
 * civile française, pas celle du fuseau du navigateur. `toLocaleDateString`
 * sur un ISO UTC (ce que renvoie l'API) affichait `28/11/2026` sur un poste en
 * UTC et `29/11/2026` à Paris pour la même déclaration : la même ligne disait
 * deux dates selon qui regardait. `formatPaymentDate` épingle `Europe/Paris`
 * et rend donc toujours la date française.
 *
 * Une valeur non analysable est rendue telle quelle plutôt que « Invalid
 * Date » : l'écran montre ce que l'API a envoyé, pas une chaîne inventée.
 */
export function formatVatDeclaredAt(iso: string, timeZone = 'Europe/Paris'): string {
  if (Number.isNaN(new Date(iso).getTime())) return iso
  return formatPaymentDate(iso, timeZone)
}
