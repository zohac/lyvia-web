<script setup lang="ts">
/* eslint-disable vue/no-mutating-props --
 * `machine` n'est pas un état de prop : c'est l'objet de refs que
 * `createManualPaymentForm` construit et que la modale possède. `v-model` sur
 * `machine.<champ>.value` écrit la ref du parent — exactement ce que faisait le
 * template de chaque modale avant l'extraction. La règle ne voit pas à travers
 * la prop et lit cette écriture comme une mutation directe du prop.
 */
/**
 * Corps partagé du formulaire de paiement manuel (`phs-2-web` séance,
 * `phs-5-web` programme).
 *
 * Extraction de revue : les deux modales rendaient les cinq mêmes champs,
 * l'alerte et leurs aides, mot pour mot. La machine
 * (`createManualPaymentForm`) était déjà commune ; le markup, lui, était copié,
 * et la copie avait déjà divergé (`fullscreen` mobile absent côté programme).
 * La molécule ne porte donc aucune règle : elle rend l'état de la machine et
 * laisse la modale fournir son sujet (la séance, le programme) par le slot
 * `identity`.
 */
import type { ManualPaymentFormState } from '../../features/manual-payments/createManualPayment'
import type { ManualPaymentMethod } from '../../features/manual-payments/api/manual-payment.contract'
import { MANUAL_PAYMENT_METHOD_LABELS } from '../../features/manual-payments/api/manual-payment.contract'

defineProps<{
  /** La machine du formulaire : source de vérité des champs et de leurs erreurs. */
  machine: ManualPaymentFormState
  /** Aide sous le champ montant (tarif connu, ou saisie libre). */
  amountHelp: string
}>()

/** Libellés du contrat API → `items` du sélecteur (une seule source). */
const methodItems = (Object.keys(MANUAL_PAYMENT_METHOD_LABELS) as ManualPaymentMethod[])
  .map(value => ({ label: MANUAL_PAYMENT_METHOD_LABELS[value], value }))
</script>

<template>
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
        <!-- Le sujet du paiement (séance, programme) : propre à chaque modale. -->
        <slot name="identity" />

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
          :help="amountHelp"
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
