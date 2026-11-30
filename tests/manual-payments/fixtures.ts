import type {
  ProviderAppointmentListItem
} from '../../app/features/calendar/api/calendar.contract'
import type { AppointmentPaymentItem } from '../../app/features/manual-payments/api/manual-payment.contract'
import type { ConsultationPricePlan } from '../../app/features/consultation/api/consultation.contract'
import type { ProgramResponse } from '../../app/features/programs/api/programs.contract'
import type { ProviderClientPaymentItem } from '../../app/features/clients/api/clients.contract'

/** Séance de consultation impayée, planifiée — le cas nominal du paiement manuel. */
export function consultationAppointment(
  overrides: Partial<ProviderAppointmentListItem> = {}
): ProviderAppointmentListItem {
  return {
    id: 'appt-1',
    startAt: '2026-11-28T10:00:00.000Z',
    endAt: '2026-11-28T11:00:00.000Z',
    durationMinutes: 60,
    type: 'consultation',
    pricePlanId: 'plan-60',
    status: 'scheduled',
    paymentStatus: 'unpaid',
    source: 'client_booking',
    clientProfileId: 'client-1',
    firstname: 'Marie',
    lastname: 'Dupont',
    clientEmail: 'marie@example.test',
    clientPhone: '+33600000000',
    clientStage: 'active',
    meetingLink: null,
    ...overrides
  }
}

export function appointmentPayment(overrides: Partial<AppointmentPaymentItem> = {}): AppointmentPaymentItem {
  return {
    id: 'pay-1',
    source: 'manual',
    method: 'bank_transfer',
    amountCents: 6000,
    receivedAt: '2026-11-28T10:00:00.000Z',
    cancelledAt: null,
    status: 'succeeded',
    ...overrides
  }
}

export function consultationPricePlan(overrides: Partial<ConsultationPricePlan> = {}): ConsultationPricePlan {
  return {
    id: 'plan-60',
    label: 'Consultation 60 min',
    sortOrder: 1,
    durationMinutes: 60,
    amountCents: 6000,
    bufferAfterMinutes: 0,
    isActive: true,
    ...overrides
  }
}

/** Programme actif de la praticienne — le sujet du paiement de `phs-5-web`. */
export function providerProgram(overrides: Partial<ProgramResponse> = {}): ProgramResponse {
  return {
    id: 'program-1',
    providerId: 'provider-1',
    name: 'Programme Ménopause 3 mois',
    description: 'Accompagnement sur trois mois.',
    totalSessions: 6,
    validityMonths: 3,
    gracePeriodDays: 14,
    priceCents: 30000,
    allowInstallments: false,
    installmentCount: null,
    discoveryGate: false,
    sessionDurationMinutes: 60,
    sortOrder: 1,
    status: 'active',
    stripeProductId: null,
    stripePriceId: null,
    monthlyPriceCents: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...overrides
  }
}

/**
 * Ligne de paiement telle que la fiche cliente la reçoit (`PaymentLine`).
 *
 * Un paiement de programme n'a **pas** de séance : `appointmentId` vaut `null`
 * (l'`INSERT` du paiement de programme omet `appointment_id`). C'est le seul
 * discriminant du contrat entre un paiement de programme et un paiement de
 * séance.
 */
export function clientPayment(overrides: Partial<ProviderClientPaymentItem> = {}): ProviderClientPaymentItem {
  return {
    id: 'pay-1',
    appointmentId: null,
    amountCents: 6000,
    platformFeeCents: 0,
    stripeFeeCents: null,
    netAmountCents: null,
    currency: 'EUR',
    status: 'succeeded',
    receiptUrl: null,
    createdAt: '2026-11-28T10:00:00.000Z',
    source: 'manual',
    method: 'bank_transfer',
    receivedAt: '2026-11-28T10:00:00.000Z',
    cancelledAt: null,
    ...overrides
  }
}
