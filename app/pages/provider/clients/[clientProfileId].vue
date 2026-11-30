<template>
  <div class="space-y-6">
    <AtomsDsPageHeader
      :title="client ? formatClientName(client) : 'Chargement…'"
      :subtitle="client ? `${client.email} · ${client.phone}` : undefined"
      :accent-bar="false"
    >
      <template #back>
        <UButton
          to="/provider/clients"
          variant="link"
          color="neutral"
          size="sm"
          class="px-0"
        >
          <UIcon
            name="lucide:arrow-left"
            class="mr-1.5 h-4 w-4"
          />
          Retour aux clientes
        </UButton>
      </template>
      <template #actions>
        <template v-if="pending">
          <USkeleton class="h-10 w-36 rounded-lg" />
        </template>
        <UButton
          v-else-if="client"
          :to="`/provider/calendar?action=create&type=consultation&clientProfileId=${clientProfileId}`"
          color="primary"
        >
          <UIcon
            name="lucide:calendar-plus"
            class="mr-2 h-4 w-4"
          />
          Planifier un RDV
        </UButton>
      </template>
    </AtomsDsPageHeader>

    <AtomsDsErrorState
      v-if="errorMessage"
      :message="errorMessage"
      @retry="refresh()"
    />

    <!-- Main content grid -->
    <div
      v-else
      class="grid gap-6 lg:grid-cols-3"
    >
      <!-- Main content (2 cols) -->
      <div class="space-y-6 lg:col-span-2">
        <!-- Appointments section -->
        <ClientAppointmentHistorySection
          v-if="clientProfileId"
          ref="appointmentsSectionRef"
          :client-profile-id="clientProfileId"
          :timezone="timezoneLabel"
          :client-firstname="client?.firstname"
        />

        <!-- Subscriptions section (X3.3) -->
        <ClientSubscriptionsSection
          v-if="clientProfileId && detail?.stage === 'active'"
          ref="subscriptionsSectionRef"
          :client-profile-id="clientProfileId"
        />

        <!-- Payments section -->
        <ClientPaymentHistorySection
          v-if="clientProfileId"
          ref="paymentsSectionRef"
          :client-profile-id="clientProfileId"
          :timezone="timezoneLabel"
          :consultations="unpaidConsultations"
          :consultation-price-plans-by-id="consultationPricePlansById"
          :can-collect="vatFranchiseActive"
          :show-franchise-message="vatFranchiseState === 'inactive'"
          @cancelled="handlePaymentCancelled"
          @collect="openPaymentFor"
        />
      </div>

      <!-- Sidebar (1 col) -->
      <aside class="space-y-6 lg:order-first lg:order-last">
        <!-- Quick actions card (first for mobile visibility) -->
        <UCard
          v-if="client"
          class="bg-[color:var(--color-surface-card)]"
        >
          <template #header>
            <h2 class="font-semibold text-[color:var(--color-text-primary)]">
              Actions rapides
            </h2>
          </template>

          <div class="space-y-2">
            <UButton
              :href="`mailto:${client.email}`"
              variant="soft"
              color="neutral"
              block
              class="justify-start"
            >
              <UIcon
                name="lucide:mail"
                class="mr-2 h-4 w-4"
              />
              Envoyer un email
            </UButton>
            <UButton
              :href="`tel:${client.phone}`"
              variant="soft"
              color="neutral"
              block
              class="justify-start"
            >
              <UIcon
                name="lucide:phone"
                class="mr-2 h-4 w-4"
              />
              Appeler
            </UButton>

            <!-- Story 10.3 & Hotfix 22: Copy activation link and resend activation email -->
            <UButton
              v-if="detail && !detail.isActivated && detail.stage === 'active'"
              variant="soft"
              color="neutral"
              block
              class="justify-start"
              :loading="copyActivationLoading"
              @click="handleCopyActivationLink"
            >
              <UIcon
                name="lucide:copy"
                class="mr-2 h-4 w-4"
              />
              Copier le lien d'invitation
            </UButton>

            <UButton
              v-if="detail && !detail.isActivated && detail.stage === 'active'"
              variant="soft"
              color="secondary"
              block
              class="justify-start"
              :loading="resendLoading"
              @click="handleResendActivation"
            >
              <UIcon
                name="lucide:send"
                class="mr-2 h-4 w-4"
              />
              Renvoyer l'invitation
            </UButton>

            <!-- Convert lead to active client -->
            <UButton
              v-if="canConvert"
              variant="soft"
              color="primary"
              block
              class="justify-start"
              :loading="convertLoading"
              @click="handleConvert"
            >
              <UIcon
                name="lucide:user-check"
                class="mr-2 h-4 w-4"
              />
              Convertir en cliente
            </UButton>

            <!-- Paiement manuel d'un programme (phs-5-web) -->
            <UButton
              v-if="vatFranchiseActive && detail?.stage === 'active' && providerPrograms.length > 0"
              variant="soft"
              color="primary"
              block
              class="justify-start"
              @click="openProgramPaymentModal"
            >
              <UIcon
                name="lucide:credit-card"
                class="mr-2 h-4 w-4"
              />
              Noter un paiement de programme
            </UButton>

            <!-- Paiement manuel d'une consultation (phs-7-web) -->
            <UButton
              v-if="vatFranchiseActive && unpaidConsultations.length > 0"
              variant="soft"
              color="primary"
              block
              class="justify-start"
              @click="openManualPayment"
            >
              <UIcon
                name="lucide:hand-coins"
                class="mr-2 h-4 w-4"
              />
              Enregistrer un paiement
            </UButton>
            <p
              v-else-if="vatFranchiseActive"
              class="px-1 text-xs text-[color:var(--color-text-muted)]"
            >
              Aucune consultation impayée à encaisser.
            </p>
            <p
              v-else-if="vatFranchiseState === 'inactive'"
              class="px-1 text-xs text-[color:var(--color-text-muted)]"
            >
              Déclarez votre franchise en base de TVA dans vos paramètres de paiement
              pour encaisser un paiement manuel.
            </p>

            <!-- US-7: Pause/Reactivate actions (pause allowed from any stage except paused) -->
            <UButton
              v-if="detail?.computedStatus && detail.computedStatus !== 'paused'"
              variant="soft"
              color="warning"
              block
              class="justify-start"
              :loading="pauseLoading"
              @click="openPauseModal"
            >
              <UIcon
                name="lucide:pause-circle"
                class="mr-2 h-4 w-4"
              />
              Mettre en pause
            </UButton>

            <UButton
              v-else-if="detail?.computedStatus === 'paused'"
              variant="soft"
              color="success"
              block
              class="justify-start"
              :loading="reactivateLoading"
              @click="handleReactivate"
            >
              <UIcon
                name="lucide:play-circle"
                class="mr-2 h-4 w-4"
              />
              Réactiver
            </UButton>
          </div>
        </UCard>

        <!-- Synthesis card -->
        <UCard class="bg-[color:var(--color-surface-card)]">
          <template #header>
            <div class="flex items-center justify-between">
              <h2 class="font-semibold text-[color:var(--color-text-primary)]">
                Synthèse
              </h2>
              <UBadge
                v-if="currentStatusMeta"
                :color="currentStatusMeta.color"
                variant="soft"
              >
                {{ currentStatusMeta.label }}
              </UBadge>
            </div>
          </template>

          <!-- Loading -->
          <div
            v-if="pending"
            class="space-y-4"
          >
            <USkeleton class="h-4 w-full" />
            <USkeleton class="h-4 w-4/5" />
            <USkeleton class="h-10 w-full" />
          </div>

          <!-- Content -->
          <div
            v-else-if="detail"
            class="space-y-6"
          >
            <!-- Status description -->
            <p class="text-sm text-[color:var(--color-text-secondary)]">
              {{ currentStatusMicrocopy }}
            </p>

            <!-- Pause reason (US-7) -->
            <div
              v-if="detail.computedStatus === 'paused' && detail.pauseReason"
              class="rounded-lg border border-[color:var(--color-sunset-200)] bg-[color:var(--color-sunset-50)] p-3"
            >
              <p class="text-xs font-medium uppercase tracking-wider text-[color:var(--color-sunset-700)]">
                Motif de la pause
              </p>
              <p class="mt-1 text-sm text-[color:var(--color-sunset-800)]">
                {{ detail.pauseReason }}
              </p>
              <p
                v-if="pausedAtLabel"
                class="mt-1 text-xs text-[color:var(--color-sunset-600)]"
              >
                Mise en pause {{ pausedAtLabel }}
              </p>
            </div>

            <!-- Stats -->
            <div class="divide-y divide-[color:var(--color-border-subtle)]">
              <div class="py-3 first:pt-0">
                <span class="text-xs font-medium uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Prochain RDV
                </span>
                <p class="mt-1 font-medium text-[color:var(--color-text-primary)]">
                  {{ nextAppointmentLabel }}
                </p>
              </div>

              <div class="py-3">
                <span class="text-xs font-medium uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Consultations terminées
                </span>
                <p class="mt-1 font-medium text-[color:var(--color-text-primary)]">
                  {{ detail.stats.consultationsCompleted }}
                </p>
              </div>

              <div class="py-3 last:pb-0">
                <span class="text-xs font-medium uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Fuseau horaire
                </span>
                <p class="mt-1 font-medium text-[color:var(--color-text-primary)]">
                  {{ timezoneLabel }}
                </p>
              </div>
            </div>

            <!-- Contact consent (read-only, epic CC.1) -->
            <div
              v-if="contactConsentChannels.length > 0"
              class="py-3 last:pb-0"
            >
              <p class="text-xs font-medium uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Consentement de contact
              </p>
              <p class="mt-1 text-sm text-[color:var(--color-text-secondary)]">
                Réponse donnée par la cliente, canal par canal.
              </p>

              <div class="mt-3 space-y-1">
                <div
                  v-for="item in contactConsentChannels"
                  :key="item.channel"
                  class="flex items-center justify-between gap-4 rounded-[var(--radius-md)] p-3"
                >
                  <p class="font-medium text-[color:var(--color-brand-primary)]">
                    {{ item.label }}
                  </p>
                  <div class="flex items-center gap-2 text-right">
                    <span
                      v-if="item.display.dateLabel"
                      class="text-xs text-[color:var(--color-brand-muted)]"
                    >
                      le {{ item.display.dateLabel }}
                    </span>
                    <UBadge
                      :color="item.display.tone"
                      variant="soft"
                      size="sm"
                    >
                      {{ item.display.label }}
                    </UBadge>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </UCard>

        <!-- Edit form card (Story 14-2) -->
        <UCard
          v-if="client"
          class="bg-[color:var(--color-surface-card)]"
        >
          <template #header>
            <h2 class="font-semibold text-[color:var(--color-text-primary)]">
              Informations
            </h2>
          </template>

          <div class="space-y-4">
            <UFormField
              label="Prénom"
              :error="editErrors.firstName"
            >
              <UInput
                v-model="editForm.firstName"
                class="w-full"
                autocomplete="given-name"
              />
            </UFormField>

            <UFormField
              label="Nom"
              :error="editErrors.lastName"
            >
              <UInput
                v-model="editForm.lastName"
                class="w-full"
                autocomplete="family-name"
              />
            </UFormField>

            <UFormField
              label="Email"
              :error="editErrors.email"
            >
              <UInput
                v-model="editForm.email"
                type="email"
                class="w-full"
                autocomplete="email"
              />
            </UFormField>

            <UFormField label="Téléphone">
              <UInput
                v-model="editForm.phone"
                type="tel"
                class="w-full"
                autocomplete="tel"
              />
            </UFormField>

            <UAlert
              v-if="editDirty && editForm.email !== initialEditForm.email"
              color="info"
              variant="soft"
              icon="i-lucide-mail"
              title="Changement d'email"
              description="Le client recevra un email de vérification à la nouvelle adresse."
            />

            <div class="flex items-center gap-3">
              <UButton
                color="primary"
                :loading="editSaving"
                :disabled="!editDirty || editHasErrors"
                @click="saveClientProfile"
              >
                Enregistrer
              </UButton>
              <UButton
                v-if="editDirty"
                variant="outline"
                color="neutral"
                @click="resetEditForm"
              >
                Annuler
              </UButton>
            </div>
          </div>
        </UCard>
      </aside>
    </div>

    <!-- Paiement manuel d'un programme (phs-5-web) -->
    <ProviderProgramManualPaymentModal
      v-if="clientProfileId"
      :open="programPaymentModalOpen"
      :client-profile-id="clientProfileId"
      :client-name="client ? formatClientName(client) : ''"
      :programs="providerPrograms"
      @update:open="programPaymentModalOpen = $event"
      @recorded="handleProgramPaymentRecorded"
    />

    <!-- Sélection de la consultation à encaisser (phs-7-web) -->
    <UModal
      :open="selectionModalOpen"
      title="Choisir la consultation à encaisser"
      @update:open="selectionModalOpen = $event"
    >
      <template #body>
        <UnpaidConsultationList
          :consultations="unpaidConsultations"
          :can-collect="vatFranchiseActive"
          :show-franchise-message="vatFranchiseState === 'inactive'"
          :consultation-price-plans-by-id="consultationPricePlansById"
          :time-zone="timezoneLabel"
          title="Consultations impayées"
          empty-label="Aucune consultation impayée à encaisser."
          @collect="openPaymentFor"
        />
      </template>
    </UModal>

    <!-- Paiement manuel d'une consultation (phs-7-web) -->
    <ProviderCalendarManualPaymentModal
      :open="manualPaymentModalOpen"
      :appointment="manualPaymentAppointment"
      :time-zone="timezoneLabel"
      :consultation-price-plans-by-id="consultationPricePlansById"
      @update:open="closeManualPayment"
      @recorded="handleManualPaymentRecorded"
    />

    <!-- US-7: Pause confirmation modal -->
    <ClientPauseModal
      :open="pauseModalOpen"
      :client-name="client ? formatClientName(client) : ''"
      :loading="pauseLoading"
      @update:open="pauseModalOpen = $event"
      @confirm="handlePauseConfirm"
    />
  </div>
