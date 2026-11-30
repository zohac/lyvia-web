<script setup lang="ts">
import { computed, watch } from 'vue'
import {
  CANCEL_PAYMENT_REASON_MAX_LENGTH,
  paymentMethodLabel,
  type AppointmentPaymentItem
} from '../../features/manual-payments/api/manual-payment.contract'
import { createCancelManualPayment } from '../../features/manual-payments/createCancelManualPayment'
import { cancelManualPayment } from '../../features/manual-payments/services/manual-payment.service'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { formatPaymentDate } from '../../features/clients/domain/clients'
import type { ProviderClientPaymentItem } from '../../features/clients/api/clients.contract'

const props = withDefaults(
  defineProps<{
    open: boolean
    payment: (AppointmentPaymentItem & { appointmentId?: string | null }) | (ProviderClientPaymentItem) | null
    /** Fuseau du calendrier : le tiroir et le modal datent le paiement pareil. */
    timeZone?: string
  }>(),
  {
    timeZone: 'Europe/Paris'
  }
)

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'cancelled', payload: { paymentId: string, cancelledAt: string }): void
}>()

const toast = useToast()

const machine = createCancelManualPayment({
  cancel: async (paymentId, reason) => cancelManualPayment(paymentId, { reason }),
  notify: (notice) => { toast.add(notice as never) }
})

watch(
  () => props.payment?.id,
  () => {
    machine.reset()
  }
)

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) machine.reset()
  }
)

const paymentLabel = computed(() => {
  const payment = props.payment
  if (!payment) return 'Paiement'
  return `${paymentMethodLabel(payment)} · ${formatCurrency(payment.amountCents)}`
})

/**
 * Un paiement de programme n'a pas de séance : `appointment_id` est `NULL` dans
 * la ligne `payments` (l'`INSERT` du paiement de programme omet la colonne), et
 * `ProviderClientPaymentHistoryItemDto` n'expose aucun marqueur de programme —
 * c'est donc le seul discriminant du contrat. Un `AppointmentPaymentItem` (le
 * tiroir du calendrier) ne porte pas la clé du tout, d'où le test de présence.
 *
 * Le message qui en découle est une décision PO : l'annulation d'un paiement de
 * programme annule l'abonnement et **laisse couvertes** les séances déjà
 * réservées. Le dire « dues » les déclarerait impayées — ce que l'API ne fait
 * pas.
 */
const isProgramPayment = computed(() => {
  const payment = props.payment as { appointmentId?: string | null } | null
  if (!payment) return false
  if ('appointmentId' in payment) {
    return payment.appointmentId == null
  }
  return false
})

const reasonHelp = `Motif obligatoire (maximum ${CANCEL_PAYMENT_REASON_MAX_LENGTH} caractères).`

async function submit() {
  if (machine.saving.value) return
  // L'identifiant est capturé AVANT l'attente : une liste qui se rafraîchit
  // pendant la requête ne doit pas annuler le paiement d'une autre séance.
  const paymentId = props.payment?.id ?? null
  if (!paymentId) return
  const result = await machine.submit(paymentId)
  if (!result.ok) return
  emit('cancelled', { paymentId: result.response.paymentId, cancelledAt: result.response.cancelledAt })
  emit('update:open', false)
}

function updateOpen(value: boolean) {
  if (machine.saving.value) return
  emit('update:open', value)
}
</script>

<template>
  <UModal
    :open="open"
    :dismissible="!machine.saving.value"
    title="Annuler ce paiement"
    @update:open="updateOpen"
  >
    <template #description>
      <p class="text-sm text-[color:var(--color-text-muted)]">
        <template v-if="isProgramPayment">
          Action irréversible. L'abonnement est annulé ; les séances déjà réservées restent couvertes. Le paiement reste affiché, marqué « annulé ».
        </template>
        <template v-else>
          Action irréversible. Le paiement reste affiché, marqué « annulé », et la séance repasse à « impayée ».
        </template>
      </p>
    </template>

    <template #body>
      <div class="grid gap-4">
        <UAlert
          v-if="machine.errorMessage.value"
          color="error"
          variant="soft"
          title="Action impossible"
          :description="machine.errorMessage.value"
          icon="i-lucide-alert-circle"
        />

        <p
          v-if="payment"
          class="text-sm text-[color:var(--color-text-secondary)]"
        >
          {{ paymentLabel }}
          <template v-if="payment.receivedAt">
            · reçu le {{ formatPaymentDate(payment.receivedAt, timeZone) }}
          </template>
        </p>

        <UFormField
          label="Motif d’annulation"
          name="reason"
          required
          :error="machine.fieldErrors.value?.reason"
          :help="reasonHelp"
          :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
        >
          <UTextarea
            v-model="machine.reason.value"
            :rows="3"
            :disabled="machine.saving.value"
            :maxlength="CANCEL_PAYMENT_REASON_MAX_LENGTH"
            class="w-full"
          />
        </UFormField>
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
          color="error"
          :loading="machine.saving.value"
          :disabled="machine.saving.value || machine.reason.value.trim().length === 0"
          @click="submit"
        >
          Annuler le paiement
        </UButton>
      </div>
    </template>
  </UModal>
</template>
