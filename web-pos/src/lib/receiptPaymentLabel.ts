import type { ReceiptPayload } from '../types/pos';

export interface ReceiptPaymentRow {
  method: string;
  label: string;
  amount: number;
  isCash: boolean;
  bankName?: string;
}

type RawPaymentLike = {
  payment_method: string;
  amount: number;
  nama_bank?: string | null;
  bank_code?: string | null;
};

export function normalizeReceiptPayMethod(raw?: string | null): string {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'cash' || s === 'tunai') return 'cash';
  if (s === 'credit_card' || s === 'cc' || s.includes('kredit') || s.includes('credit')) return 'credit_card';
  if (s === 'debit_card' || s === 'dc' || s.includes('debit')) return 'debit_card';
  if (s === 'qris' || s.includes('qris')) return 'qris';
  if (s === 'deduksi' || s.includes('deduksi') || s.includes('potong') || s.includes('payroll') || s.includes('gaji')) return 'deduksi';
  if (s === 'transfer' || s === 'tf' || s.includes('transfer') || s.includes('va')) return 'transfer';
  if (s === 'ewallet' || s === 'ew' || s === 'e-wallet' || s.includes('wallet')) return 'ewallet';
  return s;
}

export function cleanReceiptBankName(raw?: string | null): string {
  let s = (raw ?? '').trim();
  if (!s) return '';
  if (s.includes('->')) {
    s = s.split('->')[0].trim();
  }
  s = s
    .replace(/^PT\.?\s+/i, '')
    .replace(/\s*\(PERSERO\)\s*TBK\.?$/i, '')
    .replace(/\s+TBK\.?$/i, '')
    .replace(/\s*\(PERSERO\)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

function shortBankForSplitTag(raw?: string | null): string {
  return cleanReceiptBankName(raw)
    .replace(/^BANK\s+/i, '')
    .trim();
}

function shortMethodTag(method: string): string {
  switch (normalizeReceiptPayMethod(method)) {
    case 'credit_card':
      return 'CC';
    case 'debit_card':
      return 'DC';
    case 'transfer':
      return 'TF';
    case 'ewallet':
      return 'EW';
    default:
      return method.toUpperCase();
  }
}

export function encodeMasterBankNameForSale(params: {
  splitMode: boolean;
  splitLegs: Array<{ method: string; nama_bank?: string }>;
  primaryMethod: string;
  issuerBankName?: string | null;
  merchantBankName?: string | null;
}): string | undefined {
  const bankNeeded = (m: string) => {
    const nm = normalizeReceiptPayMethod(m);
    return nm === 'credit_card' || nm === 'debit_card' || nm === 'transfer' || nm === 'ewallet';
  };

  if (params.splitMode) {
    const bankLegs = params.splitLegs.filter((l) => bankNeeded(l.method) && Boolean(l.nama_bank?.trim()));
    if (bankLegs.length === 0) return undefined;
    if (bankLegs.length === 1) {
      return cleanReceiptBankName(bankLegs[0].nama_bank).slice(0, 32) || undefined;
    }
    return (
      bankLegs
        .map((l) => `${shortMethodTag(l.method)}:${shortBankForSplitTag(l.nama_bank)}`)
        .join('|')
        .slice(0, 32) || undefined
    );
  }

  const pm = normalizeReceiptPayMethod(params.primaryMethod);
  if (!bankNeeded(pm)) return undefined;
  if (pm === 'credit_card' || pm === 'debit_card') {
    return cleanReceiptBankName(params.issuerBankName).slice(0, 32) || undefined;
  }
  return cleanReceiptBankName(params.issuerBankName || params.merchantBankName).slice(0, 32) || undefined;
}

export function formatReceiptPaymentLabel(
  rawMethod?: string | null,
  legBankName?: string | null,
  fallbackMasterBank?: string | null,
): string {
  const m = normalizeReceiptPayMethod(rawMethod);
  const resolvedBank = cleanReceiptBankName(legBankName || fallbackMasterBank);
  switch (m) {
    case 'cash':
      return 'Cash';
    case 'credit_card':
      return resolvedBank ? `CC (${resolvedBank})` : 'CC';
    case 'debit_card':
      return resolvedBank ? `Debit (${resolvedBank})` : 'Debit';
    case 'qris':
      return 'QRIS';
    case 'deduksi':
      return 'Deduksi';
    case 'transfer':
      return resolvedBank ? `Transfer (${resolvedBank})` : 'Transfer';
    case 'ewallet':
      return resolvedBank ? `E-Wallet (${resolvedBank})` : 'E-Wallet';
    default:
      return (rawMethod ?? 'LAINNYA').toUpperCase();
  }
}

export function buildReceiptPaymentRows(receipt: ReceiptPayload, options?: { includeBankName?: boolean }): ReceiptPaymentRow[] {
  const rawPayments: RawPaymentLike[] =
    receipt.payments && receipt.payments.length > 0
      ? (receipt.payments as RawPaymentLike[])
      : [{ payment_method: 'cash', amount: receipt.uang_diterima || receipt.grand_total }];

  const masterBankRaw = (receipt.nama_bank ?? '').trim();
  const taggedBanks = new Map<string, string[]>();
  let hasTagged = false;

  if (masterBankRaw.includes(':')) {
    for (const part of masterBankRaw.split('|')) {
      const idx = part.indexOf(':');
      if (idx > 0) {
        const mk = normalizeReceiptPayMethod(part.slice(0, idx));
        const bv = cleanReceiptBankName(part.slice(idx + 1));
        if (mk && bv) {
          const arr = taggedBanks.get(mk) ?? [];
          arr.push(bv);
          taggedBanks.set(mk, arr);
          hasTagged = true;
        }
      }
    }
  }

  const usedTagIdx = new Map<string, number>();
  const isSingleCash =
    rawPayments.length === 1 && normalizeReceiptPayMethod(rawPayments[0].payment_method) === 'cash';

  return rawPayments.map((p) => {
    const m = normalizeReceiptPayMethod(p.payment_method);
    const needsBank = m === 'credit_card' || m === 'debit_card' || m === 'transfer' || m === 'ewallet';
    let bankName = cleanReceiptBankName(p.nama_bank);
    if (!bankName && needsBank) {
      if (hasTagged) {
        const list = taggedBanks.get(m) ?? [];
        if (list.length > 0) {
          const idx = Math.min(usedTagIdx.get(m) ?? 0, list.length - 1);
          usedTagIdx.set(m, idx + 1);
          bankName = list[idx];
        }
      } else if (masterBankRaw) {
        bankName = cleanReceiptBankName(masterBankRaw);
      }
    }

    const amount = isSingleCash && (receipt.uang_diterima || 0) > 0 ? receipt.uang_diterima : p.amount;
    return {
      method: m,
      label: formatReceiptPaymentLabel(m, options?.includeBankName === false ? '' : bankName),
      amount,
      isCash: m === 'cash',
      bankName: bankName || undefined,
    };
  });
}

export function formatThermalPaymentPairLines(
  label: string,
  amountText: string,
  width: number,
): string[] {
  const right = amountText.trim();
  const cleanLabel = label.trim();
  if (cleanLabel.length + 1 + right.length <= width) {
    const spaces = Math.max(1, width - cleanLabel.length - right.length);
    return [cleanLabel + ' '.repeat(spaces) + right];
  }
  const leftLine = cleanLabel.length > width ? cleanLabel.slice(0, width) : cleanLabel;
  const subLeft = '  Bayar';
  const spaces = Math.max(1, width - subLeft.length - right.length);
  return [leftLine, subLeft + ' '.repeat(spaces) + right];
}