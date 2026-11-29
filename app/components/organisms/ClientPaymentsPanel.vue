<script setup lang="ts">
import { summarizeClientPayments, toClientPaymentLine } from '../../features/payments/domain/client-payment-display'
import { useClientPayments } from '../../features/payments/useClientPayments'

const list = await useClientPayments()

const lines = computed(() => list.payments.value.map(toClientPaymentLine))

// Totals only count real cash-ins: a cancelled line is listed but never
// presented as money received (phs-6-web).
const summary = computed(() => summarizeClientPayments(list.payments.value))

const lastPaymentLabel = computed(() => summary.value.lastPaymentDate ?? '—')

type StatusTone = 'success' | 'danger' | 'neutral'

function getStatusBadgeColor(tone: StatusTone): 'success' | 'error' | 'neutral' {
  if (tone === 'success') return 'success'
  if (tone === 'danger') return 'error'
  return 'neutral'
}

function getStatusDotColor(tone: StatusTone): string {
  if (tone === 'success') return 'bg-[color:var(--color-success-500)]'
  if (tone === 'danger') return 'bg-[color:var(--color-error-500)]'
  return 'bg-[color:var(--color-neutral-400)]'
}

function getStatusIconBg(tone: StatusTone): string {
  if (tone === 'success') return 'bg-[color:var(--color-success-100)]'
  if (tone === 'danger') return 'bg-[color:var(--color-error-100)]'
  return 'bg-[color:var(--color-surface-muted)]'
}

function getStatusIconColor(tone: StatusTone): string {
  if (tone === 'success') return 'text-[color:var(--color-success-600)]'
  if (tone === 'danger') return 'text-[color:var(--color-error-600)]'
  return 'text-[color:var(--color-text-muted)]'
}

function getStatusIcon(tone: StatusTone): string {
  if (tone === 'success') return 'lucide:check'
  if (tone === 'danger') return 'lucide:x'
  return 'lucide:clock'
}

