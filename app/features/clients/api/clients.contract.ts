import type { ContactConsentSource } from '../../consent/contact-consent'
import type { PaymentMethod, PaymentSource } from '../../payments/api/provider-payments.contract'

/**
 * Client stage in the journey (source of truth from ClientProfile).
 * 4-stage model validated by PM (2026-01-21).
 */
export type ProviderClientStage = 'discovery' | 'lead' | 'active' | 'paused'

/**
 * Computed status for display purposes.
 * Simplified: computedStatus = stage (4-stage model).
 */
export type ProviderClientStatus = 'discovery' | 'lead' | 'active' | 'paused'

export type ProviderClientStats = {
  consultationsCompleted: number
  appointmentsTotal: number
  lastAppointmentAt: string | null
  nextAppointmentAt: string | null
}

export type ProviderClientDetailStats = {
  consultationsCompleted: number
  lastAppointmentAt: string | null
  nextConsultationAt: string | null
}

export type ProviderClientDetailProfile = {
  clientProfileId: string
  firstname: string
  lastname: string
  email: string
  phone: string
  /** Read-only contact consent, sourced from `client_profiles`. */
  emailMarketingOptIn: boolean
  smsMarketingOptIn: boolean
  /** Per channel (CC.1b): each channel's own date, never the other's. */
  emailConsentUpdatedAt: string | null
  smsConsentUpdatedAt: string | null
  /** Provenance of the last write. Kept in the contract, unread by the UI. */
  consentSource: ContactConsentSource
}

export type ProviderClientDetailProgram = {
  currentProgramMonth: number | null
  totalMonths: number
}

export type ProviderClientListItem = {
  clientProfileId: string
  firstname: string
  lastname: string
  email: string
  phone: string
  stage: ProviderClientStage
  onboardingCallDone: boolean
  currentProgramMonth: number | null
  computedStatus: ProviderClientStatus
  stats: ProviderClientStats
  createdAt: string
  /**
   * Indicates if the client has a discovery appointment currently scheduled
   * (not yet completed or cancelled). Used to prevent duplicate discovery bookings.
   */
  hasScheduledDiscovery: boolean
  /**
   * Indicates if the client has an active discovery (scheduled or completed).
   * Used by the calendar modal to determine discovery replanification eligibility.
   */
  hasActiveDiscovery: boolean
}

export type ProviderClientsPage = {
  limit: number
  nextCursor: string | null
}

export type ListProviderClientsResponse = {
  items: ProviderClientListItem[]
  page: ProviderClientsPage
}

export type ListProviderClientsParams = {
  q?: string
  status?: ProviderClientStatus
  limit?: number
  cursor?: string
  sort?: 'createdAt' | 'lastname' | 'nextAppointmentAt'
}

/**
 * Appointment type for provider client detail.
 */
// verified against OpenAPI spec
export type AppointmentType = 'discovery' | 'consultation' | 'free_followup'

/**
 * Appointment status.
 */
export type AppointmentStatus = 'scheduled' | 'cancelled' | 'completed'

/**
 * Payment status for an appointment.
 */
// verified against OpenAPI spec
export type AppointmentPaymentStatus = 'not_required' | 'unpaid' | 'paid' | 'covered_by_program'

/**
 * Role that cancelled an appointment.
 */
export type CancelledByRole = 'CLIENT' | 'PROVIDER' | 'ADMIN' | 'SYSTEM'

/**
 * Cancellation reason.
 */
export type CancellationReason
  = | 'client_request'
    | 'provider_unavailable'
    | 'client_no_show'
    | 'emergency'
    | 'other'

/**
 * Notification channel of an appointment.
 *
 * The known appointment-level channels, kept for the summary logic below. The
 * registry carries more (30 kinds, 14 channels measured in the dev DB), so
 * `NotificationLogItem.channel` stays a `string`: narrowing it to this union made
 * the type lie about what the API sends. The readable label comes from the API
 * (`channelLabel`, resolved from `EMAIL_CATALOGUE`) — do not rebuild a map here.
 */
export type NotificationChannel
  = | 'discovery_confirmation'
    | 'discovery_reminder_j1'
    | 'consultation_confirmation'
    | 'consultation_reminder'
    | 'consultation_reminder_h2'
    | 'consultation_payment_resend'

/**
 * Notification log status.
 */
export type NotificationLogStatus = 'sent' | 'failed' | 'skipped'

/**
 * Notification log item for an appointment (mirrors `NotificationLogItemDto`).
 */
