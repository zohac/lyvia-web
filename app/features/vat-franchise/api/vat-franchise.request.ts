export interface GetVatFranchiseCall {
  path: string
  options: { method: 'GET', withAuth: true }
}

export interface DeclareVatFranchiseCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export interface RevokeVatFranchiseCall {
  path: string
  options: { method: 'POST', withAuth: true }
}

export function buildGetVatFranchiseCall(): GetVatFranchiseCall {
  return { path: '/provider/vat-franchise', options: { method: 'GET', withAuth: true } }
}

export function buildDeclareVatFranchiseCall(): DeclareVatFranchiseCall {
  return { path: '/provider/vat-franchise/declare', options: { method: 'POST', withAuth: true } }
}

export function buildRevokeVatFranchiseCall(): RevokeVatFranchiseCall {
  return { path: '/provider/vat-franchise/revoke', options: { method: 'POST', withAuth: true } }
}
