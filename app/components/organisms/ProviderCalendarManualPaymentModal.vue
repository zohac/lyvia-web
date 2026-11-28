<script setup lang="ts">
import { computed, watch } from 'vue'
import type { ProviderAppointmentListItem } from '../../features/calendar/api/calendar.contract'
import type { ConsultationPricePlanById } from '../../features/calendar/presentation/appointment-pricing'
import { getConsultationPricePlan } from '../../features/calendar/presentation/appointment-pricing'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { createManualPayment } from '../../features/manual-payments/createManualPayment'
import { recordManualPayment } from '../../features/manual-payments/services/manual-payment.service'
import type {
  ManualPaymentMethod,
  RecordManualPaymentResponse
} from '../../features/manual-payments/api/manual-payment.contract'
import { MANUAL_PAYMENT_METHOD_LABELS } from '../../features/manual-payments/api/manual-payment.contract'

const props = withDefaults(
  defineProps<{
    open: boolean
    appointment: ProviderAppointmentListItem | null
    timeZone: string
    consultationPricePlansById?: ConsultationPricePlanById
  }>(),
  {
    consultationPricePlansById: () => ({})
  }
)

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'recorded', payload: { appointmentId: string, response: RecordManualPaymentResponse }): void
}>()

const toast = useToast()

/** Libellés du contrat API → `items` du sélecteur (une seule source). */
const methodItems = (Object.keys(MANUAL_PAYMENT_METHOD_LABELS) as ManualPaymentMethod[])
  .map(value => ({ label: MANUAL_PAYMENT_METHOD_LABELS[value], value }))

/** Tarif de la séance, quand la praticienne en a un (`null` sinon). */
const prefillAmountCents = computed(() => {
  const appointment = props.appointment
  if (!appointment || appointment.type !== 'consultation') return null
  const plan = getConsultationPricePlan(appointment, props.consultationPricePlansById ?? {})
  return plan?.amountCents ?? null
})

/**
 * La séance concernée, datée dans le fuseau du calendrier : une praticienne qui
 * a plusieurs séances le même jour doit pouvoir vérifier laquelle elle règle
 * avant d'enregistrer un paiement que l'on ne peut pas modifier ensuite.
 */
const appointmentDateLabel = computed(() => {
  const appointment = props.appointment
  if (!appointment) return null
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: props.timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(appointment.startAt))
  } catch {
    return null
  }
})

const machine = createManualPayment({
  record: async (body) => {
    const appointment = props.appointment
    if (!appointment) throw new Error('Aucune séance sélectionnée.')
    return await recordManualPayment(appointment.id, body)
  },
  notify: (notice) => { toast.add(notice as never) },
  prefillAmountCents: prefillAmountCents.value
})

// Nouvelle séance → nouveau formulaire.
watch(
  () => props.appointment?.id,
  () => {
    machine.reset()
    machine.setPrefill(prefillAmountCents.value)
  }
)

// Les tarifs sont chargés en parallèle du calendrier : quand ils arrivent après
// l'ouverture, le montant se pré-remplit (sauf saisie déjà modifiée).
watch(prefillAmountCents, (cents) => {
  machine.setPrefill(cents)
})

const isDesktop = useMediaQuery('(min-width: 1024px)', { defaultValue: true })
const isFullScreen = computed(() => !isDesktop.value)

const AMOUNT_HELP = computed(() => prefillAmountCents.value == null
  ? 'Montant encaissé hors Stripe, en euros.'
  : `Tarif de la séance : ${formatCurrency(prefillAmountCents.value)} (modifiable).`)

function updateOpen(value: boolean) {
  if (machine.saving.value) return
  emit('update:open', value)
}

async function submit() {
  if (machine.saving.value) return
  // L'identifiant est capturé AVANT l'attente : une liste qui se rafraîchit
  // pendant la requête ne doit pas faire marquer une autre séance payée.
  const appointmentId = props.appointment?.id ?? null
  if (!appointmentId) return
  const result = await machine.submit()
  if (!result.ok) return
  emit('recorded', { appointmentId, response: result.response })
  emit('update:open', false)
}
</script>

<template>
  <UModal
    :open="open"
    :fullscreen="isFullScreen"
    :dismissible="!machine.saving.value"
    title="Enregistrer un paiement manuel"
    @update:open="updateOpen"
  >
    <template #description>
      <div class="flex flex-wrap items-center gap-2">
        <span
          v-if="appointment"
          class="text-sm text-[color:var(--color-text-muted)]"
        >
          {{ appointment.firstname }} {{ appointment.lastname }}
          <template v-if="appointmentDateLabel"> · {{ appointmentDateLabel }}</template>
          · {{ appointment.durationMinutes }} min
        </span>
      </div>
    </template>

    <template #body>
      <div class="grid gap-6">
        <UAlert
          v-if="machine.errorMessage.value"
          color="error"
          variant="soft"
          title="Action impossible"
          :description="machine.errorMessage.value"
          icon="i-lucide-alert-circle"
        />

        <section class="rounded-lg border border-[color:var(--color-brand-subtle)] bg-[color:var(--color-surface-page)] p-5">
          <div class="grid gap-4">
            <UFormField
              label="Mode de paiement"
              name="method"
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <USelect
                v-model="machine.method.value"
                :items="methodItems"
                :disabled="machine.saving.value"
                class="w-full"
              />
            </UFormField>

            <UFormField
              label="Date d’encaissement"
              name="receivedAt"
              :error="machine.fieldErrors.value?.receivedAt"
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <UInput
                v-model="machine.receivedAt.value"
                type="date"
                :disabled="machine.saving.value"
                class="w-full"
              />
            </UFormField>

            <UFormField
              label="Montant (€)"
              name="amountCents"
              :error="machine.fieldErrors.value?.amountCents"
              :help="AMOUNT_HELP"
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <UInput
                v-model="machine.amountEuros.value"
                type="text"
                inputmode="decimal"
                placeholder="0,00"
                :disabled="machine.saving.value"
                class="w-full"
              />
            </UFormField>

            <UFormField
              label="Référence (optionnel)"
              name="reference"
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <UInput
                v-model="machine.reference.value"
                type="text"
                :disabled="machine.saving.value"
                :max-length="120"
                class="w-full"
              />
            </UFormField>

            <UFormField
              label="Note (optionnel)"
              name="providerNote"
              help="N’écrivez pas de données de santé dans cette note."
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <UTextarea
                v-model="machine.providerNote.value"
                :rows="3"
                :disabled="machine.saving.value"
                :max-length="500"
                class="w-full"
              />
            </UFormField>
          </div>
        </section>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end gap-3">
        <UButton
          color="neutral"
          variant="ghost"
          :disabled="machine.saving.value"
          @click="updateOpen(false)"
        >
          Retour
        </UButton>

        <UButton
          color="primary"
          :loading="machine.saving.value"
          :disabled="machine.saving.value"
          @click="submit"
        >
          Enregistrer un paiement
        </UButton>
      </div>
    </template>
  </UModal>
</template>
