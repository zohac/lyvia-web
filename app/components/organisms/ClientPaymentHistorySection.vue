<template>
  <UCard class="bg-[color:var(--color-surface-card)]">
    <!-- Collapsible header -->
    <template #header>
      <button
        type="button"
        class="flex w-full items-center justify-between gap-4"
        :aria-expanded="isExpanded"
        :aria-controls="sectionId"
        @click="toggleExpanded"
      >
        <h2 class="font-semibold text-[color:var(--color-text-primary)]">
          Paiements
        </h2>
        <div class="flex items-center gap-3">
          <span
            v-if="!loading"
            class="text-sm text-[color:var(--color-text-muted)]"
          >
            {{ totalLabel }}
          </span>
          <UIcon
            name="lucide:chevron-down"
            class="h-5 w-5 text-[color:var(--color-brand-muted)] transition-transform duration-200"
            :class="{ 'rotate-180': isExpanded }"
          />
        </div>
      </button>
    </template>

    <!-- Collapsible content -->
    <div
      v-show="isExpanded"
      :id="sectionId"
    >
      <!-- Filters -->
      <PaymentFilters
        :status="statusFilter"
        class="mb-4"
        @update:status="handleStatusChange"
      />

      <!-- « À encaisser » — une consultation impayée n'est PAS un paiement -->
      <UnpaidConsultationList
        v-if="collections.length > 0"
        :consultations="collections"
        :consultation-price-plans-by-id="consultationPricePlansById"
        :time-zone="timezone"
        :can-collect="canCollect"
        :show-franchise-message="showFranchiseMessage"
        class="mb-4"
        @collect="emit('collect', $event)"
      />

      <!-- Loading skeleton -->
      <div
        v-if="loading"
        class="space-y-3"
      >
        <div
          v-for="index in 3"
          :key="`payment-skeleton-${index}`"
          class="flex items-center justify-between gap-4 rounded-lg border border-[color:var(--color-neutral-100)] bg-[color:var(--color-surface-page)] p-4"
        >
          <div class="space-y-2">
            <USkeleton class="h-4 w-24" />
            <USkeleton class="h-3 w-32" />
          </div>
          <USkeleton class="h-6 w-16 rounded-full" />
        </div>
      </div>

      <!-- Error state -->
      <UAlert
        v-else-if="errorMessage"
        color="error"
        variant="soft"
        :description="errorMessage"
        icon="i-lucide-alert-circle"
      />

      <!-- Empty state -->
      <div
        v-else-if="payments.length === 0"
        class="flex flex-col items-center justify-center gap-3 py-8 text-center"
      >
        <div class="flex h-12 w-12 items-center justify-center rounded-full bg-[color:var(--color-surface-muted)]">
          <UIcon
            name="lucide:credit-card"
            class="h-6 w-6 text-[color:var(--color-brand-muted)]"
          />
        </div>
        <p class="text-sm text-[color:var(--color-text-muted)]">
          {{ emptyStateLabel }}
        </p>
      </div>

      <!-- Payments list -->
      <div
        v-else
        class="space-y-3"
      >
        <div
          v-for="payment in payments"
          :key="payment.id"
          class="flex items-center gap-2"
        >
          <div class="min-w-0 flex-1">
            <PaymentLine
              :payment="payment"
              :timezone="timezone"
            />
          </div>
          <UButton
            v-if="payment.source === 'manual' && !payment.cancelledAt"
            variant="ghost"
            color="error"
            size="sm"
            icon="i-lucide-ban"
            :aria-label="cancelLabel(payment)"
            @click="openCancelModal(payment)"
          >
            Annuler
          </UButton>
        </div>

        <!-- Load more button -->
        <div
          v-if="hasMore"
          class="mt-4 flex justify-center"
        >
          <UButton
            variant="soft"
            color="neutral"
            :loading="loadingMore"
            @click="handleLoadMore"
          >
            <UIcon
              name="lucide:chevrons-down"
              class="mr-2 h-4 w-4"
            />
            Charger plus
          </UButton>
        </div>
      </div>
    </div>

    <ProviderCalendarCancelManualPaymentModal
      :open="cancelModalOpen"
      :payment="cancelPayment"
      :time-zone="timezone"
      @update:open="cancelModalOpen = $event"
      @cancelled="handleCancelled"
    />
  </UCard>
</template>

<script setup lang="ts">
import type {
  PaymentStatus,
  ProviderClientPaymentItem
} from '../../features/clients/api/clients.contract'
import type { ConsultationPricePlanById } from '../../features/calendar/presentation/appointment-pricing'
import type { ManualPaymentAppointment } from '../../features/manual-payments/domain/unpaid-consultations'
import { collectCoveringAppointmentIds, filterAwaitingCollection } from '../../features/manual-payments/domain/unpaid-consultations'
import { getProviderClientPayments } from '../../features/clients/services/provider-client-payments.service'
import { mapProviderClientsErrorToMessage } from '../../features/clients/api/clients-error'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import PaymentFilters from '../molecules/PaymentFilters.vue'
import PaymentLine from '../molecules/PaymentLine.vue'
import UnpaidConsultationList from '../molecules/UnpaidConsultationList.vue'
import ProviderCalendarCancelManualPaymentModal from './ProviderCalendarCancelManualPaymentModal.vue'

