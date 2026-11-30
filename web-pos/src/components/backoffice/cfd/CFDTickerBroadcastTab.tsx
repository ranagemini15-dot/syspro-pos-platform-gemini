import { useState } from 'react';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { backofficeApi, type BroadcastMsgRow, type CFDTickerRow } from '../../../lib/backofficeApi';

interface CFDTickerBroadcastTabProps {
    tickers: CFDTickerRow[];
    broadcasts: BroadcastMsgRow[];
    onChanged: () => void;
    onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function CFDTickerBroadcastTab({
    tickers,
    broadcasts,
    onChanged,
    onFeedback,
}: CFDTickerBroadcastTabProps) {
    const [newTickerMsg, setNewTickerMsg] = useState('');
    const [newBroadcastMsg, setNewBroadcastMsg] = useState('');

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            {/* Running Text Ticker */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
                <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Running Text Ticker (`t_cfd_ticker`)
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Teks promo berjalan mulus di baris bawah Customer Display (baik saat standby maupun transaksi).
                    </p>
                </div>
                <div className="space-y-2">
                    <textarea
                        rows={2}
                        value={newTickerMsg}
                        onChange={(e) => setNewTickerMsg(e.target.value)}
                        placeholder="Contoh: Selamat datang di Syaamil Store! Promo Diskon 20% khusus member hari ini..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                    <button
                        type="button"
                        disabled={!newTickerMsg.trim()}
                        onClick={async () => {
                            if (!newTickerMsg.trim()) return;
                            await backofficeApi.upsertCFDTicker({ message: newTickerMsg.trim(), is_active: true });
                            setNewTickerMsg('');
                            onFeedback({ type: 'ok', text: 'Running Text Ticker ditambahkan.' });
                            onChanged();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-4 py-2 font-bold"
                    >
                        <Plus className="h-3.5 w-3.5" /> Tambah Running Text
                    </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tickers.length === 0 ? (
                        <div className="py-6 text-center text-slate-400">Belum ada running text ticker.</div>
                    ) : (
                        tickers.map((t) => (
                            <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                                <div className="text-slate-700 dark:text-slate-200 leading-snug">{t.message}</div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await backofficeApi.upsertCFDTicker({ id: t.id, message: t.message, is_active: !t.is_active });
                                            onChanged();
                                        }}
                                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${t.is_active
                                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                            }`}
                                    >
                                        {t.is_active ? 'Aktif' : 'Off'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await backofficeApi.deleteCFDTicker(t.id);
                                            onChanged();
                                        }}
                                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Broadcast Pengumuman */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
                <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Megaphone className="h-4 w-4 text-amber-500" />
                        Pengumuman Broadcast Standby (`t_broadcast_msg`)
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tampil sebagai kartu pengumuman utama di layar Standby Customer Display (misal info event, flash sale, atau
                        pembayaran).
                    </p>
                </div>
                <div className="space-y-2">
                    <textarea
                        rows={2}
                        value={newBroadcastMsg}
                        onChange={(e) => setNewBroadcastMsg(e.target.value)}
                        placeholder="Contoh: Cashback 10% pembayaran QRIS hari ini — tanyakan pada kasir kami!"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                    <button
                        type="button"
                        disabled={!newBroadcastMsg.trim()}
                        onClick={async () => {
                            if (!newBroadcastMsg.trim()) return;
                            await backofficeApi.upsertBroadcastMsg({ message_text: newBroadcastMsg.trim(), is_active: true });
                            setNewBroadcastMsg('');
                            onFeedback({ type: 'ok', text: 'Pesan broadcast ditambahkan.' });
                            onChanged();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white px-4 py-2 font-bold"
                    >
                        <Plus className="h-3.5 w-3.5" /> Tambah Broadcast
                    </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {broadcasts.length === 0 ? (
                        <div className="py-6 text-center text-slate-400">Belum ada pengumuman broadcast.</div>
                    ) : (
                        broadcasts.map((b) => (
                            <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                                <div className="text-slate-700 dark:text-slate-200 leading-snug">{b.message_text}</div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await backofficeApi.upsertBroadcastMsg({
                                                id: b.id,
                                                message_text: b.message_text,
                                                is_active: !b.is_active,
                                            });
                                            onChanged();
                                        }}
                                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${b.is_active
                                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                            }`}
                                    >
                                        {b.is_active ? 'Aktif' : 'Off'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await backofficeApi.deleteBroadcastMsg(b.id);
                                            onChanged();
                                        }}
                                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}