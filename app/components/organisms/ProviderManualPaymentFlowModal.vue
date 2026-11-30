<script setup lang="ts">
/**
 * `phs-7-web` (Finance) — le parcours d'encaissement d'une consultation :
 * chercher une cliente, choisir sa consultation impayée, puis la modale de
 * paiement manuel existante (`phs-2-web`).
 *
 * Ce composant ne réimplémente ni le formulaire ni la conversion
 * euros → cents : il apporte la **sélection**, et délègue tout le reste. La
 * machine du parcours (`createManualPaymentEntry`) porte les états et les
 * gardes ; la modale de séance porte l'enregistrement.
 */
import { computed, watch } from 'vue'
import type { ConsultationPricePlanById } from '../../features/calendar/presentation/appointment-pricing'
import type { RecordManualPaymentResponse } from '../../features/manual-payments/api/manual-payment.contract'
import { createManualPaymentEntry } from '../../features/manual-payments/createManualPaymentEntry'
import { formatClientName } from '../../features/clients/domain/clients'
import { listProviderClients } from '../../features/clients/services/provider-clients.service'
import { getProviderClientDetail } from '../../features/clients/services/provider-client-detail.service'
import ProviderCalendarManualPaymentModal from './ProviderCalendarManualPaymentModal.vue'
import UnpaidConsultationList from '../molecules/UnpaidConsultationList.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** Index des tarifs, chargé une fois par la page Finance. */
    consultationPricePlansById?: ConsultationPricePlanById
    timeZone?: string
    /** Délai de recherche, injectable pour les tests. */
    searchDelayMs?: number
  }>(),
  {
    consultationPricePlansById: () => ({}),
    timeZone: 'Europe/Paris',
    searchDelayMs: 350
  }
)

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'recorded', payload: { appointmentId: string, response: RecordManualPaymentResponse }): void
}>()

const entry = createManualPaymentEntry({
  searchClients: query => listProviderClients({ q: query.trim() || undefined, limit: 20 }),
  loadClient: getProviderClientDetail,
  searchDelayMs: props.searchDelayMs
})

// Ouvrir la modale repart d'un parcours neuf et charge la première page de
// clientes. Le parcours ne doit jamais rouvrir sur la cliente précédente.
watch(
  () => props.open,
  (open) => {
    if (!open) return
    entry.reset()
    void entry.searchClients()
  },
  { immediate: true }
)

const isDesktop = useMediaQuery('(min-width: 1024px)', { defaultValue: true })
const isFullScreen = computed(() => !isDesktop.value)

const selectedClientName = computed(() => entry.selectedClient.value
  ? formatClientName(entry.selectedClient.value)
  : '')

function updateOpen(value: boolean) {
  if (!value) entry.reset()
  emit('update:open', value)
}

function handleRecorded(payload: { appointmentId: string, response: RecordManualPaymentResponse }) {
  // Le succès vient de la réponse 200 de la modale : la ligne disparaît
  // localement, jamais d'une relecture.
  entry.markCollected(payload.appointmentId)
  emit('recorded', payload)
  emit('update:open', false)
}

function handlePaymentOpen(value: boolean) {
  if (!value) entry.closePayment()
}
</script>

<template>
  <UModal
    :open="open && !entry.paymentOpen.value"
    :fullscreen="isFullScreen"
    title="Enregistrer un paiement"
    @update:open="updateOpen"
  >
    <template #description>
      <p class="text-sm text-[color:var(--color-text-muted)]">
        <template v-if="entry.step.value === 'client'">
          Choisissez la cliente dont vous avez encaissé une consultation.
        </template>
        <template v-else>
          {{ selectedClientName }} — choisissez la consultation à encaisser.
        </template>
      </p>
    </template>

    <template #body>
      <!-- Étape 1 : la cliente -->
      <div
        v-if="entry.step.value === 'client'"
        class="grid gap-4"
      >
        <UFormField
          label="Rechercher une cliente"
          name="clientQuery"
        >
          <div class="flex gap-2">
            <UInput
              :model-value="entry.clientQuery.value"
              placeholder="Nom, prénom ou email"
              class="w-full"
              @update:model-value="entry.setClientQuery"
            />
            <UButton
              color="primary"
              variant="soft"
              :loading="entry.clientsPending.value"
              @click="entry.searchClients()"
            >
              Rechercher
            </UButton>
          </div>
        </UFormField>

        <UAlert
          v-if="entry.noUnpaidMessage.value"
          color="info"
          variant="soft"
          :description="entry.noUnpaidMessage.value"
          icon="i-lucide-info"
        />

        <UAlert
          v-if="entry.consultationsErrorMessage.value"
          color="error"
          variant="soft"
          :description="entry.consultationsErrorMessage.value"
          icon="i-lucide-alert-circle"
        />

        <UAlert
          v-if="entry.clientsErrorMessage.value"
          color="error"
          variant="soft"
          :description="entry.clientsErrorMessage.value"
          icon="i-lucide-alert-circle"
        />

        <p
          v-if="entry.consultationsPending.value"
          class="text-sm text-[color:var(--color-text-muted)]"
          data-client-detail-pending
        >
          Chargement des consultations…
        </p>

        <div
          v-if="entry.clientsPending.value"
          class="space-y-2"
        >
          <USkeleton class="h-12 w-full" />
          <USkeleton class="h-12 w-full" />
        </div>

        <div
          v-else-if="entry.clients.value.length === 0"
          class="py-6 text-center text-sm text-[color:var(--color-text-muted)]"
        >
          Aucune cliente ne correspond à cette recherche.
        </div>

        <div
          v-else
          class="space-y-2"
        >
          <UButton
            v-for="client in entry.clients.value"
            :key="client.clientProfileId"
            variant="soft"
            color="neutral"
            block
            class="justify-start"
            :disabled="entry.consultationsPending.value"
            @click="entry.openClient(client)"
          >
            {{ formatClientName(client) }} — {{ client.email }}
          </UButton>
        </div>
      </div>

      <!-- Étape 2 : la consultation impayée -->
      <div
        v-else
        class="grid gap-4"
      >
        <div>
          <UButton
            variant="link"
            color="neutral"
            size="sm"
            class="px-0"
            @click="entry.backToClients"
          >
            <UIcon
              name="lucide:arrow-left"
              class="mr-1.5 h-4 w-4"
            />
            Choisir une autre cliente
          </UButton>
        </div>

        <UAlert
          v-if="entry.consultationsErrorMessage.value"
          color="error"
          variant="soft"
          :description="entry.consultationsErrorMessage.value"
          icon="i-lucide-alert-circle"
        />

        <div
          v-if="entry.consultationsPending.value"
          class="space-y-2"
        >
          <USkeleton class="h-12 w-full" />
        </div>

        <UnpaidConsultationList
          v-else
          :consultations="entry.consultations.value"
          :can-collect="true"
          :consultation-price-plans-by-id="consultationPricePlansById"
          :time-zone="timeZone"
          title="Consultations impayées"
          empty-label="Aucune consultation impayée à encaisser."
          @collect="entry.openPayment"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end">
        <UButton
          color="neutral"
          variant="ghost"
          @click="updateOpen(false)"
        >
          Fermer
        </UButton>
      </div>
    </template>
  </UModal>

  <ProviderCalendarManualPaymentModal
    :open="entry.paymentOpen.value"
    :appointment="entry.selectedConsultation.value"
    :time-zone="timeZone"
    :consultation-price-plans-by-id="consultationPricePlansById"
    @update:open="handlePaymentOpen"
    @recorded="handleRecorded"
  />
</template>