const props = withDefaults(
  defineProps<{
    /**
     * Client profile ID for fetching payments.
     */
    clientProfileId: string
    /**
     * Timezone for date formatting.
     */
    timezone?: string
    /**
     * Initial expanded state.
     */
    defaultExpanded?: boolean
    /**
     * Consultations impayées de la cliente, déjà calculées par la fiche.
     * Affichées dans « À encaisser » : elles ne comptent PAS dans les paiements.
     */
    consultations?: ManualPaymentAppointment[]
    /** Index des tarifs, pour afficher le montant de chaque consultation. */
    consultationPricePlansById?: ConsultationPricePlanById
    /**
     * Franchise en base de TVA active. **Obligatoire** : faux, les
     * consultations restent visibles mais aucune n'offre « Encaisser »
     * (CAP-7, fail-closed).
     */
    canCollect: boolean
    /** `true` seulement quand la franchise est connue et inactive. */
    showFranchiseMessage?: boolean
  }>(),
  {
    timezone: 'Europe/Paris',
    defaultExpanded: true,
    consultations: () => [],
    consultationPricePlansById: () => ({}),
    showFranchiseMessage: false
  }
)

const emit = defineEmits<{
  (event: 'cancelled', payload: { paymentId: string, cancelledAt: string, appointmentId: string | null }): void
  (event: 'collect', appointment: ManualPaymentAppointment): void
}>()

const sectionId = useId()
const isExpanded = ref(props.defaultExpanded)

// Filters
const statusFilter = ref<PaymentStatus | undefined>(undefined)

// Data state
const payments = ref<ProviderClientPaymentItem[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(true)
const loadingMore = ref(false)
const errorMessage = ref<string | null>(null)

const cancelPayment = ref<ProviderClientPaymentItem | null>(null)
const cancelModalOpen = ref(false)

// Pagination
const PAGE_SIZE = 20
const hasMore = computed(() => nextCursor.value !== null)

/**
 * « À encaisser » : les consultations impayées qui ne sont pas déjà portées par
 * un paiement **en attente**. L'ensemble des séances couvertes est accumulé à
 * chaque lecture réussie — un filtre remplace la page et une lecture en échec
 * vide la liste, mais aucun des deux ne doit ré-offrir une consultation déjà
 * couverte (fail-open interdit).
 */
const coveredAppointmentIds = ref<Set<string>>(new Set())

const collections = computed(() => filterAwaitingCollection(props.consultations, coveredAppointmentIds.value))

function rememberCoveringPayments(items: ProviderClientPaymentItem[]): void {
  const covering = collectCoveringAppointmentIds(items)
  if (covering.size === 0) return
  coveredAppointmentIds.value = new Set([...coveredAppointmentIds.value, ...covering])
}

// Labels
const totalLabel = computed(() => {
  const count = payments.value.length
  if (count === 0) return 'Aucun paiement'
  return `${count} ${count === 1 ? 'paiement' : 'paiements'}`
})

const emptyStateLabel = computed(() => {
  if (statusFilter.value) {
    return 'Aucun paiement ne correspond au filtre'
  }
  return 'Aucun paiement enregistré'
})

function toggleExpanded(): void {
  isExpanded.value = !isExpanded.value
}

async function fetchPayments(cursor?: string): Promise<void> {
  if (cursor) {
    loadingMore.value = true
  } else {
    loading.value = true
    payments.value = []
  }
  errorMessage.value = null

  try {
    const response = await getProviderClientPayments(props.clientProfileId, {
      status: statusFilter.value,
      limit: PAGE_SIZE,
      cursor
    })

    if (cursor) {
      payments.value = [...payments.value, ...response.items]
    } else {
      payments.value = response.items
    }
    nextCursor.value = response.page.nextCursor
    rememberCoveringPayments(response.items)
  } catch (err) {
    errorMessage.value = mapProviderClientsErrorToMessage(err, 'Impossible de charger les paiements.')
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function handleStatusChange(value: PaymentStatus | undefined): void {
  statusFilter.value = value
  fetchPayments()
}

function handleLoadMore(): void {
  if (nextCursor.value) {
    fetchPayments(nextCursor.value)
  }
}

function openCancelModal(payment: ProviderClientPaymentItem): void {
  cancelPayment.value = payment
  cancelModalOpen.value = true
}

/**
 * Nom accessible du bouton : la liste peut porter plusieurs lignes, un simple
 * « Annuler » ne dit pas laquelle (lecteur d'écran). Le montant et la date sont
 * exactement ce que la ligne affiche.
 */
function cancelLabel(payment: ProviderClientPaymentItem): string {
  return `Annuler le paiement de ${formatCurrency(payment.amountCents)}`
}

async function handleCancelled(payload: { paymentId: string, cancelledAt: string }): Promise<void> {
  cancelModalOpen.value = false
  // Mise à jour locale : marquer la ligne annulée.
  const index = payments.value.findIndex(p => p.id === payload.paymentId)
  if (index !== -1) {
    const current = payments.value[index]
    if (current) {
      payments.value[index] = { ...current, cancelledAt: payload.cancelledAt }
    }
  }
  cancelPayment.value = null
  const cancelledItem = index !== -1 ? payments.value[index] : null
  emit('cancelled', { paymentId: payload.paymentId, cancelledAt: payload.cancelledAt, appointmentId: cancelledItem?.appointmentId ?? null })
}

// Initial fetch
onMounted(() => {
  fetchPayments()
})

defineExpose({ reload: () => fetchPayments() })
</script>
