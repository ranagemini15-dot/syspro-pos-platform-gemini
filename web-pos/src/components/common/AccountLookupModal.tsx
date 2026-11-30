import { useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';

export interface AccountLookupItem {
  account_id: number;
  account_code: string;
  account_name: string;
  account_group: string;
  level?: number;
  is_header?: boolean;
}

interface AccountLookupModalProps {
  open: boolean;
  accounts: AccountLookupItem[];
  onSelect: (acc: AccountLookupItem) => void;
  onClose: () => void;
}

/**
 * Chart of Accounts (COA) lookup modal with account group filter & hierarchy indentation per README §7.
 */
export function AccountLookupModal({ open, accounts, onSelect, onClose }: AccountLookupModalProps) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');

  const groups = useMemo(
    () => Array.from(new Set(accounts.map((a) => a.account_group).filter(Boolean))).sort(),
    [accounts],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return accounts.filter((a) => {
      if (group && a.account_group !== group) return false;
      if (!query) return true;
      return a.account_code.toLowerCase().includes(query) || a.account_name.toLowerCase().includes(query);
    });
  }, [accounts, q, group]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 text-sm">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            Lookup Rekening / Chart of Accounts (COA)
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 border-b border-slate-100 dark:border-slate-800">
          <div className="relative sm:col-span-2">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari kode atau nama akun..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value="">Semua Grup Akun</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">Tidak ada akun yang sesuai.</div>
          ) : (
            filtered.map((acc) => (
              <button
                key={acc.account_id}
                type="button"
                disabled={acc.is_header}
                onClick={() => {
                  onSelect(acc);
                  onClose();
                }}
                style={{ paddingLeft: `${16 + (acc.level ?? 0) * 16}px` }}
                className="w-full pr-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/50 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="min-w-0">
                  <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400 mr-2">
                    {acc.account_code}
                  </span>
                  <span className={`text-xs ${acc.is_header ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'}`}>
                    {acc.account_name}
                  </span>
                </div>
                <span className="text-[11px] rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-500 dark:text-slate-400 shrink-0">
                  {acc.account_group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