</template>

<script setup lang="ts">
import { useProviderClientDetail } from '../../../features/clients/useProviderClientDetail'
import { pauseClient, reactivateClient, convertLeadToActive, updateProviderClient } from '../../../features/clients/services/provider-clients.service'
import { resendActivation } from '../../../features/clients/services/provider-client-detail.service'
import { copyToClipboard } from '../../../utils/clipboard'
import { validateClientFields } from '../../../utils/validate-client-fields'
import {
  CONTACT_CONSENT_CHANNEL_LABEL,
  pickContactConsent,
  resolveContactConsent,
  type ContactConsentChannel,
  type ContactConsentDisplay,
  type ContactConsentPayload
} from '../../../features/consent/contact-consent'
import {
  formatClientName,
  formatNextAppointment,
  getClientStatusMeta,
  getClientStatusMicrocopy
} from '../../../features/clients/domain/clients'
import ClientAppointmentHistorySection from '../../../components/organisms/ClientAppointmentHistorySection.vue'
import ClientPaymentHistorySection from '../../../components/organisms/ClientPaymentHistorySection.vue'
import ClientSubscriptionsSection from '../../../components/organisms/ClientSubscriptionsSection.vue'
import ClientPauseModal from '../../../components/organisms/ClientPauseModal.vue'
import ProviderProgramManualPaymentModal from '../../../components/organisms/ProviderProgramManualPaymentModal.vue'
import { getVatFranchise } from '../../../features/vat-franchise/services/vat-franchise.service'
import { listMyPrograms } from '../../../features/programs/services/provider-programs.service'
import type { ProgramResponse } from '../../../features/programs/api/programs.contract'
import { listMyConsultationPricePlans } from '../../../features/pricing/services/provider-consultation-pricing.service'
import { buildConsultationPricePlanById, type ConsultationPricePlanById } from '../../../features/calendar/presentation/appointment-pricing'
import type { RecordManualPaymentResponse } from '../../../features/manual-payments/api/manual-payment.contract'
import { setAppointmentPaymentStatus } from '../../../features/manual-payments/domain/appointment-payment-status'
import {
  selectUnpaidConsultations,
  toManualPaymentAppointment,
  type ManualPaymentAppointment
} from '../../../features/manual-payments/domain/unpaid-consultations'
import ProviderCalendarManualPaymentModal from '../../../components/organisms/ProviderCalendarManualPaymentModal.vue'
import UnpaidConsultationList from '../../../components/molecules/UnpaidConsultationList.vue'

