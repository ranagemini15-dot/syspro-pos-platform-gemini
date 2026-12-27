import { useState } from 'react';
import { ClipboardList, FileSpreadsheet, RotateCcw, Truck } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { SalesQuotationTab } from '../../components/backoffice/o2c/SalesQuotationTab';
import { SalesOrderTab } from '../../components/backoffice/o2c/SalesOrderTab';
import { DeliveryOrderTab } from '../../components/backoffice/o2c/DeliveryOrderTab';
import { SalesReturnCNTab } from '../../components/backoffice/o2c/SalesReturnCNTab';
import {
  buildCNPrintDoc,
  buildDOPrintDoc,
  buildSOPrintDoc,
  buildSQPrintDoc,
} from '../../components/backoffice/o2c/o2cPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

export function SalesO2CHubPage() {
  const [tab, setTab] = useState<'sq' | 'so' | 'do' | 'cn'>('sq');
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  return (
    <MenuPermissionProvider formName="frmSalesO2C">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Penjualan B2B — Order-to-Cash (SQ → SO → DO → AR Invoice &amp; CN)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Siklus lengkap penjualan B2B/Distributor: Penawaran Harga, Pesanan (Cek Kredit &amp; Reservasi), Surat Jalan (Potong Stok &amp; POD Hardcopy), penerbitan AR Invoice otomatis ke GL, serta Retur / Nota Kredit.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'sq', label: '1. Sales Quotation (SQ)', icon: FileSpreadsheet },
            { id: 'so', label: '2. Sales Order (SO)', icon: ClipboardList },
            { id: 'do', label: '3. Delivery Order (DO)', icon: Truck },
            { id: 'cn', label: '4. Sales Return / CN', icon: RotateCcw },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'sq' && (
        <SalesQuotationTab
          onPrint={(sq) => setPrintDocs([buildSQPrintDoc(sq)])}
          onConvertedToSO={() => setTab('so')}
        />
      )}
      {tab === 'so' && (
        <SalesOrderTab
          onPrint={(so) => setPrintDocs([buildSOPrintDoc(so)])}
          onCreatedDO={() => setTab('do')}
        />
      )}
      {tab === 'do' && (
        <DeliveryOrderTab onPrint={(d) => setPrintDocs([buildDOPrintDoc(d)])} />
      )}
      {tab === 'cn' && (
        <SalesReturnCNTab onPrint={(cn) => setPrintDocs([buildCNPrintDoc(cn)])} />
      )}

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper="A4_PORTRAIT"
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
