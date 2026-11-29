import type { PaymentStatus } from '../api/client-payments.contract'

export type PaymentStatusDisplay = {
  label: string
  tone: 'neutral' | 'success' | 'danger'
}

export function getPaymentStatusDisplay(status: PaymentStatus): PaymentStatusDisplay {
  switch (status) {
    case 'pending':
      return { label: 'En attente', tone: 'neutral' }
    case 'succeeded':
      return { label: 'Payé', tone: 'success' }
    case 'failed':
      return { label: 'Échoué', tone: 'danger' }
  }
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'Virement',
  cheque: 'Chèque',
  cash: 'Espèces'
}

export function getPaymentMethodLabel(method: string | null | undefined): string | null {
  if (!method) return null
  return PAYMENT_METHOD_LABELS[method] ?? null
}