definePageMeta({
  layout: 'provider',
  middleware: 'auth-provider',
  pageTitle: 'Fiche cliente'
})

const route = useRoute()
const clientProfileId = computed(() => {
  const value = route.params.clientProfileId
  return typeof value === 'string' ? value : value?.[0]
})

if (!clientProfileId.value) {
  throw createError({ statusCode: 404, statusMessage: 'Cliente introuvable.' })
}

const { pending, errorMessage, detail, refresh } = await useProviderClientDetail(clientProfileId.value)

const toast = useToast()

// --- Paiement manuel d'un programme (phs-5-web) -----------------------------
/**
 * Tri-état : `unknown` pendant la lecture du GET de franchise, puis `active`
 * ou `inactive`. Les actions restent fail-closed dans les deux états
 * non-`active` ; seule la phrase explicative dépend d'un état CONNU et inactif
 * (sinon elle flasherait chez une praticienne qui a déclaré sa franchise).
 */
const vatFranchiseState = ref<'unknown' | 'active' | 'inactive'>('unknown')
const vatFranchiseActive = computed(() => vatFranchiseState.value === 'active')
const providerPrograms = ref<ProgramResponse[]>([])
const programPaymentModalOpen = ref(false)
const appointmentsSectionRef = ref<InstanceType<typeof ClientAppointmentHistorySection> | null>(null)
const subscriptionsSectionRef = ref<InstanceType<typeof ClientSubscriptionsSection> | null>(null)
const paymentsSectionRef = ref<InstanceType<typeof ClientPaymentHistorySection> | null>(null)

