import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, SlidersHorizontal } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { ReleaseScopePanel } from '../../components/backoffice/release/ReleaseScopePanel';
import { PaymentChannelPanel } from '../../components/backoffice/release/PaymentChannelPanel';

type ControlTab = 'release' | 'payment';

export function ReleaseControlPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as ControlTab) || 'release';
  const [activeTab, setActiveTab] = useState<ControlTab>(initialTab);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const entities = org?.entities ?? [];
  const branches = org?.branches ?? [];
  const outlets = org?.outlets ?? [];

  const switchTab = (tab: ControlTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
          Kontrol Rilis Pusat &amp; Channel Pembayaran per Outlet
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Atur rilis Promo, Diskon, Event, Paket secara Nasional, per Tipe Lokasi (Pameran/Store), atau multi-pilih lokasi
          beserta pengecualiannya — sekaligus kendali Metode Pembayaran, Bank/EDC, dan override QRIS per Toko/Pameran.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => switchTab('release')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
            activeTab === 'release'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" /> 1. Rilis Promo, Diskon &amp; Event (Include / Exclude)
        </button>

        <button
          type="button"
          onClick={() => switchTab('payment')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
            activeTab === 'payment'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <CreditCard className="h-4 w-4" /> 2. Channel Pembayaran, Bank/EDC &amp; QRIS per Outlet
        </button>
      </div>

      {activeTab === 'release' ? (
        <ReleaseScopePanel entities={entities} branches={branches} outlets={outlets} />
      ) : (
        <PaymentChannelPanel entities={entities} branches={branches} outlets={outlets} />
      )}
    </div>
  );
}
