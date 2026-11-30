/**
 * `phs-7-web` — la date d'une séance à encaisser, formatée une seule fois.
 *
 * La modale de paiement manuel (`phs-2-web`) la montrait déjà ; la liste
 * « À encaisser » de `phs-7-web` en avait besoin à son tour. Deux
 * `Intl.DateTimeFormat` recopiés auraient divergé au premier changement de
 * gabarit — et la praticienne doit lire la MÊME date dans la liste et dans la
 * modale, puisqu'elle vérifie laquelle elle règle.
 *
 * @returns `null` si la date est illisible (aucune exception ne doit casser un
 * rendu de liste).
 */
export function formatAppointmentDateTime(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso))
  } catch {
    return null
  }
}
