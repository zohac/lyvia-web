/**
 * `phs-7-web` — la machine du parcours Finance, exécutée.
 *
 * Elle n'est pas un composant : « choisir une cliente, charger ses
 * consultations impayées, ouvrir la modale » est une suite d'états que les
 * tests pilotent directement, sans monter `app/pages/provider/finance.vue` et
 * sans attendre un timer (le rappel de recherche est injecté).
 *
 * Mutations tuées (vérifiées par retrait puis restauration) :
 *  - retirer le jeton de recherche → la réponse lente de « Mar » écrase « Dupont » ;
 *  - retirer le jeton de chargement de cliente → la fiche de A remplace celle de B ;
 *  - ne pas revenir au choix de cliente quand 0 payable → liste vide affichée ;
 *  - ne pas filtrer les consultations payables → une découverte est proposée ;
 *  - ne pas retirer la ligne encaissée → elle reste à encaisser après succès.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type {
  ListProviderClientsResponse,
  ProviderClientDetailAppointment,
  ProviderClientDetailResponse,
  ProviderClientListItem
} from '../../app/features/clients/api/clients.contract'
import { createManualPaymentEntry } from '../../app/features/manual-payments/createManualPaymentEntry'

function clientListItem(overrides: Partial<ProviderClientListItem> = {}): ProviderClientListItem {
  return {
    clientProfileId: 'client-1',
    firstname: 'Marie',
    lastname: 'Dupont',
    email: 'marie@example.test',
    phone: '+33600000000',
    stage: 'active',
    onboardingCallDone: true,
    currentProgramMonth: null,
    computedStatus: 'active',
    stats: {
      consultationsCompleted: 0,
      appointmentsTotal: 0,
      lastAppointmentAt: null,
      nextAppointmentAt: null
    },
    createdAt: '2026-01-01T10:00:00.000Z',
    hasScheduledDiscovery: false,
    hasActiveDiscovery: false,
    ...overrides
  }
}

function appointment(overrides: Partial<ProviderClientDetailAppointment> = {}): ProviderClientDetailAppointment {
  return {
    id: 'appt-1',
    type: 'consultation',
    status: 'scheduled',
    scheduledAt: '2026-12-01T10:00:00.000Z',
    durationMinutes: 60,
    paymentStatus: 'unpaid',
    pricePlanId: 'plan-60',
    notes: null,
    cancelledAt: null,
    cancelledByRole: null,
    cancellationReason: null,
    cancellationReasonText: null,
    ...overrides
  }
}

function clientDetail(appointments: ProviderClientDetailAppointment[]): ProviderClientDetailResponse {
  return {
    client: {
      clientProfileId: 'client-1',
      firstname: 'Marie',
      lastname: 'Dupont',
      email: 'marie@example.test',
      phone: '+33600000000',
      emailMarketingOptIn: false,
      smsMarketingOptIn: false,
      emailConsentUpdatedAt: null,
      smsConsentUpdatedAt: null,
      consentSource: 'settings'
    },
    stage: 'active',
    onboardingCallDone: true,
    program: { currentProgramMonth: null, totalMonths: 0 },
    stats: { consultationsCompleted: 0, lastAppointmentAt: null, nextConsultationAt: null },
    computedStatus: 'active',
    isActivated: true,
    pausedAt: null,
    pauseReason: null,
    timezone: 'Europe/Paris',
    appointments,
    payments: []
  }
}

function listResponse(items: ProviderClientListItem[]): ListProviderClientsResponse {
  return { items, page: { limit: 20, nextCursor: null } }
}

function machine(options: {
  searchClients?: (query: string) => Promise<ListProviderClientsResponse>
  loadClient?: (clientProfileId: string) => Promise<ProviderClientDetailResponse>
  schedule?: (callback: () => void, delayMs: number) => unknown
  cancelSchedule?: (handle: unknown) => void
} = {}) {
  const calls = { searches: [] as string[], loads: [] as string[], scheduled: [] as Array<{ callback: () => void, delayMs: number }> }
  const pending = new Map<number, () => void>()
  let nextHandle = 0
  const entry = createManualPaymentEntry({
    searchClients: async (query) => {
      calls.searches.push(query)
      return await (options.searchClients?.(query) ?? Promise.resolve(listResponse([clientListItem()])))
    },
    loadClient: async (clientProfileId) => {
      calls.loads.push(clientProfileId)
      return await (options.loadClient?.(clientProfileId) ?? Promise.resolve(clientDetail([appointment()])))
    },
    schedule: options.schedule ?? ((callback, delayMs) => {
      const handle = ++nextHandle
      pending.set(handle, callback)
      calls.scheduled.push({ callback, delayMs })
      return handle
    }),
    cancelSchedule: options.cancelSchedule ?? ((handle) => {
      pending.delete(handle as number)
    })
  })

  return { entry, calls, pending: () => [...pending.values()] }
}

describe('phs-7-web — parcours Finance (createManualPaymentEntry)', () => {
  test('la recherche est planifiée par la dépendance injectée, pas par un timer réel', () => {
    const { entry, calls } = machine()
    entry.setClientQuery('  Dupont  ')

    assert.equal(calls.scheduled.length, 1)
    assert.equal(calls.scheduled[0]?.delayMs, 350, 'délai par défaut de la recherche')
    assert.equal(calls.searches.length, 0, 'rien ne part avant le rappel')

    calls.scheduled[0]?.callback()
    assert.deepEqual(calls.searches, ['Dupont'], 'la requête est trimée')
  })

  test('deux frappes annulent le rappel précédent : une seule requête part', async () => {
    const { entry, pending } = machine()
    entry.setClientQuery('D')
    entry.setClientQuery('Du')
    entry.setClientQuery('Dupont')

    assert.equal(pending().length, 1, 'un seul rappel en attente')

    pending()[0]!()
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    assert.deepEqual(entry.clientQuery.value, 'Dupont')
    assert.equal(pending().length, 0)
  })

  test('fermer le parcours annule la recherche en attente', () => {
    const { entry, pending } = machine()
    entry.setClientQuery('Dupont')
    assert.equal(pending().length, 1)

    entry.backToClients()
    assert.equal(pending().length, 0, 'revenir au choix de cliente annule le rappel')

    entry.setClientQuery('Martin')
    entry.reset()
    assert.equal(pending().length, 0, 'reset annule le rappel')
  })

  test('dernière recherche gagnante : une réponse lente n’écrase pas la plus récente', async () => {
    let releaseFirst!: (value: ListProviderClientsResponse) => void
    const first = new Promise<ListProviderClientsResponse>((resolve) => {
      releaseFirst = resolve
    })
    let call = 0

    const { entry } = machine({
      searchClients: async () => {
        call += 1
        if (call === 1) return await first
        return listResponse([clientListItem({ clientProfileId: 'client-2', firstname: 'Jeanne' })])
      }
    })

    const slow = entry.searchClients()
    const fast = entry.searchClients()
    await fast
    releaseFirst(listResponse([clientListItem({ clientProfileId: 'client-1', firstname: 'Marie' })]))
    await slow

    assert.deepEqual(entry.clients.value.map(client => client.clientProfileId), ['client-2'])
  })

  test('un échec de recherche affiche le message de la liste, pas le texte de l’API', async () => {
    const { entry } = machine({
      searchClients: async () => { throw new Error('réseau') }
    })
    await entry.searchClients()
    assert.equal(entry.clientsErrorMessage.value, 'Impossible de charger la liste des clientes.')
    assert.deepEqual(entry.clients.value, [])
  })

  test('choisir une cliente avec une consultation impayée ouvre l’étape consultation', async () => {
    const { entry, calls } = machine({
      loadClient: async () => clientDetail([
        appointment({ id: 'appt-1' }),
        appointment({ id: 'appt-paid', paymentStatus: 'paid' }),
        appointment({ id: 'appt-discovery', type: 'discovery' })
      ])
    })

    await entry.openClient(clientListItem())

    assert.deepEqual(calls.loads, ['client-1'])
    assert.equal(entry.step.value, 'consultation')
    assert.equal(entry.selectedClient.value?.firstname, 'Marie')
    assert.deepEqual(entry.consultations.value.map(item => item.id), ['appt-1'])
    assert.equal(entry.noUnpaidMessage.value, null)
  })

  test('aucune consultation payable : message explicite et retour au choix de cliente', async () => {
    const { entry } = machine({
      loadClient: async () => clientDetail([appointment({ paymentStatus: 'paid' })])
    })

    await entry.openClient(clientListItem())

    assert.equal(entry.step.value, 'client')
    assert.deepEqual(entry.consultations.value, [])
    assert.equal(entry.noUnpaidMessage.value, 'Aucune consultation impayée à encaisser.')
  })

  test('une cliente déjà choisie ne remplace pas la plus récente si sa réponse arrive en retard', async () => {
    let releaseFirst!: (value: ProviderClientDetailResponse) => void
    const first = new Promise<ProviderClientDetailResponse>((resolve) => {
      releaseFirst = resolve
    })
    let call = 0

    const { entry } = machine({
      loadClient: async () => {
        call += 1
        if (call === 1) return await first
        return clientDetail([appointment({ id: 'appt-b' })])
      }
    })

    const slow = entry.openClient(clientListItem({ clientProfileId: 'client-a', firstname: 'A' }))
    const fast = entry.openClient(clientListItem({ clientProfileId: 'client-b', firstname: 'B' }))
    await fast
    releaseFirst(clientDetail([appointment({ id: 'appt-a' })]))
    await slow

    assert.deepEqual(entry.consultations.value.map(item => item.id), ['appt-b'])
  })

  test('un échec de chargement de la cliente est un état, pas une liste vide silencieuse', async () => {
    const { entry } = machine({
      loadClient: async () => { throw new Error('réseau') }
    })
    await entry.openClient(clientListItem())
    assert.equal(entry.consultationsErrorMessage.value, 'Impossible de charger la fiche cliente.')
    assert.deepEqual(entry.consultations.value, [])
  })

  test('ouvrir puis fermer la modale de paiement ne perd pas l’étape consultation', async () => {
    const { entry } = machine()
    await entry.openClient(clientListItem())

    const consultation = entry.consultations.value[0]
    assert.ok(consultation)
    entry.openPayment(consultation)
    assert.equal(entry.paymentOpen.value, true)
    assert.equal(entry.selectedConsultation.value?.id, 'appt-1')

    entry.closePayment()
    assert.equal(entry.paymentOpen.value, false)
    assert.equal(entry.selectedConsultation.value, null)
    assert.equal(entry.step.value, 'consultation')
  })

  test('encaissement réussi : la ligne disparaît localement, puis retour au choix de cliente', async () => {
    const { entry } = machine({
      loadClient: async () => clientDetail([appointment({ id: 'appt-1' })])
    })
    await entry.openClient(clientListItem())
    entry.openPayment(entry.consultations.value[0]!)

    entry.markCollected('appt-1')

    assert.deepEqual(entry.consultations.value, [])
    assert.equal(entry.paymentOpen.value, false)
    assert.equal(entry.step.value, 'client')
    assert.equal(entry.noUnpaidMessage.value, 'Aucune consultation impayée à encaisser.')
  })

  test('revenir au choix de cliente efface la sélection sans vider la recherche', async () => {
    const { entry } = machine()
    entry.setClientQuery('Dupont')
    await entry.openClient(clientListItem())
    await entry.searchClients()

    entry.backToClients()

    assert.equal(entry.step.value, 'client')
    assert.equal(entry.selectedClient.value, null)
    assert.deepEqual(entry.consultations.value, [])
    assert.deepEqual(entry.clients.value.map(client => client.clientProfileId), ['client-1'])
  })

  test('revenir au choix de cliente pendant un chargement annule sa réponse tardive', async () => {
    let release!: (value: ProviderClientDetailResponse) => void
    const pendingDetail = new Promise<ProviderClientDetailResponse>((resolve) => {
      release = resolve
    })

    const { entry } = machine({
      loadClient: async () => await pendingDetail
    })

    const load = entry.openClient(clientListItem())
    assert.equal(entry.consultationsPending.value, true)

    entry.backToClients()
    assert.equal(entry.step.value, 'client')

    release(clientDetail([appointment({ id: 'appt-late' })]))
    await load

    assert.equal(entry.step.value, 'client', 'la réponse tardive ne rouvre pas l’étape consultation')
    assert.deepEqual(entry.consultations.value, [], 'aucune consultation d’une cliente abandonnée')
    assert.equal(entry.selectedClient.value, null)
  })

  test('reset repart d’un parcours neuf', async () => {
    const { entry } = machine()
    entry.setClientQuery('Dupont')
    await entry.openClient(clientListItem())
    entry.openPayment(entry.consultations.value[0]!)

    entry.reset()

    assert.equal(entry.step.value, 'client')
    assert.equal(entry.clientQuery.value, '')
    assert.deepEqual(entry.clients.value, [])
    assert.equal(entry.selectedClient.value, null)
    assert.equal(entry.paymentOpen.value, false)
    assert.equal(entry.noUnpaidMessage.value, null)
  })
})