// --- Paiement manuel d'une consultation (phs-7-web) -------------------------
const consultationPricePlansById = ref<ConsultationPricePlanById>({})
const manualPaymentModalOpen = ref(false)
const manualPaymentAppointment = ref<ManualPaymentAppointment | null>(null)
const selectionModalOpen = ref(false)

async function loadManualPaymentContext() {
  vatFranchiseState.value = 'unknown'
  try {
    const state = await getVatFranchise()
    vatFranchiseState.value = state.active === true ? 'active' : 'inactive'
  } catch {
    // Échec de lecture : reste `unknown` — aucune action (fail-closed) et
    // aucune phrase qui affirmerait une franchise non déclarée.
    vatFranchiseState.value = 'unknown'
  }
  try {
    const response = await listMyPrograms()
    providerPrograms.value = (response.programs ?? []).filter(p => p.status === 'active')
  } catch {
    providerPrograms.value = []
  }
  try {
    // Les tarifs pré-remplissent le montant de la modale : ils sont chargés une
    // fois, comme le fait le calendrier (`buildConsultationPricePlanById` est
    // désormais partagé). Un échec laisse l'index vide — la modale laisse alors
    // le montant vide, jamais un montant inventé.
    consultationPricePlansById.value = buildConsultationPricePlanById(await listMyConsultationPricePlans())
  } catch {
    consultationPricePlansById.value = {}
  }
}

