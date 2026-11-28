<template>
  <div class="space-y-6">
    <h2 class="font-serif text-[1.25rem] font-semibold leading-[var(--leading-normal)]">
      Paramètres de paiement
    </h2>

    <div
      v-if="errorMessage"
      class="rounded-[var(--radius-lg)] border border-[color:var(--color-error)] bg-[color:var(--color-surface-card)] p-6"
    >
      <p class="text-sm text-[color:var(--color-error)]">
        {{ errorMessage }}
      </p>
      <button
        class="mt-4 underline"
        @click="load()"
      >
        Réessayer
      </button>
    </div>

    <UCard
      v-else
      class="max-w-2xl bg-[color:var(--color-surface-card)]"
    >
      <div class="space-y-4">
        <div>
          <p class="text-sm font-semibold text-[color:var(--color-text-primary)]">
            Franchise en base de TVA
          </p>
          <p
            id="vat-franchise-notice"
            class="mt-1 text-[13px] text-[color:var(--color-text-secondary)]"
          >
            Cochez cette case pour déclarer que vous êtes en franchise en base de TVA.
            Cette déclaration vous engage ; Keova ne la vérifie pas.
          </p>
        </div>

        <UCheckbox
          :model-value="active"
          :disabled="loading || saving"
          :label="engagementLabel"
          aria-describedby="vat-franchise-notice"
          @update:model-value="onToggle"
        />

        <p
          v-if="active && declaredAt"
          class="text-[13px] text-[color:var(--color-text-secondary)]"
          data-testid="vat-declared-at"
        >
          Déclaration active depuis le {{ formatDate(declaredAt) }}.
        </p>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { createVatFranchise } from '../../../features/vat-franchise/createVatFranchise'
import {
  getVatFranchise,
  declareVatFranchise,
  revokeVatFranchise
} from '../../../features/vat-franchise/services/vat-franchise.service'

definePageMeta({
  layout: 'provider',
  middleware: 'auth-provider',
  pageTitle: 'Paramètres'
})

const toast = useToast()

const vat = createVatFranchise({
  get: getVatFranchise,
  declare: declareVatFranchise,
  revoke: revokeVatFranchise,
  notify: notice => toast.add(notice)
})

const { loading, saving, errorMessage, active, declaredAt, load, setDeclared } = vat

const engagementLabel = 'Je déclare être en franchise en base de TVA.'

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('fr-FR')
}

async function onToggle(value: boolean | 'indeterminate'): Promise<void> {
  if (value === 'indeterminate') return
  await setDeclared(value)
}

onMounted(() => {
  void load()
})
</script>
