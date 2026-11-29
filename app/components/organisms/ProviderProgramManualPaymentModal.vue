<script setup lang="ts">
/**
 * `phs-5-web` (CAP-2) — formulaire de paiement manuel d'un programme.
 *
 * Réutilise le noyau de `phs-2-web` : la machine (`createManualPaymentForm` via
 * `createManualProgramPayment`), la conversion euros ↔ cents, les codes d'erreur
 * nommés et le corps de formulaire partagé
 * (`components/molecules/ManualPaymentFormFields.vue`). Seul le **sujet** change :
 * un sélecteur de programme dont le prix pré-remplit le montant.
 */
import { computed, ref, watch } from 'vue'
import type { ProgramResponse } from '../../features/programs/api/programs.contract'
import { formatCurrency } from '../../features/analytics/helpers/format-kpi'
import { createManualProgramPayment } from '../../features/manual-payments/createManualPayment'
import { recordManualProgramPayment } from '../../features/manual-payments/services/manual-payment.service'
import type { RecordManualProgramPaymentResponse } from '../../features/manual-payments/api/manual-payment.contract'
import ManualPaymentFormFields from '../molecules/ManualPaymentFormFields.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    clientProfileId: string
    /** Nom de la cliente, rendu dans la description : un enregistrement financier dit POUR QUI. */
    clientName?: string
    /** Programmes actifs de la praticienne, déjà filtrés par la page. */
    programs?: ProgramResponse[]
  }>(),
  {
    clientName: '',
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

/**
 * Tarif du programme sélectionné. Un programme sans prix (`priceCents` nul ou
 * non positif) ne pré-remplit **rien** : le champ reste vide et obligatoire,
 * jamais un montant inventé.
 */
const prefillAmountCents = computed(() => {
  const price = selectedProgram.value?.priceCents
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null
  return price
})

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

// Les programmes arrivent après le montage de la page (deux GET) : le premier
// sélectionné prend le premier prix connu.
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

// Changer de programme, c'est changer de sujet : nouveau formulaire, nouveau
// tarif pré-rempli.
watch(selectedProgramId, () => {
  machine.reset()
  machine.setPrefill(prefillAmountCents.value)
})

// Le prix peut arriver après l'ouverture (liste chargée en parallèle) : il
// pré-remplit sans écraser une saisie modifiée.
watch(prefillAmountCents, (cents) => {
  machine.setPrefill(cents)
})

const AMOUNT_HELP = computed(() => prefillAmountCents.value == null
  ? 'Montant encaissé hors Stripe, en euros.'
  : `Tarif du programme : ${formatCurrency(prefillAmountCents.value)} (modifiable).`)

/**
 * Ce que l'enregistrement fait, et POUR QUI : un paiement de programme crée un
 * abonnement, et la fiche cliente ne suffit pas quand le modal la recouvre.
 * `ClientPauseModal` reçoit déjà le nom de la cliente pour la même raison.
 */
const description = computed(() => props.clientName
  ? `${props.clientName} — l’enregistrement crée l’abonnement de ce programme pour cette cliente.`
  : 'L’enregistrement crée l’abonnement de ce programme pour cette cliente.')

// Même comportement mobile que le modal de séance : six champs ne tiennent pas
// dans une boîte de dialogue de 390 px.
const isDesktop = useMediaQuery('(min-width: 1024px)', { defaultValue: true })
const isFullScreen = computed(() => !isDesktop.value)

function updateOpen(value: boolean) {
  if (machine.saving.value) return
  // Fermer remet le formulaire à neuf : le sujet (le programme) ne change pas
  // d'une ouverture à l'autre, donc rien d'autre ne le ferait et la prochaine
  // ouverture afficherait l'alerte, le montant et la note de l'essai précédent.
  // Même règle que le modal d'annulation de `phs-3-web`.
  if (!value) machine.reset()
  emit('update:open', value)
}

async function submit() {
  if (machine.saving.value) return
  const programId = selectedProgramId.value
  if (!programId) return
  const result = await machine.submit()
  if (!result.ok) return
  // Le succès vient de la réponse 200 (jamais d'une relecture) : la page reçoit
  // `recorded` avec le programme et la réponse. Le formulaire est ensuite remis
  // à neuf — contrairement au modal de séance, le sujet ne change pas d'une
  // ouverture à l'autre, donc rien d'autre ne le réinitialiserait : sans ce
  // reset, le montant, la référence et la note du paiement précédent
  // repartiraient dans un enregistrement que l'API rend inaltérable.
  const recorded = { programId, response: result.response }
  machine.reset()
  emit('recorded', recorded)
  emit('update:open', false)
}
</script>

<template>
  <UModal
    :open="open"
    :fullscreen="isFullScreen"
    :dismissible="!machine.saving.value"
    title="Enregistrer un paiement de programme"
    @update:open="updateOpen"
  >
    <template #description>
      <p class="text-sm text-[color:var(--color-text-muted)]">
        {{ description }}
      </p>
    </template>

    <template #body>
      <ManualPaymentFormFields
        :machine="machine"
        :amount-help="AMOUNT_HELP"
      >
        <template #identity>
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
        </template>
      </ManualPaymentFormFields>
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