onMounted(() => {
  loadManualPaymentContext()
})

/**
 * Les consultations à encaisser de cette cliente : `type === 'consultation'`,
 * `status === 'scheduled'`, `paymentStatus === 'unpaid'`. Une seule définition
 * (`selectUnpaidConsultations`), partagée avec Finance et la carte Paiements.
 */
const unpaidConsultations = computed<ManualPaymentAppointment[]>(() => {
  const detailValue = detail.value
  if (!detailValue) return []
  return selectUnpaidConsultations(detailValue.appointments)
    .map(appointment => toManualPaymentAppointment(appointment, detailValue.client))
})

function openManualPayment() {
  if (!vatFranchiseActive.value) return
  if (unpaidConsultations.value.length === 0) return
  if (unpaidConsultations.value.length === 1) {
    const [only] = unpaidConsultations.value
    if (only) openPaymentFor(only)
    return
  }
  selectionModalOpen.value = true
}

function openPaymentFor(appointment: ManualPaymentAppointment) {
  // Fail-closed : sans franchise active, l'API refuserait en 422. La liste
  // reste visible sans bouton, cette garde couvre un appel direct.
  if (!vatFranchiseActive.value) return
  selectionModalOpen.value = false
  manualPaymentAppointment.value = appointment
  manualPaymentModalOpen.value = true
}

function closeManualPayment(value: boolean) {
  manualPaymentModalOpen.value = value
  if (!value) manualPaymentAppointment.value = null
}

async function handleManualPaymentRecorded(payload: {
  appointmentId: string
  response: RecordManualPaymentResponse
}) {
  // Succès lu sur la réponse 200 (`recorded`), jamais sur une relecture. La
  // séance passe `paid` localement : la ligne « À encaisser » disparaît sans
  // refetch, puis les deux sections se relisent elles-mêmes.
  manualPaymentModalOpen.value = false
  manualPaymentAppointment.value = null
  toast.add({ title: 'Paiement enregistré', color: 'success' })

  if (detail.value) {
    setAppointmentPaymentStatus(detail.value.appointments, payload.appointmentId, 'paid')
  }

  await appointmentsSectionRef.value?.reload?.()
  await paymentsSectionRef.value?.reload?.()
}