function openReceipt(url: string) {
  if (!import.meta.client) return
  window.open(url, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <div class="space-y-6">
    <!-- Error State -->
    <AtomsDsErrorState
      v-if="list.errorMessage.value"
      :message="list.errorMessage.value"
      @retry="list.refresh()"
    />

    <!-- Loading State -->
    <template v-else-if="list.pending.value">
      <div class="grid gap-4 sm:grid-cols-3">
        <USkeleton
          v-for="i in 3"
          :key="i"
          class="h-24 rounded-xl"
        />
      </div>
      <UCard class="rounded-3xl bg-[color:var(--color-surface-card)]">
        <div class="space-y-4">
          <USkeleton
            v-for="i in 5"
            :key="i"
            class="h-16 w-full rounded-lg"
          />
        </div>
      </UCard>
    </template>

    <!-- Content -->
    <template v-else>
      <!-- Summary Cards -->
      <div class="grid gap-4 sm:grid-cols-3">
        <UCard class="rounded-3xl bg-[color:var(--color-surface-card)]">
          <div class="flex items-center gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-crepuscule-100">
              <UIcon
                name="lucide:receipt"
                class="h-6 w-6 text-crepuscule-600"
              />
            </div>
            <div>
              <p class="text-sm text-[color:var(--color-text-muted)]">
                Transactions
              </p>
              <p class="text-2xl font-semibold text-[color:var(--color-text-primary)]">
                {{ list.payments.value.length }}
              </p>
            </div>
          </div>
        </UCard>

        <UCard class="rounded-3xl bg-[color:var(--color-surface-card)]">
          <div class="flex items-center gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[color:var(--color-success-100)]">
              <UIcon
                name="lucide:check-circle"
                class="h-6 w-6 text-[color:var(--color-success-600)]"
              />
            </div>
            <div>
              <p class="text-sm text-[color:var(--color-text-muted)]">
                Total réglé
              </p>
              <p class="text-2xl font-semibold text-[color:var(--color-text-primary)]">
                {{ summary.totalLabel }}
              </p>
            </div>
          </div>
        </UCard>

        <UCard class="rounded-3xl bg-[color:var(--color-surface-card)]">
          <div class="flex items-center gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sunset-100">
              <UIcon
                name="lucide:calendar"
                class="h-6 w-6 text-sunset-600"
              />
            </div>
            <div>
              <p class="text-sm text-[color:var(--color-text-muted)]">
                Dernier paiement
              </p>
              <p class="text-lg font-semibold text-[color:var(--color-text-primary)]">
                {{ lastPaymentLabel }}
              </p>
            </div>
          </div>
        </UCard>
      </div>

      <!-- Empty State -->
      <UCard
        v-if="list.payments.value.length === 0"
        class="rounded-3xl bg-[color:var(--color-surface-card)]"
      >
        <AtomsDsEmptyState
          icon="i-lucide-credit-card"
          title="Aucun paiement"
          description="Vos paiements apparaîtront ici une fois que vous aurez réglé votre première consultation."
        />
      </UCard>

      <!-- Payments Table (Desktop) -->
      <UCard
        v-else
        class="hidden rounded-3xl bg-[color:var(--color-surface-card)] md:block"
      >
        <template #header>
          <div class="flex items-center justify-between">
            <h2 class="font-semibold text-[color:var(--color-text-primary)]">
              Historique des paiements
            </h2>
            <UBadge
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ list.payments.value.length }} paiement{{ list.payments.value.length > 1 ? 's' : '' }}
            </UBadge>
          </div>
        </template>

        <div class="-mx-4 -my-2 overflow-x-auto sm:-mx-6">
          <table class="min-w-full divide-y divide-[color:var(--color-border-subtle)]">
            <thead>
              <tr>
                <th class="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Date
                </th>
                <th class="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Montant
                </th>
                <th class="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Statut
                </th>
                <th class="px-6 py-3 text-right text-xs font-semibold uppercase tracking-wider text-[color:var(--color-text-muted)]">
                  Reçu
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[color:var(--color-border-subtle)]">
              <tr
                v-for="payment in lines"
                :key="payment.id"
                :data-payment-id="payment.id"
                class="transition-colors hover:bg-[color:var(--color-surface-page)]"
              >
                <td class="whitespace-nowrap px-6 py-4">
                  <div class="flex items-center gap-3">
                    <div
                      class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                      :class="getStatusIconBg(payment.status.tone)"
                    >
                      <UIcon
                        :name="payment.isCancelled ? 'lucide:ban' : getStatusIcon(payment.status.tone)"
                        class="h-5 w-5"
                        :class="payment.isCancelled ? 'text-[color:var(--color-text-muted)]' : getStatusIconColor(payment.status.tone)"
                      />
                    </div>
                    <div>
                      <p class="font-medium text-[color:var(--color-text-primary)]">
                        {{ payment.paymentDate }}
                      </p>
                      <p
                        v-if="payment.cancelledDate"
                        class="text-xs text-[color:var(--color-error-600)]"
                      >
                        Annulé le {{ payment.cancelledDate }}
                      </p>
                      <p
                        v-if="payment.methodLabel"
                        class="text-xs text-[color:var(--color-text-muted)]"
                      >
                        {{ payment.methodLabel }}
                      </p>
                    </div>
                  </div>
                </td>
                <td class="whitespace-nowrap px-6 py-4">
                  <span
                    class="text-lg font-semibold"
                    :class="payment.isCancelled
                      ? 'text-[color:var(--color-text-muted)] line-through'
                      : 'text-[color:var(--color-text-primary)]'"
                  >
                    {{ payment.amount }}
                  </span>
                </td>
                <td class="whitespace-nowrap px-6 py-4">
                  <UBadge
                    :color="getStatusBadgeColor(payment.status.tone)"
                    variant="subtle"
                    size="sm"
                  >
                    <span
                      class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full"
                      :class="getStatusDotColor(payment.status.tone)"
                    />
                    {{ payment.status.label }}
                  </UBadge>
                </td>
                <td class="whitespace-nowrap px-6 py-4 text-right">
                  <UButton
                    v-if="payment.receipt.kind === 'link'"
                    variant="soft"
                    color="neutral"
                    size="xs"
                    trailing-icon="i-lucide-external-link"
                    @click="openReceipt(payment.receipt.url)"
                  >
                    Voir le reçu
                  </UButton>
                  <span
                    v-else-if="payment.receipt.kind === 'unavailable'"
                    class="text-xs text-[color:var(--color-brand-muted)]"
                  >
                    Reçu non disponible
                  </span>
                  <span
                    v-else
                    class="text-xs text-[color:var(--color-brand-muted)]"
                  >
                    Paiement hors Stripe
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <template
          v-if="list.nextCursor.value"
          #footer
        >
          <div class="flex justify-center">
            <UButton
              variant="ghost"
              color="neutral"
              :loading="list.loadMorePending.value"
              leading-icon="i-lucide-chevron-down"
              @click="list.loadMore"
            >
              {{ list.loadMorePending.value ? 'Chargement…' : 'Charger plus' }}
            </UButton>
          </div>
          <p
            v-if="list.loadMoreErrorMessage.value"
            class="mt-2 text-center text-sm text-[color:var(--color-error-600)]"
          >
            {{ list.loadMoreErrorMessage.value }}
          </p>
        </template>
      </UCard>

      <!-- Payments Cards (Mobile) -->
      <div class="space-y-4 md:hidden">
        <h2 class="font-semibold text-[color:var(--color-text-primary)]">
          Historique des paiements
        </h2>

        <UCard
          v-for="payment in lines"
          :key="payment.id"
          :data-payment-id="payment.id"
          class="rounded-3xl bg-[color:var(--color-surface-card)]"
        >
          <div class="flex items-start justify-between gap-4">
            <div class="flex items-center gap-3">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                :class="getStatusIconBg(payment.status.tone)"
              >
                <UIcon
                  :name="payment.isCancelled ? 'lucide:ban' : getStatusIcon(payment.status.tone)"
                  class="h-5 w-5"
                  :class="payment.isCancelled ? 'text-[color:var(--color-text-muted)]' : getStatusIconColor(payment.status.tone)"
                />
              </div>
              <div>
                <p
                  class="text-lg font-semibold"
                  :class="payment.isCancelled
                    ? 'text-[color:var(--color-text-muted)] line-through'
                    : 'text-[color:var(--color-text-primary)]'"
                >
                  {{ payment.amount }}
                </p>
                <p class="text-sm text-[color:var(--color-text-muted)]">
                  {{ payment.paymentDate }}
                </p>
                <p
                  v-if="payment.methodLabel"
                  class="text-xs text-[color:var(--color-text-muted)]"
                >
                  {{ payment.methodLabel }}
                </p>
                <p
                  v-if="payment.cancelledDate"
                  class="text-xs text-[color:var(--color-error-600)]"
                >
                  Annulé le {{ payment.cancelledDate }}
                </p>
              </div>
            </div>

            <UBadge
              :color="getStatusBadgeColor(payment.status.tone)"
              variant="subtle"
              size="sm"
            >
              {{ payment.status.label }}
            </UBadge>
          </div>

          <div
            class="mt-4 flex items-center justify-between border-t border-[color:var(--color-border-subtle)] pt-4"
          >
            <span class="text-sm text-[color:var(--color-text-muted)]">Reçu</span>
            <UButton
              v-if="payment.receipt.kind === 'link'"
              variant="soft"
              color="neutral"
              size="xs"
              trailing-icon="i-lucide-external-link"
              @click="openReceipt(payment.receipt.url)"
            >
              Voir le reçu
            </UButton>
            <span
              v-else-if="payment.receipt.kind === 'unavailable'"
              class="text-xs text-[color:var(--color-brand-muted)]"
            >
              Reçu non disponible
            </span>
            <span
              v-else
              class="text-xs text-[color:var(--color-brand-muted)]"
            >
              Paiement hors Stripe
            </span>
          </div>
        </UCard>

        <div
          v-if="list.nextCursor.value"
          class="flex flex-col items-center gap-2"
        >
          <UButton
            variant="outline"
            color="neutral"
            :loading="list.loadMorePending.value"
            leading-icon="i-lucide-chevron-down"
            @click="list.loadMore"
          >
            {{ list.loadMorePending.value ? 'Chargement…' : 'Charger plus' }}
          </UButton>
          <p
            v-if="list.loadMoreErrorMessage.value"
            class="text-sm text-[color:var(--color-error-600)]"
          >
            {{ list.loadMoreErrorMessage.value }}
          </p>
        </div>
      </div>

      <!-- Info Card -->
      <UCard class="rounded-3xl bg-gradient-to-br from-crepuscule-50 to-white">
        <div class="flex items-start gap-4">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color:var(--color-surface-card)] shadow-sm">
            <UIcon
              name="lucide:info"
              class="h-5 w-5 text-crepuscule-600"
            />
          </div>
          <div>
            <h3 class="font-semibold text-[color:var(--color-text-primary)]">
              À propos des reçus
            </h3>
            <p class="mt-1 text-sm text-[color:var(--color-text-secondary)]">
              Les reçus sont générés par Stripe et peuvent prendre quelques minutes à être disponibles après un paiement réussi. Un règlement hors Stripe (virement, chèque, espèces) ne génère pas de reçu Stripe. Vous pouvez télécharger vos reçus pour vos justificatifs.
            </p>
          </div>
        </div>
      </UCard>
    </template>
  </div>
</template>