export type NotificationLogItem = {
  channel: string
  /**
   * Readable label of `channel`, served by the API from `EMAIL_CATALOGUE`.
   * Required: the API always sends it (`NotificationLogItemDto.channelLabel`).
   */
  channelLabel: string
  status: NotificationLogStatus
  createdAt: string
  /**
   * `true` when the gateway resolved without handing the message to a provider
   * (`MAIL_PROVIDER=console`). `status: 'sent'` + `simulated: true` is not a send.
   */
  simulated: boolean
}

/**
 * Why an email did not go out, as a closed code plus its French label.
 *
 * Both halves come from the API (`EmailReasonDto`). The browser never derives a
 * motive: it would diverge from `notification_logs` on the first change.
 */
export type EmailReasonCode = 'payment_unpaid' | 'send_failed' | 'mail_simulated'

export type EmailReason = {
  code: EmailReasonCode
  label: string
}

/**
 * Appointment item in provider client detail response.
 */
export type ProviderClientDetailAppointment = {
  id: string
  type: AppointmentType
  status: AppointmentStatus
  scheduledAt: string
  durationMinutes: number
  paymentStatus: AppointmentPaymentStatus
  pricePlanId: string | null
  notes: string | null
  cancelledAt: string | null
  cancelledByRole: CancelledByRole | null
  cancellationReason: CancellationReason | null
  cancellationReasonText: string | null
}

/**
 * Payment status.
 */
export type PaymentStatus = 'pending' | 'succeeded' | 'failed'

/**
 * Payment item in provider client detail response.
 */
export type ProviderClientDetailPayment = {
  id: string
  status: PaymentStatus
  amountCents: number
  platformFeeCents: number
  currency: 'EUR'
  receiptUrl: string | null
  createdAt: string
  pricePlanId: string | null
}

export type ProviderClientDetailResponse = {
  client: ProviderClientDetailProfile
  stage: ProviderClientStage
  onboardingCallDone: boolean
  program: ProviderClientDetailProgram
  stats: ProviderClientDetailStats
  computedStatus: ProviderClientStatus
  /**
   * Whether the client has activated their account (logged in at least once).
   */
  isActivated: boolean
  /**
   * When the client was paused (ISO 8601), null if not paused.
   */
  pausedAt: string | null
  /**
   * Reason for pausing the client, null if not paused or no reason provided.
   */
  pauseReason: string | null
  timezone: string
  appointments: ProviderClientDetailAppointment[]
  payments: ProviderClientDetailPayment[]
}

/**
 * Response from resending activation email.
 */
export type ResendActivationResponse = {
  sent: boolean
  activationUrl?: string
  alreadyActivated?: boolean
}

/**
 * Response from resending the payment link email of an unpaid consultation (hotfix-20).
 */
export type ResendConsultationPaymentLinkResponse = {
  sent: boolean
}

// ============================================================================
// Provider Client Create / Update (Story 14-1)
// ============================================================================

/**
 * Request body for creating a client as a provider.
 */
export type CreateClientByProviderRequest = {
  firstName: string
  lastName: string
  email: string
  phone?: string
}

/**
 * Request body for creating a prospect client with a discovery appointment as a provider (0-41).
 */
export type CreateDiscoveryClientByProviderRequest = {
  firstName: string
  lastName: string
  email: string
  phone?: string
  startAt: string
  notes?: string
}

/**
 * Response for discovery appointment summary in CreateDiscoveryClientResponse.
 */
export type DiscoveryAppointmentSummary = {
  id: string
  startAt: string
  endAt: string
  durationMinutes: number
  paymentRequired: boolean
  paymentStatus: string
}

/**
 * Response from creating a prospect client and discovery appointment (0-41).
 */
export type CreateDiscoveryClientResponse = {
  client: ProviderClientResponse
  appointment: DiscoveryAppointmentSummary
}

/**
 * Request body for updating a client as a provider.
 * All fields optional — only changed fields should be sent.
 */
export type UpdateClientByProviderRequest = {
  firstName?: string
  lastName?: string
  email?: string
  phone?: string
}

/**
 * Response from creating or updating a client as a provider.
 * (verified against OpenAPI ProviderClientResponseDto)
 */
export type ProviderClientResponse = {
  id: string
  userId: string
  firstName: string
  lastName: string
  email: string
  phone?: string
  stage: ProviderClientStage
  isActive: boolean
  createdAt: string
}

// ============================================================================
// Update Program Month (D3 / D5-b)
// ============================================================================

/**
 * Warning returned when updating program month while onboarding is not completed.
 */
