<template>
  <div
    class="flex items-center justify-between gap-4 rounded-lg border p-4 transition-colors"
    :class="lineClasses"
  >
    <div class="flex min-w-0 flex-1 items-start gap-3">
      <!-- Status icon -->
      <div
        class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center"
        :class="iconClasses"
      >
        <UIcon
          v-if="isCancelled"
          name="lucide:ban"
          class="h-5 w-5"
        />
        <UIcon
          v-else-if="payment.status === 'succeeded'"
          name="lucide:check-circle"
          class="h-5 w-5"
        />
        <UIcon
          v-else-if="payment.status === 'failed'"
          name="lucide:x-circle"
          class="h-5 w-5"
        />
        <UIcon
          v-else
          name="lucide:clock"
          class="h-5 w-5"
        />
      </div>

      <div class="min-w-0 flex-1">
        <!-- Amount + Date -->
        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span class="font-semibold text-[color:var(--color-text-primary)]">
            {{ formattedAmount }}
          </span>
          <span class="text-sm text-[color:var(--color-text-muted)]">
            {{ formattedDate }}
          </span>
          <span
            v-if="methodLabel"
            class="text-xs font-medium text-[color:var(--color-text-muted)]"
          >
            · {{ methodLabel }}
          </span>
        </div>

        <!-- Net payout ("Vous recevez") - provider view only (HF18) -->
        <p
          v-if="showNet"
          class="mt-1 text-xs text-[color:var(--color-text-muted)]"
        >
          Vous recevez
          <span class="font-medium text-[color:var(--color-success-600)]">
            {{ formattedNet }}
          </span>
        </p>

        <!-- A cancelled payment is not a cash-in: say it, never announce money received. -->
        <p
          v-if="isCancelled"
          class="mt-1 text-xs text-[color:var(--color-text-muted)]"
        >
          Paiement annulé — non encaissé
        </p>

        <!-- Receipt link -->
        <div
          v-if="!isCancelled && !isManual"
          class="mt-1 flex items-center gap-2 text-xs"
        >
          <UButton
            v-if="payment.receiptUrl"
            :to="payment.receiptUrl"
            external
            target="_blank"
            rel="noopener noreferrer"
            variant="link"
            size="xs"
            class="h-auto p-0 text-xs"
          >
            Voir le reçu
            <UIcon
              name="lucide:external-link"
              class="ml-1 h-3 w-3"
            />
          </UButton>
          <span
            v-else
            class="text-[color:var(--color-brand-muted)]"
          >
            Reçu non disponible
          </span>
        </div>
      </div>
    </div>

    <!-- Status badge -->
    <UBadge
      :color="statusMeta.color"
      variant="soft"
      class="shrink-0"
    >
      {{ statusMeta.label }}
    </UBadge>
  </div>
</template>

<script setup lang="ts">
import type { PaymentDisplayItem } from '../../features/clients/api/clients.contract'
import {
  formatAmountCents,
  formatPaymentDate
} from '../../features/clients/domain/clients'
import { paymentMethodLabel } from '../../features/manual-payments/api/manual-payment.contract'
import {
  isCancelledPayment,
  resolvePaymentNetDisplay,
  resolvePaymentStatusDisplay,
  type PaymentStatusDisplay
} from '../../features/payments/domain/payment-display'

const props = withDefaults(
  defineProps<{
    payment: PaymentDisplayItem
    timezone?: string
  }>(),
  {
    timezone: 'Europe/Paris'
  }
)

// A manual payment keeps `status = 'succeeded'` when it is cancelled (phs-1-api
// decision b): `cancelledAt` is what makes the line « Annulée ».
const isCancelled = computed(() => isCancelledPayment(props.payment))
const isManual = computed(() => props.payment.source === 'manual')

// The badge label/tone and the "cancelled" precedence live in the domain: the
// same resolution serves this line, the provider table and the client panel.
// `neutral` only ever means « En attente » here (a failed payment is `danger`,
// a cancelled one `danger` too), and this line has always shown that badge in
// `warning`: the shared tone must not repaint it.
const BADGE_COLOR: Record<PaymentStatusDisplay['tone'], 'success' | 'error' | 'warning'> = {
  success: 'success',
  danger: 'error',
  neutral: 'warning'
}

const statusDisplay = computed(() => resolvePaymentStatusDisplay(props.payment))
const statusMeta = computed(() => ({
  label: statusDisplay.value.label,
  color: BADGE_COLOR[statusDisplay.value.tone]
}))
const formattedAmount = computed(() => formatAmountCents(props.payment.amountCents, props.payment.currency))
const formattedDate = computed(() => {
  if (isCancelled.value && props.payment.cancelledAt) {
    return formatPaymentDate(props.payment.cancelledAt, props.timezone)
  }
  // For a manual payment, prefer the collection date when present.
  const iso = props.payment.receivedAt ?? props.payment.createdAt
  return formatPaymentDate(iso, props.timezone)
})
// `null` method = Stripe: no mode to display on the line (it is a card payment,
// saying so on every row is noise). The label itself has one implementation,
// shared with the cancellation drawer and modal (`phs-3-web`).
const methodLabel = computed(() => {
  if (!isManual.value) return null
  return paymentMethodLabel(props.payment)
})

// HF18: the net payout ("Vous recevez") is provider-only data. Show it whenever
// the field is present in the payload (fiche client) — never for client-facing
// listings, where the field is absent so platform fees stay hidden.
// A manual payment always has net = amount (fees are zero by constraint): never "—".
// A cancelled payment receives nothing, so it is never shown as a net payout.
const netDisplay = computed(() => resolvePaymentNetDisplay(props.payment))
const showNet = computed(() => {
  const display = netDisplay.value
  return display.kind === 'net' || display.kind === 'unknown'
})
const formattedNet = computed(() => {
  const display = netDisplay.value
  return display.kind === 'net'
    ? formatAmountCents(display.cents, props.payment.currency)
    : '—'
})

const lineClasses = computed(() => {
  if (isCancelled.value) {
    return 'border-[color:var(--color-border-subtle)] bg-[color:var(--color-surface-muted)]'
  }
  if (props.payment.status === 'failed') {
    return 'border-[color:var(--color-error-200)] bg-[color:var(--color-error-50)]'
  }
  if (props.payment.status === 'pending') {
    return 'border-[color:var(--color-sunset-200)] bg-[color:var(--color-sunset-50)]'
  }
  return 'border-[color:var(--color-neutral-100)] bg-[color:var(--color-surface-page)]'
})

const iconClasses = computed(() => {
  if (isCancelled.value) {
    return 'text-[color:var(--color-text-muted)]'
  }
  if (props.payment.status === 'succeeded') {
    return 'text-[color:var(--color-success-600)]'
  }
  if (props.payment.status === 'failed') {
    return 'text-[color:var(--color-error-600)]'
  }
  return 'text-[color:var(--color-sunset-600)]'
})
</script>
