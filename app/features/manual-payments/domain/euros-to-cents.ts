/**
 * Conversion explicite euros (saisie utilisateur) ↔ cents (API), et validation
 * de la date civile du formulaire de paiement manuel.
 *
 * Règles :
 *  - `eurosToCents` accepte les séparateurs décimaux `,` et `.` ;
 *  - refuse plus de 2 décimales (montant invalide), les valeurs non numériques
 *    et les négatifs — retourne `null` dans tous ces cas ;
 *  - une date civile est `YYYY-MM-DD` et doit exister : `2026-02-30` est refusé
 *    (le `Date` natif le reporte en silence au 2 mars) ;
 *  - une date d'encaissement postérieure à aujourd'hui est refusée : on ne note
 *    pas un règlement qui n'a pas encore eu lieu. Décision `phs-2-web` : l'API
 *    n'interdit que les dates *illisibles* (`@IsDateString`), pas les dates
 *    futures ; le refus du futur est donc une règle de saisie côté web,
 *    documentée dans la story (`Design Notes`).
 */
export function eurosToCents(input: string): number | null {
  // Seuls les espaces de bord sont retirés : « 12 50 » n'est PAS « 1250 » (un
  // espace au milieu d'un montant cachait un facteur 100 sur un paiement que
  // l'on ne peut pas corriger ensuite).
  const trimmed = input.trim()
  if (trimmed === '') return null
  // Normalise le séparateur décimal.
  const normalized = trimmed.replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [whole, frac = ''] = normalized.split('.')
  const cents = Number(whole) * 100 + (frac === '' ? 0 : Number(frac.padEnd(2, '0')))
  if (!Number.isFinite(cents) || cents < 0) return null
  return Math.round(cents)
}

export function centsToEuros(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

/** Date civile du jour dans le fuseau du navigateur (`YYYY-MM-DD`). */
export function todayIsoDate(now: Date = new Date()): string {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** `true` si `value` est une date civile `YYYY-MM-DD` réellement existante. */
export function isValidCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(part => Number(part))
  if (year === undefined || month === undefined || day === undefined) return false
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
}

/** Comparaison lexicographique de deux dates civiles ISO (`YYYY-MM-DD`). */
export function isAfterCivilDate(value: string, reference: string): boolean {
  return value > reference
}

/** Date civile → ISO UTC à midi, pour éviter tout décalage de fuseau. */
export function dateToIsoUtc(date: string): string {
  return new Date(`${date}T12:00:00.000Z`).toISOString()
}
