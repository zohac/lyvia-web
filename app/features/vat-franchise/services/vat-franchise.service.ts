import { apiFetch } from '../../../services/api/apiFetch'

import type { VatFranchiseState } from '../api/vat-franchise.contract'
import {
  buildGetVatFranchiseCall,
  buildDeclareVatFranchiseCall,
  buildRevokeVatFranchiseCall
} from '../api/vat-franchise.request'

export type { VatFranchiseState }

export async function getVatFranchise(): Promise<VatFranchiseState> {
  const call = buildGetVatFranchiseCall()
  return await apiFetch<VatFranchiseState>(call.path, { method: call.options.method, withAuth: call.options.withAuth })
}

export async function declareVatFranchise(): Promise<VatFranchiseState> {
  const call = buildDeclareVatFranchiseCall()
  return await apiFetch<VatFranchiseState>(call.path, { method: call.options.method, withAuth: call.options.withAuth })
}

export async function revokeVatFranchise(): Promise<VatFranchiseState> {
  const call = buildRevokeVatFranchiseCall()
  return await apiFetch<VatFranchiseState>(call.path, { method: call.options.method, withAuth: call.options.withAuth })
}
