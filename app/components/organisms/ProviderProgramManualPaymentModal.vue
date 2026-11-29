<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProgramResponse } from '../../features/programs/api/programs.contract'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { createManualProgramPayment } from '../../features/manual-payments/createManualPayment'
import { recordManualProgramPayment } from '../../features/manual-payments/services/manual-payment.service'
import type { ManualPaymentMethod, RecordManualProgramPaymentResponse } from '../../features/manual-payments/api/manual-payment.contract'
import { MANUAL_PAYMENT_METHOD_LABELS } from '../../features/manual-payments/api/manual-payment.contract'

const props = withDefaults(
  defineProps<{
    open: boolean
    clientProfileId: string
    programs?: ProgramResponse[]
  }>(),
  {
    programs: () => []
  }
)

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'recorded', payload: { programId: string, response: RecordManualProgramPaymentResponse }): void
}>()

const toast = useToast()

const selectedProgramId = ref<string>(props.programs[0]?.id ?? '')

const selectedProgram = computed(() => props.programs.find(p => p.id === selectedProgramId.value) ?? null)

const programItems = computed(() => props.programs.map(p => ({
  label: `${p.name} — ${formatCurrency(p.priceCents)}`,
  value: p.id
})))

const prefillAmountCents = computed(() => selectedProgram.value?.priceCents ?? null)

const methodItems = (Object.keys(MANUAL_PAYMENT_METHOD_LABELS) as ManualPaymentMethod[])
  .map(value => ({ label: MANUAL_PAYMENT_METHOD_LABELS[value], value }))

const machine = createManualProgramPayment({
  record: async (fields) => {
    if (!selectedProgramId.value) throw new Error('Aucun programme sélectionné.')
    return await recordManualProgramPayment({
      programId: selectedProgramId.value,
      clientProfileId: props.clientProfileId,
      method: fields.method,
      receivedAt: fields.receivedAt,
      amountCents: fields.amountCents,
      reference: fields.reference,
      providerNote: fields.providerNote
    })
  },
  notify: (notice) => { toast.add(notice as never) },
  prefillAmountCents: prefillAmountCents.value
})

watch(
  () => props.programs,
  (list) => {
    if (!selectedProgramId.value && list.length > 0) {
      const first = list[0]
      if (first) selectedProgramId.value = first.id
    }
  },
  { immediate: true }
)

watch(selectedProgramId, () => {
  machine.reset()
  machine.setPrefill(prefillAmountCents.value)
})

watch(prefillAmountCents, (cents) => {
  machine.setPrefill(cents)
})

const AMOUNT_HELP = computed(() => prefillAmountCents.value == null
  ? 'Montant encaissé hors Stripe, en euros.'
  : `Tarif du programme : ${formatCurrency(prefillAmountCents.value)} (modifiable).`)

function updateOpen(value: boolean) {
  if (machine.saving.value) return
  emit('update:open', value)
}

async function submit() {
  if (machine.saving.value) return
  const programId = selectedProgramId.value
  if (!programId) return
  const result = await machine.submit()
  if (!result.ok) return
  emit('recorded', { programId, response: result.response })
  emit('update:open', false)
}
</script>

<template>
  <UModal
    :open="open"
    :dismissible="!machine.saving.value"
    title="Enregistrer un paiement de programme"
    @update:open="updateOpen"
  >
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
              label="Programme"
              name="programId"
              :ui="{ label: 'text-xs font-bold uppercase tracking-wider text-[color:var(--color-text-muted)]' }"
            >
              <USelect
                v-model="selectedProgramId"
                :items="programItems"
                :disabled="machine.saving.value"
                class="w-full"
              />
            </UFormField>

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
          :disabled="machine.saving.value || !selectedProgramId"
          @click="submit"
        >
          Enregistrer un paiement
        </UButton>
      </div>
    </template>
  </UModal>
</template>