function openProgramPaymentModal() {
  if (!vatFranchiseActive.value) return
  programPaymentModalOpen.value = true
}

async function handleProgramPaymentRecorded() {
  programPaymentModalOpen.value = false
  // Succès lu sur la réponse 200 du modal (`recorded`), jamais sur une
  // relecture : un échec de rafraîchissement ne doit pas démentir un
  // enregistrement qui a eu lieu.
  toast.add({ title: 'Paiement de programme enregistré', color: 'success' })
  // Sans rechargement complet : les deux sections qui portent l'abonnement et
  // le paiement se relisent elles-mêmes. La fiche (`detail`) n'est pas relue —
  // elle n'affiche ni l'abonnement ni le paiement, et un `refresh()` en échec
  // remplacerait toute la fiche par un état d'erreur juste après un succès.
  // Les deux `reload()` gèrent leur propre erreur : elles l'affichent dans leur
  // section, elles ne rejettent pas.
  await subscriptionsSectionRef.value?.reload?.()
  await paymentsSectionRef.value?.reload?.()
}

async function handlePaymentCancelled(payload: { appointmentId: string | null }) {
  if (payload.appointmentId === null) {
    // Décision PO : l'annulation d'un paiement de programme annule
    // l'abonnement et laisse les séances déjà réservées couvertes. Le dire au
    // moment où le modal se ferme, pas seulement dans sa description.
    toast.add({
      title: 'Paiement annulé',
      description: 'L’abonnement est annulé ; les séances déjà réservées restent couvertes.',
      color: 'success'
    })
    await subscriptionsSectionRef.value?.reload?.()
    return
  }
  // Paiement d'une séance : l'API la repasse « impayée ». La liste des
  // rendez-vous doit le dire, sinon la séance garde sa pastille « Payé ».
  // L'écriture locale annule aussi le `paid` posé par un encaissement manuel :
  // sans elle, « À encaisser » ne reverrait pas la séance avant un rechargement
  // complet.
  if (detail.value) {
    setAppointmentPaymentStatus(detail.value.appointments, payload.appointmentId, 'unpaid')
  }
  toast.add({ title: 'Paiement annulé', color: 'success' })
  await appointmentsSectionRef.value?.reload?.()
  // La ligne de paiement s'est déjà marquée « annulé » dans la section : pas de
  // relecture de la liste, qui ramènerait la pagination à la première page et
  // ferait disparaître le paiement que la praticienne vient d'annuler.
}

const client = computed(() => detail.value?.client ?? null)
const timezoneLabel = computed(() => detail.value?.timezone ?? 'Europe/Paris')

// ============================================================================
// Program Month Update (D5-b)
// ============================================================================

const currentStatusMeta = computed(() => {
  const status = detail.value?.computedStatus ?? 'discovery'
  return getClientStatusMeta(status)
})

const currentStatusMicrocopy = computed(() => {
  const status = detail.value?.computedStatus ?? 'discovery'
  return getClientStatusMicrocopy(status)
})

const nextAppointmentLabel = computed(() => {
  if (!detail.value) return 'Aucun rendez-vous planifié'
  const nextAppointmentAt = getNextScheduledAppointmentAt()
  const formatted = formatNextAppointment(nextAppointmentAt, timezoneLabel.value)
  if (!formatted) return 'Aucun rendez-vous planifié'
  return formatted
})

function getNextScheduledAppointmentAt(): string | null {
  if (!detail.value) return null

  const scheduledAppointments = detail.value.appointments
    .filter(appointment => appointment.status === 'scheduled')
    .map(appointment => appointment.scheduledAt)

  if (detail.value.stats.nextConsultationAt) {
    scheduledAppointments.push(detail.value.stats.nextConsultationAt)
  }

  const now = Date.now()
  const next = scheduledAppointments
    .map(scheduledAt => ({
      scheduledAt,
      timestamp: new Date(scheduledAt).getTime()
    }))
    .filter(({ timestamp }) => Number.isFinite(timestamp) && timestamp >= now)
    .sort((left, right) => left.timestamp - right.timestamp)[0]

  return next?.scheduledAt ?? null
}

