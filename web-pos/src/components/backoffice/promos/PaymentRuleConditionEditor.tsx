import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, CreditCard, Globe, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { backofficeApi } from '../../../lib/backofficeApi';
import type { PaymentRuleCondition } from '../../../types/pos';
import { BankCodeSelect, formatBankCodeLabel } from '../../common/BankCodeSelect';

export interface PaymentRuleConditionEditorProps {
  allowedRules: PaymentRuleCondition[];
  excludedMethods: string[];
  onChangeAllowed: (next: PaymentRuleCondition[]) => void;
  onChangeExcluded: (next: string[]) => void;
  disabled?: boolean;
}

const PAYMENT_METHOD_OPTIONS = [
  { key: 'cash', label: 'Tunai (Cash)' },
  { key: 'credit_card', label: 'Kartu Kredit (CC)' },
  { key: 'debit_card', label: 'Kartu Debit' },
  { key: 'qris', label: 'QRIS' },
  { key: 'transfer', label: 'Transfer Bank' },
  { key: 'ewallet', label: 'E-Wallet' },
  { key: 'deduksi', label: 'Deduksi (Potong Gaji)' },
];

export function PaymentRuleConditionEditor({
  allowedRules,
  excludedMethods,
  onChangeAllowed,
  onChangeExcluded,
  disabled = false,
}: PaymentRuleConditionEditorProps) {
  const [draftMethod, setDraftMethod] = useState('credit_card');

  const { data: bankCodesData, isFetching: bankCodesLoading } = useQuery({
    queryKey: ['bo-bank-codes-promo-rules'],
    queryFn: () => backofficeApi.listBankCodes(true),
    staleTime: 10 * 60_000,
  });

  const bankCodes = bankCodesData?.items ?? [];
  const needsBank =
    draftMethod === 'credit_card' ||
    draftMethod === 'debit_card' ||
    draftMethod === 'transfer' ||
    draftMethod === 'ewallet';

  const existingDraftRule = allowedRules.find((r) => r.method === draftMethod);

  const handlePickBankImmediately = (rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) return;

    const existingIdx = allowedRules.findIndex((r) => r.method === draftMethod);
    if (existingIdx >= 0) {
      const next = [...allowedRules];
      const merged = Array.from(
        new Set([...(next[existingIdx].bank_codes ?? []), cleanCode]),
      );
      next[existingIdx] = { method: draftMethod, bank_codes: merged };
      onChangeAllowed(next);
    } else {
      onChangeAllowed([
        ...allowedRules,
        { method: draftMethod, bank_codes: [cleanCode] },
      ]);
    }
  };

  const handleAddAllBanksForMethod = () => {
    const existingIdx = allowedRules.findIndex((r) => r.method === draftMethod);
    if (existingIdx >= 0) {
      const next = [...allowedRules];
      next[existingIdx] = { method: draftMethod, bank_codes: [] };
      onChangeAllowed(next);
    } else {
      onChangeAllowed([...allowedRules, { method: draftMethod, bank_codes: [] }]);
    }
  };

  const handleRemoveSingleBank = (ruleIdx: number, bankToRemove: string) => {
    const next = [...allowedRules];
    const remaining = (next[ruleIdx].bank_codes ?? []).filter((b) => b !== bankToRemove);
    if (remaining.length === 0) {
      next.splice(ruleIdx, 1);
    } else {
      next[ruleIdx] = { ...next[ruleIdx], bank_codes: remaining };
    }
    onChangeAllowed(next);
  };

  const toggleExcluded = (methodKey: string) => {
    if (excludedMethods.includes(methodKey)) {
      onChangeExcluded(excludedMethods.filter((m) => m !== methodKey));
    } else {
      onChangeExcluded([...excludedMethods, methodKey]);
    }
  };

  const draftMethodLabel =
    PAYMENT_METHOD_OPTIONS.find((m) => m.key === draftMethod)?.label ?? draftMethod;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <CreditCard className="h-4 w-4 text-indigo-500" />
          <span>Syarat Metode Pembayaran &amp; Bank</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-extrabold">
            <ShieldCheck className="h-3 w-3" /> Split Mode: FULL (100%)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onChangeAllowed([{ method: 'cash', bank_codes: [] }]);
              onChangeExcluded(['deduksi']);
            }}
            className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
          >
            Khusus Cash
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!excludedMethods.includes('deduksi')) {
                onChangeExcluded([...excludedMethods, 'deduksi']);
              }
            }}
            className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
          >
            Larang Deduksi
          </button>
          {(allowedRules.length > 0 || excludedMethods.length > 0) && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onChangeAllowed([]);
                onChangeExcluded([]);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <span>Hanya Berlaku untuk Pembayaran (kosong = berlaku semua metode):</span>
          <span className="text-[10px] text-slate-400 font-normal">
            {bankCodesLoading ? 'Memuat master bank...' : `${bankCodes.length} bank (t_bank_kode)`}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <div className="md:col-span-4">
            <select
              disabled={disabled}
              value={draftMethod}
              onChange={(e) => setDraftMethod(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
            >
              {PAYMENT_METHOD_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {needsBank ? (
            <>
              <div className="md:col-span-5">
                <BankCodeSelect
                  bankCodes={bankCodes}
                  value=""
                  onChange={(code) => handlePickBankImmediately(code)}
                  selectedCodes={existingDraftRule?.bank_codes ?? []}
                  placeholder={`Pilih bank untuk ${draftMethodLabel} (langsung masuk)...`}
                  emptyOptionLabel=""
                  clearable={false}
                  disabled={disabled}
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleAddAllBanksForMethod}
                  title={`Jadikan ${draftMethodLabel} berlaku untuk semua bank tanpa batas bank`}
                  className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-800 dark:text-amber-200 px-2.5 py-2 text-[11px] font-bold disabled:opacity-50"
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>Semua Bank</span>
                </button>
              </div>
            </>
          ) : (
            <div className="md:col-span-8">
              <button
                type="button"
                disabled={disabled}
                onClick={handleAddAllBanksForMethod}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Syarat {draftMethodLabel}
              </button>
            </div>
          )}
        </div>

        {allowedRules.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {allowedRules.map((rule, idx) => {
              const mLabel =
                PAYMENT_METHOD_OPTIONS.find((o) => o.key === rule.method)?.label ?? rule.method;
              const codes = (rule.bank_codes ?? []).filter((c) => c.trim() !== '');
              const isBankMethod =
                rule.method === 'credit_card' ||
                rule.method === 'debit_card' ||
                rule.method === 'transfer' ||
                rule.method === 'ewallet';
              return (
                <div
                  key={`${rule.method}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-3 py-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      {mLabel}
                    </span>
                    {codes.length === 0 ? (
                      <span className="rounded-md bg-amber-100/90 dark:bg-amber-950 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        {isBankMethod ? 'Semua Bank (Tanpa Batas Bank)' : 'Aktif'}
                      </span>
                    ) : (
                      codes.map((bc) => (
                        <span
                          key={bc}
                          className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200"
                        >
                          <span>{formatBankCodeLabel(bankCodes, bc)}</span>
                          {!disabled && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSingleBank(idx, bc)}
                              title={`Hapus bank ${bc}`}
                              className="text-rose-500 hover:text-rose-700"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ))
                    )}
                  </div>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onChangeAllowed(allowedRules.filter((_, i) => i !== idx))}
                      className="text-rose-600 hover:text-rose-800 p-1"
                      title={`Hapus syarat ${mLabel}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
          <Ban className="h-3.5 w-3.5" />
          <span>Larang Metode Pembayaran (otomatis gugur jika ada di pembayaran):</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PAYMENT_METHOD_OPTIONS.map((m) => {
            const active = excludedMethods.includes(m.key);
            return (
              <button
                key={m.key}
                type="button"
                disabled={disabled}
                onClick={() => toggleExcluded(m.key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                  active
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                }`}
              >
                {active ? `✕ ${m.label}` : m.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] text-slate-500 dark:text-slate-400">
        Pilih bank dari dropdown untuk langsung menambahkannya ke daftar syarat. Klik <b>Semua Bank</b> hanya jika
        promo memang berlaku untuk semua jenis kartu tanpa batasan bank.
      </p>
    </div>
  );
}