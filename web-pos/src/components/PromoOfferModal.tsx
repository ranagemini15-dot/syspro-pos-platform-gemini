import { useEffect } from 'react';
import { Award, Gift, Plus, Sparkles, UserPlus, X } from 'lucide-react';
import type { UpsellPrompt } from '../types/pos';

interface PromoOfferModalProps {
  prompts: UpsellPrompt[];
  onAcceptPrompt: (prompt: UpsellPrompt) => void;
  onDismissAll: () => void;
}

/**
 * Interactive Cashier Promo Pop-up Modal (inspired by legacy ModPromoEngine.ShowPromoAlertDialog):
 * Automatically pops up when a scanned product or selected Member triggers:
 * - Cross-Sell / Bundling: "Bu/Pak, karena membeli Produk A, jika beli Produk B maka diskon X%!"
 * - Member Benefit: "Bu/Pak, ada tambahan diskon Member X% — sudah jadi member?"
 * - BOGO Almost Met / Min Purchase Upsell
 */
export function PromoOfferModal({
  prompts,
  onAcceptPrompt,
  onDismissAll,
}: PromoOfferModalProps) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismissAll();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onDismissAll]);

  if (prompts.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-amber-300 dark:border-amber-800/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="font-extrabold text-base tracking-tight">Penawaran Promo Aktif untuk Pelanggan!</h2>
              <p className="text-[11px] text-white/90">
                Sampaikan penawaran berikut kepada pelanggan sebelum pembayaran
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissAll}
            className="p-1.5 rounded-lg hover:bg-white/20 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Offer Cards */}
        <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto bg-amber-50/40 dark:bg-slate-950/60">
          {prompts.map((prompt, idx) => {
            const isMemberOffer = prompt.requires_member || prompt.type === 'MEMBER_BENEFIT_OFFER';
            const isCrossSell = prompt.type === 'CROSS_SELL_OFFER';

            return (
              <div
                key={`${prompt.type}-${prompt.promotion_id ?? prompt.discount_rule_id ?? idx}-${prompt.kode_produk ?? idx}`}
                className={`rounded-2xl border-2 p-4 shadow-sm space-y-3 ${
                  isMemberOffer
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                    : isCrossSell
                      ? 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700'
                      : 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isMemberOffer
                        ? 'bg-emerald-600 text-white'
                        : isCrossSell
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {isMemberOffer ? <Award className="h-5 w-5" /> : <Gift className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          isMemberOffer
                            ? 'bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200'
                            : isCrossSell
                              ? 'bg-amber-200 dark:bg-amber-900 text-amber-950 dark:text-amber-200'
                              : 'bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200'
                        }`}
                      >
                        {isMemberOffer
                          ? 'Benefit Member'
                          : isCrossSell
                            ? 'Promo Produk / Bundling'
                            : 'Promo BOGO / Upsell'}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{prompt.title}</span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                      &ldquo;{prompt.message}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onAcceptPrompt(prompt)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold shadow-sm transition ${
                      isMemberOffer
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    }`}
                  >
                    {isMemberOffer ? <UserPlus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    {prompt.action_label || (isMemberOffer ? 'Cari / Daftar Member' : 'Tambahkan ke Keranjang')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Tekan <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Esc</kbd> jika pelanggan tidak mengambil promo
          </span>
          <button
            type="button"
            onClick={onDismissAll}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Lewati / Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
