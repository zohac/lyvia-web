/**
 * Conversion explicite euros (saisie utilisateur) ↔ cents (API).
 *
 * Règles :
 *  - accepte les séparateurs décimaux `,` et `.` ;
 *  - refuse plus de 2 décimales (montant invalide) ;
 *  - refuse les valeurs non numériques ;
 *  - retourne `null` si la saisie est invalide.
 */
export function eurosToCents(input: string): number | null {
  const trimmed = input.trim().replace(/\s/g, '')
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

export function todayIsoDate(): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function dateToIsoUtc(date: string): string {
  // Date civile → ISO UTC à midi pour éviter tout décalage de fuseau.
  return new Date(`${date}T12:00:00.000Z`).toISOString()
}