export type UpdateProgramWarning = 'ONBOARDING_NOT_COMPLETED'

/**
 * Request body for updating client program month.
 */
export type UpdateProviderClientProgramRequest = {
  currentProgramMonth: number | null
}

/**
 * Response from updating client program month.
 */
export type UpdateProviderClientProgramResponse = {
  previousProgramMonth: number | null
  currentProgramMonth: number | null
  computedStatus: ProviderClientStatus
  updatedAt: string
  warning: UpdateProgramWarning | null
}

// ============================================================================
// Provider Client Appointments List (D5-c)
// ============================================================================

/**
 * Common appointment display fields used by AppointmentLine component.
 * Defines the minimal shape needed for appointment display.
 */
export type AppointmentDisplayItem = {
  id: string
  type: AppointmentType
  status: AppointmentStatus
  scheduledAt: string
  durationMinutes: number
  paymentStatus: AppointmentPaymentStatus
  cancellationReason: CancellationReason | null
  cancellationReasonText?: string | null
  notes?: string | null
  notifications?: NotificationLogItem[]
  emailReason?: EmailReason | null
}

/**
 * Appointment item in paginated appointments list.
 */
export type ProviderClientAppointmentItem = {
  id: string
  type: AppointmentType
  status: AppointmentStatus
  scheduledAt: string
  durationMinutes: number
  paymentStatus: AppointmentPaymentStatus
  cancellationReason: CancellationReason | null
  notes: string | null
  notifications: NotificationLogItem[]
  emailReason: EmailReason | null
}

/**
 * Pagination info for appointments list.
 */
export type ProviderClientAppointmentsPage = {
  limit: number
  nextCursor: string | null
}

/**
 * Query params for fetching appointments list.
 */
export type ListProviderClientAppointmentsParams = {
  type?: AppointmentType
  status?: AppointmentStatus
  limit?: number
  cursor?: string
}

/**
 * Response from fetching paginated appointments.
 */
export type ListProviderClientAppointmentsResponse = {
  items: ProviderClientAppointmentItem[]
  page: ProviderClientAppointmentsPage
}

// ============================================================================
// Provider Client Payments List (D5-d)
// ============================================================================

/**
 * Common payment display fields used by PaymentLine component.
 * Defines the minimal shape needed for payment display.
 *
 * HF18: `platformFeeCents`, `stripeFeeCents` and `netAmountCents` are optional
 * so the same component works for listings that do not expose fees. When
 * present, `stripeFeeCents`/`netAmountCents` may be null while the actual
 * Stripe fee is still unknown (never show an exact net computed with a 0 fee).
 */
export type PaymentDisplayItem = {
  id: string
  amountCents: number
  platformFeeCents?: number
  stripeFeeCents?: number | null
  netAmountCents?: number | null
  currency: 'EUR'
  status: PaymentStatus
  receiptUrl: string | null
  createdAt: string
  source?: PaymentSource
  method?: PaymentMethod
  receivedAt?: string | null
  cancelledAt?: string | null
}

/**
 * Payment item in paginated payments list.
 *
 * `source`, `method`, `receivedAt` and `cancelledAt` are REQUIRED by
 * `ProviderClientPaymentHistoryItemDto`: `PaymentLine` reads them to show the
 * collection method and the « Annulé » state of a manual payment, and the
 * OpenAPI contract check crosses this type with that DTO so a rename cannot
 * silently empty the display.
 */
export type ProviderClientPaymentItem = {
  id: string
  appointmentId: string | null
  amountCents: number
  platformFeeCents: number
  // Actual Stripe fee in cents (HF18) – null until captured from Stripe.
  stripeFeeCents: number | null
  // Net amount – null while the actual Stripe fee is unknown (HF18).
  netAmountCents: number | null
  currency: 'EUR'
  status: PaymentStatus
  receiptUrl: string | null
  createdAt: string
  source: PaymentSource
  method: PaymentMethod
  receivedAt: string | null
  cancelledAt: string | null
}

/**
 * Pagination info for payments list.
 */
export type ProviderClientPaymentsPage = {
  limit: number
  nextCursor: string | null
}

/**
 * Query params for fetching payments list.
 */
export type ListProviderClientPaymentsParams = {
  status?: PaymentStatus
  limit?: number
  cursor?: string
}

/**
 * Response from fetching paginated payments.
 */
export type ListProviderClientPaymentsResponse = {
  items: ProviderClientPaymentItem[]
  page: ProviderClientPaymentsPage
}