// ============================================================================
// Contact consent (read-only, epic CC.1)
// ============================================================================

/**
 * Read-only consent. Nothing here writes: the provider space has no consent
 * command, and this display must not trigger one.
 *
 * Each channel carries its own timestamp (CC.1b), so the wording comes from the
 * shared rule rather than from a local guess on a profile-level date.
 */
const contactConsentPayload = computed<ContactConsentPayload | null>(() => {
  const source = detail.value?.client
  if (!source) return null

  return {
    emailMarketingOptIn: source.emailMarketingOptIn,
    smsMarketingOptIn: source.smsMarketingOptIn,
    emailConsentUpdatedAt: source.emailConsentUpdatedAt,
    smsConsentUpdatedAt: source.smsConsentUpdatedAt
  }
})

/**
 * Each channel carries its own state and its own date: CC.1b removed the
 * profile-level timestamp precisely because one date cannot describe two
 * channels. « Retiré » now reads with the date she unticked, not with the date
 * she changed the other one.
 */
const contactConsentChannels = computed<Array<{
  channel: ContactConsentChannel
  label: string
  display: ContactConsentDisplay
}>>(() => {
  const payload = contactConsentPayload.value
  if (!payload) return []

  return (['email', 'sms'] as const).map(channel => ({
    channel,
    label: CONTACT_CONSENT_CHANNEL_LABEL[channel],
    display: resolveContactConsent(pickContactConsent(payload, channel))
  }))
})

// ============================================================================
// Edit form (Story 14-2)
// ============================================================================

const editForm = reactive({
  firstName: '',
  lastName: '',
  email: '',
  phone: ''
})

const initialEditForm = ref({ firstName: '', lastName: '', email: '', phone: '' })

function resetEditForm() {
  if (!client.value) return
  const c = client.value
  const values = {
    firstName: c.firstname,
    lastName: c.lastname,
    email: c.email,
    phone: c.phone ?? ''
  }
  Object.assign(editForm, values)
  initialEditForm.value = { ...values }
}

watch(client, () => resetEditForm(), { immediate: true })

const editDirty = computed(() => {
  const i = initialEditForm.value
  return editForm.firstName !== i.firstName
    || editForm.lastName !== i.lastName
    || editForm.email !== i.email
    || editForm.phone !== i.phone
})

const editErrors = computed(() => validateClientFields(editForm))

const editHasErrors = computed(() => Object.keys(editErrors.value).length > 0)
const editSaving = ref(false)

async function saveClientProfile() {
  if (!editDirty.value || editHasErrors.value || !clientProfileId.value) return

  const changedFields: Record<string, string> = {}
  const i = initialEditForm.value
  if (editForm.firstName !== i.firstName) changedFields.firstName = editForm.firstName.trim()
  if (editForm.lastName !== i.lastName) changedFields.lastName = editForm.lastName.trim()
  if (editForm.email !== i.email) changedFields.email = editForm.email.trim()
  if (editForm.phone !== i.phone) changedFields.phone = editForm.phone.trim()

  if (Object.keys(changedFields).length === 0) return

  editSaving.value = true
  try {
    await updateProviderClient(clientProfileId.value, changedFields)

    const emailChanged = 'email' in changedFields
    toast.add({
      title: 'Informations mises à jour',
      description: emailChanged ? 'Le client recevra un email de vérification à la nouvelle adresse.' : undefined,
      color: 'success'
    })

    await refresh()
  } catch (err) {
    toast.add({
      title: 'Erreur lors de la mise à jour',
      description: err instanceof Error ? err.message : 'Erreur inattendue',
      color: 'error'
    })
  } finally {
    editSaving.value = false
  }
}

// ============================================================================
// US-7: Pause / Reactivate Client
// ============================================================================

const pausedAtLabel = computed(() => {
  if (!detail.value?.pausedAt) return null
  try {
    const date = new Date(detail.value.pausedAt)
    return `le ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`
  } catch {
    return null
  }
})

const pauseModalOpen = ref(false)
const pauseLoading = ref(false)
const reactivateLoading = ref(false)
const convertLoading = ref(false)
const resendLoading = ref(false)

/**
 * Find the completed discovery appointment ID (needed for conversion).
 * Returns the first discovery appointment with status 'completed'.
 */
