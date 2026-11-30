<template>
  <div class="space-y-6">
    <h2 class="font-serif text-[1.25rem] font-semibold leading-[var(--leading-normal)]">
      Paramètres de paiement
    </h2>

    <AtomsDsErrorState
      v-if="errorMessage"
      role="alert"
      :message="errorMessage"
      @retry="load()"
    />

    <!--
      La carte reste rendue quand une MUTATION échoue : un 409 « déjà déclarée »
      ne doit pas escamoter la date de la déclaration en cours. Elle est en
      revanche masquée quand la LECTURE a échoué (`stateLoaded` faux) : une case
      décochée affirmerait « pas de déclaration » alors qu'on l'ignore.
    -->
    <UCard
      v-if="stateLoaded || loading"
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
            Cette déclaration vous engage ; Keova ne la vérifie pas.
          </p>
        </div>

        <!--
          Tant que l'état n'est pas lu, aucune case n'est rendue : une case
          décochée dirait « pas de déclaration » à une praticienne qui l'a
          déclarée. Le rendu serveur n'a donc pas encore la case.
        -->
        <p
          v-if="loading && !stateLoaded"
          class="text-[13px] text-[color:var(--color-text-secondary)]"
        >
          Chargement de votre déclaration…
        </p>

        <template v-else>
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
            Déclaration active depuis le {{ formatVatDeclaredAt(declaredAt) }}.
          </p>
        </template>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import AtomsDsErrorState from '../../../components/atoms/DsErrorState.vue'
import { createVatFranchise } from '../../../features/vat-franchise/createVatFranchise'
import { formatVatDeclaredAt } from '../../../features/vat-franchise/domain/format-declared-at'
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

const { loading, saving, errorMessage, active, declaredAt, stateLoaded, load, setDeclared } = vat

const engagementLabel = 'Je déclare être en franchise en base de TVA.'

async function onToggle(value: boolean | 'indeterminate'): Promise<void> {
  if (value === 'indeterminate') return
  await setDeclared(value)
}

onMounted(() => {
  void load()
})
</script>
