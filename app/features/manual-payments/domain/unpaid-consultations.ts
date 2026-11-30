import type {
  ProviderCalendarAppointmentStatus,
  ProviderCalendarAppointmentType,
  ProviderCalendarPaymentStatus
} from '../../calendar/api/calendar.contract'

/**
 * `phs-7-web` — le sujet minimal d'un paiement manuel de séance.
 *
 * C'est exactement ce que `ProviderCalendarManualPaymentModal` lit : la date de
 * début, la durée, le tarif et le nom de la cliente. `ProviderAppointmentListItem`
 * le satisfait structurellement (le calendrier passe donc son objet tel quel) ;
 * la fiche cliente et Finance convertissent `scheduledAt` → `startAt` via
 * `toManualPaymentAppointment`. Une seule modale, donc un seul type de sujet —
 * deux types auraient produit deux formulaires.
 */
export type ManualPaymentAppointment = {
  id: string
  type: ProviderCalendarAppointmentType
  /** Début de la séance, ISO 8601 UTC. */
  startAt: string
  durationMinutes: number
  pricePlanId: string | null
  firstname: string
  lastname: string
}

type UnpaidConsultationCandidate = {
  id: string
  type: ProviderCalendarAppointmentType
  status: ProviderCalendarAppointmentStatus
  paymentStatus: ProviderCalendarPaymentStatus
}

/**
 * La définition unique de « consultation payable manuellement » :
 * une consultation planifiée encore impayée. Une séance `discovery`,
 * `free_followup`, annulée, terminée ou déjà payée n'a rien à encaisser.
 *
 * Le filtre est générique pour servir les deux listes qui portent la même union
 * de statuts : `ProviderAppointmentListItem` (calendrier) et
 * `ProviderClientDetailAppointment` (fiche cliente, Finance).
 */
export function selectUnpaidConsultations<T extends UnpaidConsultationCandidate>(
  appointments: T[]
): T[] {
  return appointments.filter(appointment =>
    appointment.type === 'consultation'
    && appointment.status === 'scheduled'
    && appointment.paymentStatus === 'unpaid'
  )
}

/**
 * Convertit une séance de fiche cliente (`scheduledAt`) en sujet de la modale
 * (`startAt`), en joignant le nom de la cliente — le formulaire dit POUR QUI il
 * enregistre un paiement.
 */
export function toManualPaymentAppointment(
  appointment: {
    id: string
    type: ProviderCalendarAppointmentType
    scheduledAt: string
    durationMinutes: number
    pricePlanId: string | null
  },
  client: { firstname: string, lastname: string }
): ManualPaymentAppointment {
  return {
    id: appointment.id,
    type: appointment.type,
    startAt: appointment.scheduledAt,
    durationMinutes: appointment.durationMinutes,
    pricePlanId: appointment.pricePlanId,
    firstname: client.firstname,
    lastname: client.lastname
  }
}

type LoadedPayment = {
  appointmentId: string | null
  status: 'pending' | 'succeeded' | 'failed'
  cancelledAt?: string | null
}

/**
 * Les séances déjà couvertes par un paiement **chargé et en attente**.
 *
 * Seul un paiement `pending` non annulé masque une consultation : c'est le
 * Checkout Stripe encore ouvert, que la liste des paiements montre déjà
 * « En attente ». Un paiement `failed` n'a rien encaissé et ne doit pas cacher
 * une consultation impayée ; un `succeeded` a déjà fait passer la séance à
 * `paid` (elle ne serait plus dans la liste) ; une ligne annulée n'existe plus.
 */
export function collectCoveringAppointmentIds(payments: LoadedPayment[]): Set<string> {
  const covered = new Set<string>()
  for (const payment of payments) {
    if (payment.appointmentId && payment.cancelledAt == null && payment.status === 'pending') {
      covered.add(payment.appointmentId)
    }
  }
  return covered
}

/** Filtre des consultations contre un ensemble de séances déjà couvertes. */
export function filterAwaitingCollection(
  consultations: ManualPaymentAppointment[],
  coveredAppointmentIds: ReadonlySet<string>
): ManualPaymentAppointment[] {
  return consultations.filter(consultation => !coveredAppointmentIds.has(consultation.id))
}

/**
 * Les consultations réellement **à encaisser** : une consultation déjà portée
 * par une ligne de paiement en attente ne doit pas apparaître une seconde fois.
 */
export function awaitingCollection(
  consultations: ManualPaymentAppointment[],
  payments: LoadedPayment[]
): ManualPaymentAppointment[] {
  return filterAwaitingCollection(consultations, collectCoveringAppointmentIds(payments))
}