const completedDiscoveryId = computed(() => {
  if (!detail.value) return null
  const discovery = detail.value.appointments.find(
    apt => apt.type === 'discovery' && apt.status === 'completed'
  )
  return discovery?.id ?? null
})

/**
 * Check if conversion is available (lead status + completed discovery exists).
 */
const canConvert = computed(() => {
  return detail.value?.computedStatus === 'lead' && completedDiscoveryId.value !== null
})

const copyActivationLoading = ref(false)

async function handleCopyActivationLink() {
  if (!clientProfileId.value || copyActivationLoading.value) return
  copyActivationLoading.value = true

  try {
    const result = await resendActivation(clientProfileId.value)
    if (result.alreadyActivated) {
      toast.add({
        title: 'Compte déjà activé',
        description: 'Cette cliente a déjà activé son compte.',
        color: 'primary'
      })
      await refresh()
      return
    }

    if (result.activationUrl) {
      const copied = await copyToClipboard(result.activationUrl)
      if (copied) {
        toast.add({
          title: 'Lien copié',
          description: 'Lien d\'invitation copié dans le presse-papier. Vous pouvez l\'envoyer par WhatsApp ou SMS.',
          color: 'primary'
        })
      } else {
        toast.add({
          title: 'Lien d\'invitation',
          description: `Impossible de copier dans le presse-papier. Voici le lien : ${result.activationUrl}`,
          color: 'warning'
        })
      }
    } else {
      toast.add({
        title: `Invitation envoyée à ${client.value?.firstname ?? 'la cliente'}`,
        color: 'primary'
      })
    }
  } catch {
    toast.add({
      title: 'Erreur',
      description: 'Impossible de récupérer le lien d\'invitation.',
      color: 'error'
    })
  } finally {
    copyActivationLoading.value = false
  }
}

async function handleResendActivation() {
  if (!clientProfileId.value || resendLoading.value) return
  resendLoading.value = true

  try {
    const result = await resendActivation(clientProfileId.value)
    if (result.alreadyActivated) {
      toast.add({
        title: 'Compte déjà activé',
        description: 'Cette cliente a déjà activé son compte.',
        color: 'primary'
      })
      await refresh()
    } else if (result.sent) {
      toast.add({
        title: `Invitation envoyée à ${client.value?.firstname ?? 'la cliente'}`,
        description: 'Email d\'activation envoyé.',
        color: 'primary'
      })
    }
  } catch {
    toast.add({
      title: 'Erreur',
      description: 'Impossible d\'envoyer l\'invitation.',
      color: 'error'
    })
  } finally {
    resendLoading.value = false
  }
}

function openPauseModal() {
  pauseModalOpen.value = true
}

async function handlePauseConfirm(reason: string) {
  if (!clientProfileId.value) return
  pauseLoading.value = true

  try {
    await pauseClient(clientProfileId.value, reason || undefined)
    await refresh()
    pauseModalOpen.value = false
    toast.add({
      title: 'Cliente mise en pause',
      description: 'Elle n\'apparaîtra plus dans les clientes actives.',
      color: 'primary'
    })
  } catch {
    toast.add({
      title: 'Erreur',
      description: 'Impossible de mettre la cliente en pause.',
      color: 'error'
    })
  } finally {
    pauseLoading.value = false
  }
}

async function handleReactivate() {
  if (!clientProfileId.value) return
  reactivateLoading.value = true

  try {
    await reactivateClient(clientProfileId.value)
    await refresh()
    toast.add({
      title: 'Cliente réactivée',
      description: 'Elle apparaît à nouveau dans les clientes actives.',
      color: 'primary'
    })
  } catch {
    toast.add({
      title: 'Erreur',
      description: 'Impossible de réactiver la cliente.',
      color: 'error'
    })
  } finally {
    reactivateLoading.value = false
  }
}

/**
 * Convert lead to active client.
 */
async function handleConvert() {
  if (!completedDiscoveryId.value) return
  convertLoading.value = true

  try {
    await convertLeadToActive(completedDiscoveryId.value)
    await refresh()
    toast.add({
      title: 'Cliente convertie',
      description: 'Elle fait maintenant partie de vos clientes actives.',
      color: 'primary'
    })
  } catch {
    toast.add({
      title: 'Erreur',
      description: 'Impossible de convertir la cliente.',
      color: 'error'
    })
  } finally {
    convertLoading.value = false
  }
}
</script>
