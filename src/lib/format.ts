import type { PaymentMode, ShopProfile, Transaction } from '../types/voicedesk.ts';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return inrFormatter.format(safe);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDayLabel(isoDateKey: string): string {
  const [y, m, d] = isoDateKey.split('-').map(Number);
  if (!y || !m || !d) return isoDateKey;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function formatPaymentModeLabel(mode: PaymentMode): string {
  switch (mode) {
    case 'cash':
      return 'Cash';
    case 'upi':
      return 'UPI';
    case 'bank':
      return 'Bank Transfer';
    case 'credit':
      return 'Full Udhaar';
  }
}

export function buildWhatsAppReceiptText(
  tx: Transaction,
  shop: ShopProfile,
  updatedCustomerUdhaar: number
): string {
  const isSettlement = tx.type === 'settlement';
  const lines = [
    `*${shop.name}* (${shop.city})`,
    `${isSettlement ? 'Udhaar Payment Receipt' : 'Sale Receipt'}: ${tx.receiptNumber}`,
    `Date: ${formatDateTime(tx.createdAt)}`,
    `Customer: ${tx.customerName}`,
    `Details: ${tx.description}`,
    `-------------------------`,
    ...(isSettlement
      ? [
          `Udhaar Paid (${formatPaymentModeLabel(tx.paymentMode)}): ${formatINR(tx.paidAmount)}`,
          `Remaining Balance Due: ${formatINR(updatedCustomerUdhaar)}`,
        ]
      : [
          `Total Bill: ${formatINR(tx.totalAmount)}`,
          `Paid (${formatPaymentModeLabel(tx.paymentMode)}): ${formatINR(tx.paidAmount)}`,
          `Added to Udhaar: ${formatINR(tx.udhaarAmount)}`,
          `Total Balance Due: ${formatINR(updatedCustomerUdhaar)}`,
        ]),
    `-------------------------`,
    shop.receiptNote || 'Thank you for your business.',
  ];
  return lines.join('\n');
}
