import type {
  ProviderAppointmentListItem
} from '../../app/features/calendar/api/calendar.contract'
import type { AppointmentPaymentItem } from '../../app/features/manual-payments/api/manual-payment.contract'
import type { ConsultationPricePlan } from '../../app/features/consultation/api/consultation.contract'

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
