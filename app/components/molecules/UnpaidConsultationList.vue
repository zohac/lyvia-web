<script setup lang="ts">
/**
 * `phs-7-web` — la liste des consultations impayées, partagée par la fiche
 * cliente (bloc « À encaisser » de la carte Paiements) et par le parcours
 * Finance. Une seule définition de la ligne, donc un seul affichage : la date,
 * la durée et le montant du tarif (ou « Tarif indisponible »).
 *
 * Ce n'est PAS un paiement : aucune ligne ne porte d'identifiant de paiement et
 * aucune n'offre d'annulation. Elle propose seulement « Encaisser ».
 */
import { computed } from 'vue'
import type { ConsultationPricePlanById } from '../../features/calendar/presentation/appointment-pricing'
import { getConsultationPricePlan } from '../../features/calendar/presentation/appointment-pricing'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { formatAppointmentDateTime } from '../../features/manual-payments/domain/appointment-date-label'
import type { ManualPaymentAppointment } from '../../features/manual-payments/domain/unpaid-consultations'

const props = withDefaults(
  defineProps<{
    consultations: ManualPaymentAppointment[]
    /**
     * Autorisation d'encaisser. **Obligatoire** : un CAP-7 ne doit pas être
     * fail-open — sans franchise active, la liste s'affiche sans action.
     */
    canCollect: boolean
    consultationPricePlansById?: ConsultationPricePlanById
    timeZone?: string
    /** Titre du bloc. Finance et fiche cliente ne nomment pas la même chose. */
    title?: string
    /**
     * Message d'état vide. Absent (`null`), le bloc ne rend rien quand il n'y a
     * aucune consultation : la fiche cliente n'a pas de place à occuper.
     */
    emptyLabel?: string | null
    /**
     * `true` seulement quand l'état de la franchise est **connu** et inactif :
     * pendant la lecture (`unknown`), aucune phrase ne doit flasher — et elle
     * est rendue UNE fois au niveau du bloc, jamais sous chaque ligne.
     */
    showFranchiseMessage?: boolean
  }>(),
  {
    consultationPricePlansById: () => ({}),
    timeZone: 'Europe/Paris',
    title: 'À encaisser',
    emptyLabel: null,
    showFranchiseMessage: false
  }
)

const emit = defineEmits<{
  (event: 'collect', appointment: ManualPaymentAppointment): void
}>()

function dateLabel(consultation: ManualPaymentAppointment): string | null {
  return formatAppointmentDateTime(consultation.startAt, props.timeZone)
}

function amountLabel(consultation: ManualPaymentAppointment): string {
  const plan = getConsultationPricePlan(consultation, props.consultationPricePlansById)
  return plan ? formatCurrency(plan.amountCents) : 'Tarif indisponible'
}

function collectLabel(consultation: ManualPaymentAppointment): string {
  const date = dateLabel(consultation)
  return date
    ? `Encaisser la consultation du ${date}`
    : 'Encaisser la consultation'
}

const hasConsultations = computed(() => props.consultations.length > 0)
</script>

<template>
  <section
    v-if="hasConsultations || emptyLabel"
    class="rounded-lg border border-[color:var(--color-sunset-200)] bg-[color:var(--color-sunset-50)] p-4"
    data-unpaid-consultations
  >
    <h3 class="text-xs font-bold uppercase tracking-wider text-[color:var(--color-sunset-700)]">
      {{ title }}
    </h3>

    <p
      v-if="showFranchiseMessage"
      class="mt-2 text-sm text-[color:var(--color-text-secondary)]"
      data-franchise-message
    >
      Déclarez votre franchise en base de TVA pour encaisser un paiement manuel.
    </p>

    <p
      v-if="!hasConsultations"
      class="mt-2 text-sm text-[color:var(--color-text-secondary)]"
    >
      {{ emptyLabel }}
    </p>

    <ul
      v-else
      class="mt-3 space-y-2"
    >
      <li
        v-for="consultation in consultations"
        :key="consultation.id"
        class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[color:var(--color-sunset-200)] bg-[color:var(--color-surface-card)] p-3"
      >
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 font-medium text-[color:var(--color-text-primary)]">
            <span>{{ dateLabel(consultation) ?? 'Date inconnue' }} · {{ consultation.durationMinutes }} min</span>
            <UBadge
              color="warning"
              variant="soft"
              size="sm"
            >
              En attente
            </UBadge>
          </p>
          <p class="text-sm text-[color:var(--color-text-muted)]">
            {{ amountLabel(consultation) }}
          </p>
        </div>

        <UButton
          v-if="canCollect"
          color="primary"
          variant="soft"
          size="sm"
          icon="i-lucide-hand-coins"
          :aria-label="collectLabel(consultation)"
          @click="emit('collect', consultation)"
        >
          Encaisser
        </UButton>
      </li>
    </ul>
  </section>
</template>
