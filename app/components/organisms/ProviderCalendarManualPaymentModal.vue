<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProviderAppointmentListItem } from '../../features/calendar/api/calendar.contract'
import type { ConsultationPricePlanById } from '../../features/calendar/presentation/appointment-pricing'
import { getConsultationPricePlan } from '../../features/calendar/presentation/appointment-pricing'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { createManualPayment } from '../../features/manual-payments/createManualPayment'
import { recordManualPayment } from '../../features/manual-payments/services/manual-payment.service'
import type { RecordManualPaymentResponse } from '../../features/manual-payments/api/manual-payment.contract'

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

const prefillAmountCents = computed(() => {
  const appointment = props.appointment
  if (!appointment || appointment.type !== 'consultation') return null
  const plan = getConsultationPricePlan(appointment, props.consultationPricePlansById ?? {})
  return plan?.amountCents ?? null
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

// Réinitialise la machine quand la séance change (nouveau formulaire).
watch(
  () => props.appointment?.id,
  () => {
    machine.reset()
    // Ré-applique le pré-remplissage après reset (reset utilise la valeur initiale
    // capturée à la création ; on force la valeur courante).
    if (prefillAmountCents.value != null) {
      machine.amountEuros.value = (prefillAmountCents.value / 100).toFixed(2).replace('.', ',')
    }
  }
)

const isDesktop = useMediaQuery('(min-width: 1024px)', { defaultValue: true })
const isFullScreen = computed(() => !isDesktop.value)

function updateOpen(value: boolean) {
  if (machine.saving.value) return
  emit('update:open', value)
}

async function submit() {
  if (machine.saving.value) return
  const result = await machine.submit()
  if (result.ok) {
    const appointment = props.appointment
    if (appointment) {
      emit('recorded', { appointmentId: appointment.id, response: result.response })
    }
    emit('update:open', false)
  }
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
          {{ appointment.firstname }} {{ appointment.lastname }} · {{ appointment.durationMinutes }} min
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
            <!-- Mode -->
            <div class="grid gap-2">
              <label class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Mode de paiement
              </label>
              <USelect
                v-model="machine.method.value"
                :items="[
                  { label: 'Virement', value: 'bank_transfer' },
                  { label: 'Chèque', value: 'cheque' },
                  { label: 'Espèces', value: 'cash' }
                ]"
                :disabled="machine.saving.value"
              />
            </div>

            <!-- Date d'encaissement -->
            <div class="grid gap-2">
              <label class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Date d'encaissement
              </label>
              <UInput
                v-model="machine.receivedAt.value"
                type="date"
                :disabled="machine.saving.value"
              />
            </div>

            <!-- Montant -->
            <div class="grid gap-2">
              <label class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Montant (€)
              </label>
              <UInput
                v-model="machine.amountEuros.value"
                type="text"
                inputmode="decimal"
                placeholder="0,00"
                :disabled="machine.saving.value"
              />
              <p
                v-if="machine.fieldErrors.value?.amountCents"
                class="text-xs font-bold text-[color:var(--color-error-600)]"
              >
                {{ machine.fieldErrors.value.amountCents }}
              </p>
              <p
                v-if="prefillAmountCents != null"
                class="text-xs text-[color:var(--color-text-muted)]"
              >
                Tarif de la séance : {{ formatCurrency(prefillAmountCents) }} (modifiable)
              </p>
            </div>

            <!-- Référence -->
            <div class="grid gap-2">
              <label class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Référence (optionnel)
              </label>
              <UInput
                v-model="machine.reference.value"
                type="text"
                :disabled="machine.saving.value"
                maxlength="120"
              />
            </div>

            <!-- Note -->
            <div class="grid gap-2">
              <label class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                Note (optionnel)
              </label>
              <UTextarea
                v-model="machine.providerNote.value"
                :rows="3"
                :disabled="machine.saving.value"
                maxlength="500"
              />
              <p class="text-xs text-[color:var(--color-text-muted)]">
                N'écrivez pas de données de santé dans cette note.
              </p>
            </div>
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
          Enregistrer le paiement
        </UButton>
      </div>
    </template>
  </UModal>
</template>
