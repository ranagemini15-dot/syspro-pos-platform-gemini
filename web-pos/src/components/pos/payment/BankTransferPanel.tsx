import { Building2, CreditCard, Hash, Landmark } from 'lucide-react';
import type { BankCodeRow, BankRow, PaymentMethodRow } from '../../../lib/backofficeApi';
import { BankCodeSelect } from '../../common/BankCodeSelect';

export interface BankTransferPanelProps {
  selectedMethodKey: string;
  activeMethodMeta?: PaymentMethodRow;
  merchantBanks: BankRow[];
  selectedBankId: number;
  onSelectBankId: (bankId: number) => void;
  bankCodes: BankCodeRow[];
  selectedBankCode: string;
  onSelectBankCode: (bankCode: string) => void;
  refNumber: string;
  onChangeRefNumber: (val: string) => void;
}

export function BankTransferPanel({
  selectedMethodKey,
  activeMethodMeta,
  merchantBanks,
  selectedBankId,
  onSelectBankId,
  bankCodes,
  selectedBankCode,
  onSelectBankCode,
  refNumber,
  onChangeRefNumber,
}: BankTransferPanelProps) {
  const isCard = selectedMethodKey === 'credit_card' || selectedMethodKey === 'debit_card';
  const isTransfer = selectedMethodKey === 'transfer';
  const isEwallet = selectedMethodKey === 'ewallet';

  const issuerLabel =
    selectedMethodKey === 'credit_card'
      ? 'Bank Penerbit Kartu Kredit (Master Kode Bank)'
      : selectedMethodKey === 'debit_card'
        ? 'Bank Penerbit Kartu Debit (Master Kode Bank)'
        : isTransfer
          ? 'Bank Pengirim Customer (Master Kode Bank)'
          : 'Bank / Penyedia E-Wallet (Master Kode Bank)';

  const merchantLabel = isCard
    ? 'Mesin EDC / Bank Penerima Toko (t_bank)'
    : isTransfer
      ? 'Rekening Tujuan Toko (t_bank)'
      : 'Akun / Rekening Penerima Toko (t_bank)';

  const refLabel = isCard
    ? 'Approval Code / No. Trace EDC'
    : isTransfer
      ? 'No. Referensi Transfer'
      : isEwallet
        ? 'No. Referensi E-Wallet'
        : 'Nomor Referensi';

  const selectedMerchant = merchantBanks.find((b) => b.bank_id === selectedBankId) ?? null;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          {isCard ? (
            <CreditCard className="w-4 h-4 text-indigo-500" />
          ) : (
            <Landmark className="w-4 h-4 text-indigo-500" />
          )}
          <span>
            Detail Pembayaran {activeMethodMeta?.pay_name || selectedMethodKey.toUpperCase()}
          </span>
        </div>
        <span className="text-[10px] font-semibold text-slate-400">
          {bankCodes.length} bank aktif
        </span>
      </div>

      {/* 1. Dropdown langsung dari Master Kode Bank (public.t_bank_kode) */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
          <Building2 className="w-3.5 h-3.5 text-indigo-500" />
          <span>{issuerLabel}</span>
        </label>
        <BankCodeSelect
          bankCodes={bankCodes}
          value={selectedBankCode}
          onChange={(code) => onSelectBankCode(code)}
          placeholder="Cari & pilih bank customer (mis. BCA, CIMB, Mandiri, BNI)..."
          emptyOptionLabel="-- Belum Pilih Bank --"
        />
        {isCard && (
          <p className="text-[10px] text-indigo-600 dark:text-indigo-400">
            Pilihan Bank Kartu ini menentukan validasi promo diskon bank secara otomatis.
          </p>
        )}
      </div>

      {/* 2. Mesin EDC / Rekening Tujuan Toko (public.t_bank) */}
      {merchantBanks.length > 0 && (
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
            <Landmark className="w-3.5 h-3.5 text-slate-500" />
            <span>{merchantLabel}</span>
          </label>
          <select
            value={selectedBankId}
            onChange={(e) => onSelectBankId(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            {merchantBanks.map((b) => (
              <option key={b.bank_id} value={b.bank_id}>
                [{b.bank_code}] {b.bank_name}
                {b.bank_type ? ` (${b.bank_type})` : ''}
                {b.bank_account_number ? ` - ${b.bank_account_number}` : ''}
              </option>
            ))}
          </select>

          {isTransfer && selectedMerchant?.bank_account_number && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-2 text-[11px] text-sky-900 dark:text-sky-200">
              <div className="font-bold">
                {selectedMerchant.bank_name} —{' '}
                <span className="font-mono">{selectedMerchant.bank_account_number}</span>
              </div>
              {selectedMerchant.bank_account_name && (
                <div className="text-[10px] opacity-80">
                  a.n. {selectedMerchant.bank_account_name}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Nomor Referensi / Approval Code */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
          <Hash className="w-3.5 h-3.5 text-slate-500" />
          <span>
            {refLabel}
            {activeMethodMeta?.is_need_refno ? ' (Disarankan / Bukti EDC)' : ' (Opsional)'}
          </span>
        </label>
        <input
          type="text"
          value={refNumber}
          onChange={(e) => onChangeRefNumber(e.target.value)}
          placeholder={isCard ? 'Masukkan Approval Code / Trace struk EDC...' : 'Masukkan nomor referensi transaksi...'}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        />
      </div>
    </div>
  );
}