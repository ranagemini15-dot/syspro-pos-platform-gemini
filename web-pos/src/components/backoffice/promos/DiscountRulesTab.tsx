import { PaymentRuleConditionEditor } from './PaymentRuleConditionEditor';
import type { PaymentRuleCondition } from '../../../types/pos';
import { useMemo, useState, type FormEvent } from 'react';
import { Clock, Globe2, Layers, Monitor, Plus, ShieldCheck } from 'lucide-react';
import {
    backofficeApi,
    type DiscountRuleItem,
    type Tier2ApplyMode,
    type Tier2TriggerType,
} from '../../../lib/backofficeApi';
import { notifyCFDSignageUpdated } from '../../../lib/cfdMedia';
import { APIError } from '../../../lib/api';
import { DataGridTable } from '../../common/DataGridTable';
import {
    EditModeBanner,
    editModeFormCardClass,
    editModeSubmitButtonClass,
} from '../../common/EditModeBanner';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import { RowActionGroup, StatusBadge } from '../../ui';
import { dateOnly, formatRuleValue, timeHHMM } from './promoHelpers';
import { OmnichannelPublishBox } from './OmnichannelPublishBox';
import {
    CategoryPicker,
    ClassificationPicker,
    OutletScopePicker,
    ProductCodePicker,
    StackingConflictInspector,
    type SimpleOutletOption,
    type SimpleProductOption,
} from './PromoTargetPickers';
import { getStockClassificationMeta } from '../../../lib/stockClassification';

interface DiscountRulesTabProps {
    discountRules: DiscountRuleItem[];
    products?: SimpleProductOption[];
    outlets?: SimpleOutletOption[];
    onSaved: () => void;
    onFeedback: (err: string | null, ok: string | null) => void;
}

const INITIAL_RULE_FORM = {
    discount_id: 0,
    discount_name: '',
    discount_type: 'percentage',
    discount_value: '10',
    secondary_discount_value: '0',
    tier2_trigger_type: 'none' as Tier2TriggerType,
    tier2_trigger_value: '',
    tier2_apply_mode: 'slab' as Tier2ApplyMode,
    max_discount_amount: '0',
    min_purchase_amount: '0',
    min_quantity: '1',
    max_quantity: '',
    applies_to: 'all',
    target_id: '',
    target_classifications: [] as string[],
    target_categories: [] as string[],
    target_product_codes: [] as string[],
    customer_group: 'all',
    is_employee_only: false,
    is_first_purchase: false,
    is_stackable: true,
    priority: '1',
    discount_code: '',
    max_total_redemptions: '',
    max_per_customer: '',
    max_budget_amount: '',
    min_margin_pct: '',
    outlet_codes: [] as string[],
    discount_start_date: '',
    discount_end_date: '',
    discount_start_time: '',
    discount_end_time: '',
    excluded_targets_csv: '',
    allowed_payment_rules: [] as PaymentRuleCondition[],
    excluded_payment_methods: [] as string[],
    payment_match_mode: 'FULL' as 'FULL' | 'PROPORTIONAL',
    is_active: true,
    is_public_published: false,
    show_on_cfd: false,
    public_badge: '',
    public_summary: '',
    public_banner_url: '',
};

function parseMaxQuantityInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const parsed = Math.floor(Number(trimmed));
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
}

function normalizeTriggerType(raw?: string | null): Tier2TriggerType {
    switch ((raw || '').toLowerCase()) {
        case 'qty_exceeds':
            return 'qty_exceeds';
        case 'qty_history_quota':
            return 'qty_history_quota';
        case 'amount_lte':
            return 'amount_lte';
        case 'amount_gt':
            return 'amount_gt';
        default:
            return 'none';
    }
}

function normalizeApplyMode(raw?: string | null): Tier2ApplyMode {
    return (raw || '').toLowerCase() === 'override' ? 'override' : 'slab';
}

function formatTier2Badge(r: DiscountRuleItem): string | null {
    const t2 = Number(r.secondary_discount_value || 0);
    if ((r.discount_type || '').toLowerCase() === 'buy_x_get_y' || t2 <= 0) return null;

    const trigger = normalizeTriggerType(r.tier2_trigger_type);
    const mode = normalizeApplyMode(r.tier2_apply_mode);
    const val = Number(r.tier2_trigger_value || 0) || Number(r.max_quantity || 0);
    const modeLabel = mode === 'override' ? 'Ganti' : 'Slab';

    switch (trigger) {
        case 'qty_history_quota':
            return `Tier 2 ${t2}% (${modeLabel} > ${val || '?'} pcs riwayat)`;
        case 'qty_exceeds':
            return `Tier 2 ${t2}% (${modeLabel} > ${val || '?'} pcs)`;
        case 'amount_lte':
            return `Tier 2 ${t2}% (${modeLabel} ≤ Rp ${val.toLocaleString('id-ID')})`;
        case 'amount_gt':
            return `Tier 2 ${t2}% (${modeLabel} > Rp ${val.toLocaleString('id-ID')})`;
        default:
            return val > 0 ? `Tier 2 ${t2}% (> ${val} pcs)` : `Tier 2 ${t2}%`;
    }
}

export function DiscountRulesTab({
    discountRules,
    products = [],
    outlets = [],
    onSaved,
    onFeedback,
}: DiscountRulesTabProps) {
    const [ruleForm, setRuleForm] = useState(INITIAL_RULE_FORM);

    const productCategories = useMemo(() => {
        const s = new Set<string>();
        for (const p of products) {
            if (p.category?.trim()) s.add(p.category.trim());
        }
        return Array.from(s).sort((a, b) => a.localeCompare(b));
    }, [products]);

    const isBogo = ruleForm.discount_type === 'buy_x_get_y';
    const tier1Num = Number(ruleForm.discount_value) || 0;
    const tier2Num = Number(ruleForm.secondary_discount_value) || 0;
    const showTier2Panel = !isBogo && tier2Num > 0;
    const isQtyTrigger =
        ruleForm.tier2_trigger_type === 'qty_exceeds' || ruleForm.tier2_trigger_type === 'qty_history_quota';
    const isAmountTrigger =
        ruleForm.tier2_trigger_type === 'amount_lte' || ruleForm.tier2_trigger_type === 'amount_gt';

    const tier2SimulationText = useMemo(() => {
        if (!showTier2Panel) return null;
        const unit = ruleForm.discount_type === 'fixed' ? 'Rp ' : '';
        const suffix = ruleForm.discount_type === 'fixed' ? '' : '%';
        const t1Label = `${unit}${tier1Num.toLocaleString('id-ID')}${suffix}`;
        const t2Label = `${unit}${tier2Num.toLocaleString('id-ID')}${suffix}`;
        const direction =
            tier2Num < tier1Num
                ? 'menurun (berkurang)'
                : tier2Num > tier1Num
                    ? 'meningkat (bertambah)'
                    : 'tetap';

        const rawThreshold = Number(ruleForm.tier2_trigger_value) || 0;
        const maxQtyNum = parseMaxQuantityInput(ruleForm.max_quantity) ?? 0;
        const effectiveQty = rawThreshold > 0 ? rawThreshold : maxQtyNum;

        if (ruleForm.tier2_trigger_type === 'none') {
            return 'Pilih kondisi pemicu di atas agar mesin repricing tahu kapan Tier 2 harus aktif.';
        }
        if (ruleForm.tier2_trigger_type === 'qty_history_quota') {
            if (effectiveQty <= 0) return 'Isi Batas Ambang Qty atau Maks Qty (mis. 2 pcs) untuk kuota Tier 1.';
            return ruleForm.tier2_apply_mode === 'slab'
                ? `${effectiveQty} pcs pertama (akumulasi riwayat valid + keranjang) dapat ${t1Label}, pcs selanjutnya ${direction} ke ${t2Label} (split otomatis).`
                : `Jika total kuota riwayat + keranjang > ${effectiveQty} pcs, seluruh item transaksi ini beralih ${direction} ke ${t2Label}.`;
        }
        if (ruleForm.tier2_trigger_type === 'qty_exceeds') {
            if (effectiveQty <= 0) return 'Isi Batas Ambang Qty (mis. 2 atau 10 pcs).';
            return ruleForm.tier2_apply_mode === 'slab'
                ? `${effectiveQty} pcs pertama dalam transaksi ini dapat ${t1Label}, pcs ke-${effectiveQty + 1} dst ${direction} ke ${t2Label} (split otomatis).`
                : `Jika beli lebih dari ${effectiveQty} pcs dalam transaksi ini, seluruh qty langsung ${direction} ke ${t2Label}.`;
        }
        if (ruleForm.tier2_trigger_type === 'amount_lte') {
            if (rawThreshold <= 0) return 'Isi Batas Nominal Belanja (mis. 30000).';
            return `Jika nominal belanja ≤ Rp ${rawThreshold.toLocaleString('id-ID')}, tarif ${direction} menjadi ${t2Label} (${ruleForm.tier2_apply_mode === 'override' ? 'ganti seluruhnya' : 'slab'}). Jika > Rp ${rawThreshold.toLocaleString('id-ID')}, pakai Nilai Utama ${t1Label}.`;
        }
        if (ruleForm.tier2_trigger_type === 'amount_gt') {
            if (rawThreshold <= 0) return 'Isi Batas Nominal Belanja (mis. 30000).';
            return `Jika nominal belanja > Rp ${rawThreshold.toLocaleString('id-ID')}, tarif ${direction} menjadi ${t2Label} (${ruleForm.tier2_apply_mode === 'override' ? 'ganti seluruhnya' : 'porsi di atas batas'}).`;
        }
        return null;
    }, [
        showTier2Panel,
        ruleForm.discount_type,
        ruleForm.tier2_trigger_type,
        ruleForm.tier2_trigger_value,
        ruleForm.tier2_apply_mode,
        ruleForm.max_quantity,
        tier1Num,
        tier2Num,
    ]);

    const handleSaveRule = async (e: FormEvent) => {
        e.preventDefault();
        onFeedback(null, null);

        if (
            ruleForm.discount_start_date &&
            ruleForm.discount_end_date &&
            ruleForm.discount_end_date < ruleForm.discount_start_date
        ) {
            onFeedback('Tanggal berakhir aturan diskon tidak boleh sebelum tanggal mulai.', null);
            return;
        }

        const minQty = Math.max(1, Number(ruleForm.min_quantity) || 1);
        const maxQty = parseMaxQuantityInput(ruleForm.max_quantity);
        if (maxQty !== null && maxQty < minQty) {
            onFeedback('Maks Qty tidak boleh lebih kecil dari Min Qty.', null);
            return;
        }

        let triggerType: Tier2TriggerType = isBogo || tier2Num <= 0 ? 'none' : ruleForm.tier2_trigger_type;
        let triggerVal = Number(ruleForm.tier2_trigger_value) || 0;
        const applyMode: Tier2ApplyMode = ruleForm.tier2_apply_mode;

        if (!isBogo && tier2Num > 0) {
            if (triggerType === 'none') {
                onFeedback('Tier 2 terisi (> 0). Pilih kondisi pemicu kapan Tier 2 mulai berjalan.', null);
                return;
            }
            if ((triggerType === 'qty_exceeds' || triggerType === 'qty_history_quota') && triggerVal <= 0) {
                if (maxQty && maxQty > 0) {
                    triggerVal = maxQty;
                } else {
                    onFeedback('Isi Batas Ambang Qty (atau Maks Qty) untuk pemicu Tier 2 berbasis kuantitas.', null);
                    return;
                }
            }
            if ((triggerType === 'amount_lte' || triggerType === 'amount_gt') && triggerVal <= 0) {
                onFeedback('Isi Batas Nominal Belanja (Rp) > 0 untuk pemicu Tier 2 berbasis nominal.', null);
                return;
            }
        } else {
            triggerType = 'none';
            triggerVal = 0;
        }

        if (ruleForm.applies_to === 'classification' && ruleForm.target_classifications.length === 0) {
            onFeedback('Pilih minimal 1 Klasifikasi Produk untuk target Klasifikasi.', null);
            return;
        }
        if (ruleForm.applies_to === 'category' && ruleForm.target_categories.length === 0) {
            onFeedback('Pilih minimal 1 Kategori Produk untuk target Kategori.', null);
            return;
        }
        if (
            ruleForm.applies_to === 'classification_category' &&
            (ruleForm.target_classifications.length === 0 || ruleForm.target_categories.length === 0)
        ) {
            onFeedback('Pilih minimal 1 Klasifikasi Produk DAN 1 Kategori Produk untuk target kombinasi.', null);
            return;
        }
        if (ruleForm.applies_to === 'product' && ruleForm.target_product_codes.length === 0) {
            onFeedback('Pilih minimal 1 Produk untuk target Produk Tertentu.', null);
            return;
        }

        try {
            const excludedTargets = ruleForm.excluded_targets_csv
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);

            const targetClasses =
                ruleForm.applies_to === 'classification' || ruleForm.applies_to === 'classification_category'
                    ? ruleForm.target_classifications
                    : [];
            const targetCats =
                ruleForm.applies_to === 'category' || ruleForm.applies_to === 'classification_category'
                    ? ruleForm.target_categories
                    : [];
            const targetProds = ruleForm.applies_to === 'product' ? ruleForm.target_product_codes : [];

            await backofficeApi.createPromo({
                discount_id: ruleForm.discount_id || undefined,
                discount_name: ruleForm.discount_name.trim(),
                discount_type: ruleForm.discount_type,
                discount_value: tier1Num,
                secondary_discount_value: tier2Num,
                tier2_trigger_type: triggerType,
                tier2_trigger_value: triggerVal,
                tier2_apply_mode: applyMode,
                max_discount_amount: Number(ruleForm.max_discount_amount) || 0,
                min_purchase_amount: Number(ruleForm.min_purchase_amount) || 0,
                min_quantity: minQty,
                max_quantity: maxQty,
                applies_to: ruleForm.applies_to,
                target_id: ruleForm.applies_to === 'invoice' || ruleForm.applies_to === 'all' ? '' : ruleForm.target_id.trim(),
                target_classifications: targetClasses,
                target_categories: targetCats,
                target_product_codes: targetProds,
                is_employee_only: ruleForm.is_employee_only || ruleForm.customer_group === 'employee',
                is_first_purchase: ruleForm.is_first_purchase,
                discount_code: ruleForm.discount_code.trim(),
                max_total_redemptions: Number(ruleForm.max_total_redemptions) > 0 ? Math.floor(Number(ruleForm.max_total_redemptions)) : null,
                max_per_customer: Number(ruleForm.max_per_customer) > 0 ? Math.floor(Number(ruleForm.max_per_customer)) : null,
                max_budget_amount: Number(ruleForm.max_budget_amount) > 0 ? Number(ruleForm.max_budget_amount) : null,
                min_margin_pct: ruleForm.min_margin_pct.trim() !== '' && Number(ruleForm.min_margin_pct) >= 0 ? Number(ruleForm.min_margin_pct) : null,
                outlet_codes: ruleForm.outlet_codes,
                customer_group: ruleForm.customer_group,
                is_stackable: ruleForm.is_stackable,
                priority: Math.max(1, Number(ruleForm.priority) || (ruleForm.applies_to === 'invoice' ? 2 : 1)),
                discount_start_date: ruleForm.discount_start_date || undefined,
                discount_end_date: ruleForm.discount_end_date || undefined,
                discount_start_time: ruleForm.discount_start_time || undefined,
                discount_end_time: ruleForm.discount_end_time || undefined,
                excluded_targets: excludedTargets,
                allowed_payment_rules: ruleForm.allowed_payment_rules,
                excluded_payment_methods: ruleForm.excluded_payment_methods,
                payment_match_mode: ruleForm.payment_match_mode,
                is_active: ruleForm.is_active,
                is_public_published: ruleForm.is_public_published,
                show_on_cfd: ruleForm.show_on_cfd,
                public_badge: ruleForm.public_badge.trim(),
                public_summary: ruleForm.public_summary.trim(),
                public_banner_url: ruleForm.public_banner_url.trim(),
            });

            notifyCFDSignageUpdated();
            onFeedback(
                null,
                ruleForm.discount_id > 0
                    ? `Aturan diskon "${ruleForm.discount_name}" berhasil diperbarui.`
                    : `Aturan diskon "${ruleForm.discount_name}" berhasil disimpan dan siap dipakai ulang di Level 2 (Promo).`,
            );
            setRuleForm(INITIAL_RULE_FORM);
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan aturan diskon.', null);
        }
    };

    const handleEditRule = (r: DiscountRuleItem) => {
        onFeedback(null, null);
        const inferredTrigger =
            normalizeTriggerType(r.tier2_trigger_type) !== 'none'
                ? normalizeTriggerType(r.tier2_trigger_type)
                : Number(r.secondary_discount_value || 0) > 0 && (r.is_employee_only || r.customer_group === 'employee')
                    ? 'qty_history_quota'
                    : Number(r.secondary_discount_value || 0) > 0 && (r.max_quantity ?? 0) > 0
                        ? 'qty_exceeds'
                        : 'none';

        const rawTriggerVal = Number(r.tier2_trigger_value || 0);
        const fallbackTriggerVal =
            rawTriggerVal > 0 ? String(rawTriggerVal) : r.max_quantity && r.max_quantity > 0 ? String(r.max_quantity) : '';

        const splitLegacy = (raw?: string | null) =>
            (raw ?? '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
        const applies = (r.applies_to || 'all').toLowerCase();
        const loadedClasses =
            r.target_classifications && r.target_classifications.length > 0
                ? r.target_classifications
                : applies === 'classification'
                    ? splitLegacy(r.target_id)
                    : [];
        const loadedCats =
            r.target_categories && r.target_categories.length > 0
                ? r.target_categories
                : applies === 'category'
                    ? splitLegacy(r.target_id)
                    : [];
        const loadedProds =
            r.target_product_codes && r.target_product_codes.length > 0
                ? r.target_product_codes
                : applies === 'product'
                    ? splitLegacy(r.target_id)
                    : [];

        setRuleForm({
            discount_id: r.discount_id,
            discount_name: r.discount_name,
            discount_type: r.discount_type || 'percentage',
            discount_value: String(r.discount_value ?? 0),
            secondary_discount_value: String(r.secondary_discount_value ?? 0),
            tier2_trigger_type: inferredTrigger,
            tier2_trigger_value: inferredTrigger === 'none' ? '' : fallbackTriggerVal,
            tier2_apply_mode: normalizeApplyMode(r.tier2_apply_mode),
            max_discount_amount: String(r.max_discount_amount ?? 0),
            min_purchase_amount: String(r.min_purchase_amount ?? 0),
            min_quantity: String(r.min_quantity ?? 1),
            max_quantity: r.max_quantity != null && r.max_quantity > 0 ? String(r.max_quantity) : '',
            applies_to: r.applies_to || 'all',
            target_id: r.target_id ?? '',
            target_classifications: loadedClasses,
            target_categories: loadedCats,
            target_product_codes: loadedProds,
            customer_group: r.customer_group || 'all',
            is_employee_only: Boolean(r.is_employee_only),
            is_first_purchase: Boolean(r.is_first_purchase),
            is_stackable: r.is_stackable !== false,
            priority: String(r.priority ?? (r.applies_to === 'invoice' ? 2 : 1)),
            discount_code: r.discount_code ?? '',
            max_total_redemptions: r.max_total_redemptions && r.max_total_redemptions > 0 ? String(r.max_total_redemptions) : '',
            max_per_customer: r.max_per_customer && r.max_per_customer > 0 ? String(r.max_per_customer) : '',
            max_budget_amount: r.max_budget_amount && r.max_budget_amount > 0 ? String(r.max_budget_amount) : '',
            min_margin_pct: r.min_margin_pct != null && r.min_margin_pct > 0 ? String(r.min_margin_pct) : '',
            outlet_codes: r.outlet_codes ?? [],
            discount_start_date: dateOnly(r.discount_start_date),
            discount_end_date: dateOnly(r.discount_end_date),
            discount_start_time: timeHHMM(r.discount_start_time),
            discount_end_time: timeHHMM(r.discount_end_time),
            excluded_targets_csv: (r.excluded_targets ?? []).join(', '),
            allowed_payment_rules: r.allowed_payment_rules ?? [],
            excluded_payment_methods: r.excluded_payment_methods ?? [],
            payment_match_mode: (r.payment_match_mode === 'PROPORTIONAL' ? 'PROPORTIONAL' : 'FULL') as 'FULL' | 'PROPORTIONAL',
            is_active: r.is_active !== false,
            is_public_published: Boolean(r.is_public_published),
            show_on_cfd: Boolean(r.show_on_cfd),
            public_badge: r.public_badge ?? '',
            public_summary: r.public_summary ?? '',
            public_banner_url: r.public_banner_url ?? '',
        });
    };

    const handleToggleRule = async (r: DiscountRuleItem) => {
        onFeedback(null, null);
        const nextActive = !(r.is_active !== false);
        try {
            await backofficeApi.togglePromo(r.discount_id, nextActive);
            notifyCFDSignageUpdated();
            onFeedback(null, `Aturan diskon "${r.discount_name}" ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal mengubah status aturan diskon.', null);
        }
    };

    const ruleColumns = useMemo<DataGridColumn<DiscountRuleItem>[]>(
        () => [
            {
                key: 'discount_name',
                header: 'Aturan & Priority',
                accessor: (r) =>
                    `P${r.priority ?? 1} ${r.discount_name} #${r.discount_id} ${r.discount_code ?? ''}`,
                render: (r) => (
                    <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px] font-bold">
                                P{r.priority ?? 1}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">{r.discount_name}</span>
                            {r.is_stackable !== false && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                                    Stackable
                                </span>
                            )}
                            {r.is_public_published && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300">
                                    <Globe2 className="w-2.5 h-2.5" /> LP
                                </span>
                            )}
                            {r.show_on_cfd && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                                    <Monitor className="w-2.5 h-2.5" /> CFD
                                </span>
                            )}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            #{r.discount_id}
                            {r.min_quantity > 1 ? ` • Min ${r.min_quantity} pcs` : ''}
                            {r.max_quantity != null && r.max_quantity > 0 ? ` • Maks ${r.max_quantity} pcs` : ''}
                            {r.discount_code ? ` • Kode: ${r.discount_code}` : ''}
                            {r.excluded_targets && r.excluded_targets.length > 0
                                ? ` • Kecuali: ${r.excluded_targets.join(', ')}`
                                : ''}
                            {r.allowed_payment_rules && r.allowed_payment_rules.length > 0
                                ? ` \u2022 Bayar: ${r.allowed_payment_rules
                                      .map((p) =>
                                          p.bank_codes && p.bank_codes.length > 0
                                              ? `${p.method}(${p.bank_codes.join('/')})`
                                              : p.method,
                                      )
                                      .join(', ')}`
                                : ''}
                            {r.excluded_payment_methods && r.excluded_payment_methods.length > 0
                                ? ` \u2022 Tanpa: ${r.excluded_payment_methods.join(', ')}`
                                : ''}
                        </div>
                    </div>
                ),
            },
            {
                key: 'discount_value',
                header: 'Potongan',
                align: 'right',
                accessor: (r) => formatRuleValue(r),
                render: (r) => {
                    const tier2Badge = formatTier2Badge(r);
                    return (
                        <div className="font-extrabold text-indigo-700 dark:text-indigo-400 whitespace-nowrap tabular-nums">
                            {formatRuleValue(r)}
                            {tier2Badge && (
                                <div className="text-[10px] font-semibold text-violet-600 dark:text-violet-400">
                                    {tier2Badge}
                                </div>
                            )}
                            {r.min_purchase_amount > 0 && (
                                <div className="text-[10px] font-normal text-slate-400">
                                    Min Rp {r.min_purchase_amount.toLocaleString('id-ID')}
                                </div>
                            )}
                        </div>
                    );
                },
            },
            {
                key: 'applies_to',
                header: 'Level / Segmen',
                accessor: (r) =>
                    `${r.applies_to || 'all'} ${r.customer_group || 'all'} ${r.target_id || ''} ${(r.target_classifications ?? []).join(' ')} ${(r.target_categories ?? []).join(' ')} ${(r.target_product_codes ?? []).join(' ')}`,
                render: (r) => {
                    const applies = (r.applies_to || 'all').toLowerCase();
                    const isInvoice = applies === 'invoice';
                    const appliesLabel =
                        applies === 'invoice'
                            ? 'INVOICE (Tahap 2)'
                            : applies === 'classification'
                                ? 'KLASIFIKASI'
                                : applies === 'classification_category'
                                    ? 'KLASIFIKASI + KATEGORI'
                                    : applies === 'category'
                                        ? 'KATEGORI'
                                        : applies === 'product'
                                            ? 'PRODUK'
                                            : 'SEMUA PRODUK';
                    const classes = r.target_classifications ?? [];
                    const cats = r.target_categories ?? [];
                    const prods = r.target_product_codes ?? [];
                    return (
                        <div className="space-y-1">
                            <div className="flex items-center gap-1 flex-wrap">
                                <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isInvoice
                                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                            : applies === 'classification' || applies === 'classification_category'
                                                ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                    }`}
                                >
                                    {appliesLabel}
                                </span>
                                <span className="text-[10px] text-slate-500 font-semibold">
                                    • {r.customer_group || 'all'}
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {classes.map((c) => {
                                    const m = getStockClassificationMeta(c);
                                    return (
                                        <span
                                            key={c}
                                            className={`px-1.5 py-0.2 rounded border text-[9.5px] font-bold ${m.badgeClass}`}
                                        >
                                            {m.shortLabel}
                                        </span>
                                    );
                                })}
                                {cats.map((c) => (
                                    <span
                                        key={c}
                                        className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-semibold"
                                    >
                                        {c}
                                    </span>
                                ))}
                                {prods.slice(0, 3).map((p) => (
                                    <span
                                        key={p}
                                        className="px-1.5 py-0.2 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-mono text-[9.5px] font-bold"
                                    >
                                        {p}
                                    </span>
                                ))}
                                {prods.length > 3 && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9.5px] font-bold">
                                        +{prods.length - 3} produk
                                    </span>
                                )}
                                {classes.length === 0 && cats.length === 0 && prods.length === 0 && r.target_id && (
                                    <span className="text-[10px] text-slate-500">{r.target_id}</span>
                                )}
                            </div>
                        </div>
                    );
                },
            },
            {
                key: 'discount_start_date',
                header: 'Jadwal',
                accessor: (r) => {
                    const startD = dateOnly(r.discount_start_date);
                    const endD = dateOnly(r.discount_end_date);
                    return startD || endD ? `${startD || '*'} s/d ${endD || '*'}` : 'Reusable / Tanpa Batas';
                },
                render: (r) => {
                    const startD = dateOnly(r.discount_start_date);
                    const endD = dateOnly(r.discount_end_date);
                    const startT = timeHHMM(r.discount_start_time);
                    const endT = timeHHMM(r.discount_end_time);
                    return (
                        <div className="font-mono text-[10px] text-slate-500 whitespace-nowrap">
                            {startD || endD ? (
                                <div>
                                    {startD || '*'} s/d {endD || '*'}
                                </div>
                            ) : (
                                <span className="font-sans font-semibold text-indigo-600 dark:text-indigo-400">
                                    Reusable / Tanpa Batas
                                </span>
                            )}
                            {(startT || endT) && (
                                <div className="text-amber-600 dark:text-amber-400">
                                    {startT || '00:00'}–{endT || '23:59'}
                                </div>
                            )}
                        </div>
                    );
                },
            },
            {
                key: 'is_active',
                header: 'Status',
                align: 'center',
                accessor: (r) => (r.is_active !== false ? 'Aktif' : 'Non-Aktif'),
                render: (r) => <StatusBadge status={r.is_active !== false} dot />,
            },
            {
                key: '_actions',
                header: 'Aksi',
                align: 'right',
                sortable: false,
                filterable: false,
                render: (r) => {
                    const active = r.is_active !== false;
                    return (
                        <RowActionGroup
                            onDuplicate={() => {
                                handleEditRule(r);
                                setRuleForm((prev) => ({
                                    ...prev,
                                    discount_id: 0,
                                    discount_name: `${r.discount_name} (Salinan)`,
                                    discount_code: '',
                                }));
                                onFeedback(null, `Menyalin "${r.discount_name}" — ubah sesuai kebutuhan lalu klik Simpan.`);
                            }}
                            duplicateTitle="Duplikat aturan diskon ini sebagai aturan baru"
                            onEdit={() => handleEditRule(r)}
                            editTitle="Edit Aturan Diskon"
                            onToggleActive={() => void handleToggleRule(r)}
                            isActive={active}
                            toggleTitle={active ? 'Nonaktifkan Aturan' : 'Aktifkan Aturan'}
                        />
                    );
                },
            },
        ],
        [discountRules],
    );

    const ruleGrid = useDataGrid({
        rows: discountRules,
        columns: ruleColumns,
        getRowId: (r) => r.discount_id,
        pageSize: 50,
    });

    return (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <form
                onSubmit={handleSaveRule}
                className={editModeFormCardClass(ruleForm.discount_id > 0, 'xl:col-span-5 text-xs h-fit')}
            >
                <EditModeBanner
                    isEditing={ruleForm.discount_id > 0}
                    itemLabel={
                        ruleForm.discount_id > 0
                            ? `#${ruleForm.discount_id} — ${ruleForm.discount_name || 'Aturan Diskon'}`
                            : undefined
                    }
                    createTitle="Level 1: Buat Aturan Diskon (Reusable)"
                    createIcon={<Plus className="h-4 w-4 text-indigo-600 shrink-0" />}
                    onCancelEdit={() => setRuleForm(INITIAL_RULE_FORM)}
                />

                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Aturan Diskon *</label>
                    <input
                        required
                        value={ruleForm.discount_name}
                        onChange={(e) => setRuleForm({ ...ruleForm, discount_name: e.target.value })}
                        placeholder="Contoh: Diskon Karyawan Kuota 2 (40%/30%) / Grosir > 10 Pcs"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Target Aplikasi (applies_to)</label>
                        <select
                            value={ruleForm.applies_to}
                            onChange={(e) => {
                                const nextApplies = e.target.value;
                                setRuleForm((prev) => ({
                                    ...prev,
                                    applies_to: nextApplies,
                                    priority: nextApplies === 'invoice' ? '2' : '1',
                                }));
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
                        >
                            <option value="all">Tahap 1 — Semua Produk (Item-Level)</option>
                            <option value="classification">Tahap 1 — Klasifikasi Produk (Multi)</option>
                            <option value="category">Tahap 1 — Kategori Produk (Multi)</option>
                            <option value="classification_category">Tahap 1 — Klasifikasi &amp; Kategori Produk</option>
                            <option value="product">Tahap 1 — Produk Tertentu (Multi)</option>
                            <option value="invoice">Tahap 2 — Total Invoice (Rekomendasi Member)</option>
                        </select>
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Segmen Pelanggan</label>
                        <select
                            value={ruleForm.customer_group}
                            onChange={(e) => {
                const nextGroup = e.target.value;
                const isEmp = nextGroup === 'employee';
                setRuleForm((prev) => ({
                  ...prev,
                  customer_group: nextGroup,
                  is_employee_only: isEmp,
                  priority: isEmp ? '1' : prev.priority,
                  is_stackable: isEmp ? false : prev.is_stackable,
                  tier2_trigger_type:
                    isEmp && prev.tier2_trigger_type === 'none' && Number(prev.secondary_discount_value) > 0
                      ? 'qty_history_quota'
                      : prev.tier2_trigger_type,
                }));
              }}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                        >
                            <option value="all">Semua Pelanggan</option>
                            <option value="member">Semua Member</option>
                            <option value="silver">Tier Silver</option>
                            <option value="gold">Tier Gold</option>
                            <option value="platinum">Tier Platinum</option>
                            <option value="employee">Khusus Karyawan (Dinamis)</option>
                            <option value="institution">Instansi / B2B</option>
                        </select>
                    </div>
                </div>

                {ruleForm.applies_to === 'invoice' && (
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                        <b>Mode Bertingkat (Compounding):</b> Potongan dihitung dari total subtotal keranjang <b>setelah</b> diskon
                        per produk (Tahap 1) selesai diterapkan.
                    </div>
                )}

        {ruleForm.customer_group === 'employee' && (
          <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
            <b>Mode Best-Price Karyawan:</b> Priority otomatis ke <b>1</b> dan <b>Stackable</b> dimatikan agar diskon
            karyawan bertanding (ambil terbesar) dengan promo produk, tidak dijumlahkan.
          </div>
        )}

                <div className="grid grid-cols-3 gap-2">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Potongan</label>
                        <select
                            value={ruleForm.discount_type}
                            onChange={(e) => setRuleForm({ ...ruleForm, discount_type: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2"
                        >
                            <option value="percentage">Persen (%)</option>
                            <option value="fixed">Nominal (Rp)</option>
                            <option value="buy_x_get_y">BOGO (X+Y)</option>
                            <option value="bulk_discount">Grosir (%)</option>
                        </select>
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            {isBogo ? 'Beli X' : 'Nilai Utama (Tier 1)'}
                        </label>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={ruleForm.discount_value}
                            onChange={(e) => setRuleForm({ ...ruleForm, discount_value: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            {isBogo ? 'Gratis Y' : ruleForm.discount_type === 'fixed' ? 'Tier 2 (Rp)' : 'Tier 2 (%)'}
                        </label>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={ruleForm.secondary_discount_value}
                            onChange={(e) => {
                                const nextVal = e.target.value;
                                const parsed = Number(nextVal) || 0;
                                setRuleForm((prev) => ({
                                    ...prev,
                                    secondary_discount_value: nextVal,
                                    tier2_trigger_type:
                                        parsed <= 0
                                            ? 'none'
                                            : prev.tier2_trigger_type === 'none'
                                                ? prev.customer_group === 'employee'
                                                    ? 'qty_history_quota'
                                                    : 'qty_exceeds'
                                                : prev.tier2_trigger_type,
                                }));
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                        />
                    </div>
                </div>

                {/* Panel Dinamis Pemicu Tier 2 (Aktif saat Tier 2 > 0 & bukan BOGO) */}
                {showTier2Panel && (
                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                                Aturan Pemicu Tier 2 (Dinamis • Tanpa Hardcode)
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                    Tier 2 Berjalan Jika *
                                </label>
                                <select
                                    value={ruleForm.tier2_trigger_type}
                                    onChange={(e) => {
                                        const nextType = e.target.value as Tier2TriggerType;
                                        setRuleForm((prev) => ({
                                            ...prev,
                                            tier2_trigger_type: nextType,
                                            tier2_apply_mode:
                                                nextType === 'amount_lte' || nextType === 'amount_gt' ? 'override' : prev.tier2_apply_mode,
                                            tier2_trigger_value:
                                                (nextType === 'qty_exceeds' || nextType === 'qty_history_quota') &&
                                                    !prev.tier2_trigger_value &&
                                                    prev.max_quantity
                                                    ? prev.max_quantity
                                                    : prev.tier2_trigger_value,
                                        }));
                                    }}
                                    className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2 py-1.5 font-semibold"
                                >
                                    <option value="qty_history_quota">Kuota Riwayat + Keranjang &gt; Batas Qty</option>
                                    <option value="qty_exceeds">Qty Transaksi Ini &gt; Batas Qty</option>
                                    <option value="amount_lte">Belanja Maksimal (≤ Nominal Rp)</option>
                                    <option value="amount_gt">Belanja Lebih Dari (&gt; Nominal Rp)</option>
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                    {isAmountTrigger ? 'Batas Nominal Belanja (Rp) *' : 'Batas Ambang Qty (Pcs) *'}
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    step={isAmountTrigger ? '500' : '1'}
                                    value={ruleForm.tier2_trigger_value}
                                    onChange={(e) => {
                                        const nextVal = e.target.value;
                                        setRuleForm((prev) => ({
                                            ...prev,
                                            tier2_trigger_value: nextVal,
                                            max_quantity:
                                                prev.tier2_trigger_type === 'qty_history_quota' && nextVal.trim() !== ''
                                                    ? nextVal
                                                    : prev.max_quantity,
                                        }));
                                    }}
                                    placeholder={isAmountTrigger ? 'Mis: 30000' : 'Mis: 2 atau 10'}
                                    className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-right font-bold"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                Mode Penerapan Tier 2:
                            </span>
                            <div className="inline-flex rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold">
                                <button
                                    type="button"
                                    onClick={() => setRuleForm((p) => ({ ...p, tier2_apply_mode: 'slab' }))}
                                    className={`px-2.5 py-1 rounded-md transition ${ruleForm.tier2_apply_mode === 'slab' ? 'bg-indigo-600 text-white' : 'text-slate-500'
                                        }`}
                                >
                                    Slab (Split Porsi Awal &amp; Sisa)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRuleForm((p) => ({ ...p, tier2_apply_mode: 'override' }))}
                                    className={`px-2.5 py-1 rounded-md transition ${ruleForm.tier2_apply_mode === 'override' ? 'bg-indigo-600 text-white' : 'text-slate-500'
                                        }`}
                                >
                                    Override (Ganti Semua)
                                </button>
                            </div>
                        </div>

                        {tier2SimulationText && (
                            <div className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-indigo-200 dark:border-indigo-800 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                                <b>Simulasi:</b> {tier2SimulationText}
                            </div>
                        )}
                    </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Min Belanja (Rp)</label>
                        <input
                            type="number"
                            min="0"
                            value={ruleForm.min_purchase_amount}
                            onChange={(e) => setRuleForm({ ...ruleForm, min_purchase_amount: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Maks Diskon (Rp)</label>
                        <input
                            type="number"
                            min="0"
                            value={ruleForm.max_discount_amount}
                            onChange={(e) => setRuleForm({ ...ruleForm, max_discount_amount: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Min Qty</label>
                        <input
                            type="number"
                            min="1"
                            step="1"
                            value={ruleForm.min_quantity}
                            onChange={(e) => setRuleForm({ ...ruleForm, min_quantity: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                        />
                    </div>
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            {showTier2Panel && isQtyTrigger ? 'Kuota / Maks Qty' : 'Maks Qty'}
                        </label>
                        <input
                            type="number"
                            min="1"
                            step="1"
                            value={ruleForm.max_quantity}
                            onChange={(e) => {
                                const nextMax = e.target.value;
                                setRuleForm((prev) => ({
                                    ...prev,
                                    max_quantity: nextMax,
                                    tier2_trigger_value:
                                        prev.tier2_trigger_type === 'qty_history_quota' && nextMax.trim() !== ''
                                            ? nextMax
                                            : prev.tier2_trigger_value,
                                }));
                            }}
                            placeholder="Bebas"
                            title="Kosongkan jika tanpa batas qty maksimal; isi mis. 2 untuk kuota Tier 1 sebanyak 2 pcs"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
                        />
                    </div>
                </div>

                {ruleForm.applies_to === 'product' && (
                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/20 p-3">
                        <ProductCodePicker
                            label="Produk Target — Multi-Pilih (Bisa Pilih > 1 Barang)"
                            products={products}
                            selectedCodes={ruleForm.target_product_codes}
                            onChange={(next) =>
                                setRuleForm({
                                    ...ruleForm,
                                    target_product_codes: next,
                                    target_id: next.join(','),
                                })
                            }
                        />
                    </div>
                )}
                {ruleForm.applies_to === 'category' && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
                        <CategoryPicker
                            label="Kategori Produk Target — Multi-Pilih (Bisa > 1 Kategori)"
                            categories={productCategories}
                            selected={ruleForm.target_categories}
                            onChange={(next) =>
                                setRuleForm({
                                    ...ruleForm,
                                    target_categories: next,
                                    target_id: next.join(','),
                                })
                            }
                        />
                    </div>
                )}
                {ruleForm.applies_to === 'classification' && (
                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-1.5">
                        <ClassificationPicker
                            label="Klasifikasi Pergerakan Stok — Multi-Pilih"
                            selected={ruleForm.target_classifications}
                            onChange={(next) =>
                                setRuleForm({
                                    ...ruleForm,
                                    target_classifications: next,
                                    target_id: next.join(','),
                                })
                            }
                        />
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Contoh: pilih <b>Regular</b> saja untuk aturan Diskon Karyawan 40%/30% (barang di luar Regular mendapat 0%).
                        </p>
                    </div>
                )}
                {ruleForm.applies_to === 'classification_category' && (
                    <div className="rounded-xl border border-violet-200 dark:border-violet-900/70 bg-violet-50/40 dark:bg-violet-950/20 p-3 space-y-3">
                        <div className="text-[10.5px] font-semibold text-violet-800 dark:text-violet-300">
                            Aturan Kombinasi (DAN): Barang mendapat diskon jika masuk <b>salah satu Klasifikasi</b> DAN{' '}
                            <b>salah satu Kategori</b> yang dipilih di bawah ini.
                        </div>
                        <ClassificationPicker
                            label="1. Pilih Klasifikasi Produk (Multi-Pilih)"
                            selected={ruleForm.target_classifications}
                            onChange={(next) =>
                                setRuleForm((prev) => ({
                                    ...prev,
                                    target_classifications: next,
                                    target_id: [next.join(','), prev.target_categories.join(',')].filter(Boolean).join(' | '),
                                }))
                            }
                        />
                        <CategoryPicker
                            label="2. Pilih Kategori Produk (Multi-Pilih)"
                            categories={productCategories}
                            selected={ruleForm.target_categories}
                            onChange={(next) =>
                                setRuleForm((prev) => ({
                                    ...prev,
                                    target_categories: next,
                                    target_id: [prev.target_classifications.join(','), next.join(',')].filter(Boolean).join(' | '),
                                }))
                            }
                        />
                    </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Priority (Urutan)</label>
                        <input
                            type="number"
                            min="1"
                            max="99"
                            value={ruleForm.priority}
                            onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
                        />
                    </div>
                    <div className="col-span-2">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Voucher Diskon (Opsional)</label>
                        <input
                            value={ruleForm.discount_code}
                            onChange={(e) => setRuleForm({ ...ruleForm, discount_code: e.target.value.toUpperCase() })}
                            placeholder="Kosong = otomatis tanpa kode"
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
                        />
                    </div>
                </div>

                {/* Kuota Penukaran, Anggaran Subsidi & Proteksi Margin HPP */}
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2">
                    <div className="font-bold text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Proteksi Margin HPP &amp; Batas Kuota / Anggaran (Opsional)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                Kuota Maks. Nota
                            </label>
                            <input
                                type="number"
                                min="0"
                                value={ruleForm.max_total_redemptions}
                                onChange={(e) => setRuleForm({ ...ruleForm, max_total_redemptions: e.target.value })}
                                placeholder="Tanpa batas"
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                Batas Subsidi (Rp)
                            </label>
                            <input
                                type="number"
                                min="0"
                                step="10000"
                                value={ruleForm.max_budget_amount}
                                onChange={(e) => setRuleForm({ ...ruleForm, max_budget_amount: e.target.value })}
                                placeholder="Tanpa batas"
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                Min. Margin HPP (%)
                            </label>
                            <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={ruleForm.min_margin_pct}
                                onChange={(e) => setRuleForm({ ...ruleForm, min_margin_pct: e.target.value })}
                                placeholder="Mis. 10%"
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-bold"
                            />
                        </div>
                    </div>
                </div>

                {/* Multi-Outlet Scope Picker */}
                <OutletScopePicker
                    outlets={outlets}
                    selectedCodes={ruleForm.outlet_codes}
                    onChange={(next) => setRuleForm({ ...ruleForm, outlet_codes: next })}
                />

                {/* Searchable Exclusions Picker */}
                <ProductCodePicker
                    label="Pengecualian / Exclusion Produk (margin tipis, tidak kena diskon ini)"
                    products={products}
                    selectedCodes={ruleForm.excluded_targets_csv
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)}
                    onChange={(next) => setRuleForm({ ...ruleForm, excluded_targets_csv: next.join(', ') })}
                    placeholder="Cari produk untuk dikecualikan..."
                />

                {/* Syarat Metode Pembayaran & Bank (Mode FULL) */}
                <PaymentRuleConditionEditor
                    allowedRules={ruleForm.allowed_payment_rules}
                    excludedMethods={ruleForm.excluded_payment_methods}
                    onChangeAllowed={(next) => setRuleForm((prev) => ({ ...prev, allowed_payment_rules: next }))}
                    onChangeExcluded={(next) => setRuleForm((prev) => ({ ...prev, excluded_payment_methods: next }))}
                />

                {/* Live Stacking Conflict Inspector */}
                <StackingConflictInspector
                    currentId={ruleForm.discount_id}
                    discountType={ruleForm.discount_type}
                    discountValue={tier1Num}
                    appliesTo={ruleForm.applies_to}
                    targetId={ruleForm.target_id}
                    customerGroup={ruleForm.customer_group}
                    isStackable={ruleForm.is_stackable}
                    isActive={ruleForm.is_active}
                    existingRules={discountRules}
                />

                {/* Jadwal Opsional untuk Diskon Mandiri */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-indigo-500" />
                            Jadwal Diskon Mandiri (Opsional / Nullable)
                        </span>
                        {(ruleForm.discount_start_date || ruleForm.discount_end_date || ruleForm.discount_start_time) && (
                            <button
                                type="button"
                                onClick={() =>
                                    setRuleForm((p) => ({
                                        ...p,
                                        discount_start_date: '',
                                        discount_end_date: '',
                                        discount_start_time: '',
                                        discount_end_time: '',
                                    }))
                                }
                                className="text-[10px] font-bold text-slate-500 hover:text-rose-600"
                            >
                                Kosongkan (Reusable)
                            </button>
                        )}
                    </div>
                    <p className="text-[10px] text-slate-500">
                        Biarkan kosong jika aturan ini akan dibungkus jadwal di <b>Level 2 (Program Promo)</b>. Isi tanggal/jam
                        hanya bila berjalan mandiri tanpa wadah Promo.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="text-[10px] font-semibold text-slate-500">Tgl Mulai</label>
                            <input
                                type="date"
                                value={ruleForm.discount_start_date}
                                onChange={(e) => setRuleForm({ ...ruleForm, discount_start_date: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-slate-500">Tgl Berakhir</label>
                            <input
                                type="date"
                                value={ruleForm.discount_end_date}
                                onChange={(e) => setRuleForm({ ...ruleForm, discount_end_date: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-slate-500">Jam Mulai</label>
                            <input
                                type="time"
                                value={ruleForm.discount_start_time}
                                onChange={(e) => setRuleForm({ ...ruleForm, discount_start_time: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-slate-500">Jam Berakhir</label>
                            <input
                                type="time"
                                value={ruleForm.discount_end_time}
                                onChange={(e) => setRuleForm({ ...ruleForm, discount_end_time: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                        <input
                            type="checkbox"
                            checked={ruleForm.is_stackable}
                            onChange={(e) => setRuleForm({ ...ruleForm, is_stackable: e.target.checked })}
                        />
                        Bisa Digabung (Stackable)
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                        <input
                            type="checkbox"
                            checked={ruleForm.is_first_purchase}
                            onChange={(e) => setRuleForm({ ...ruleForm, is_first_purchase: e.target.checked })}
                        />
                        Pembelian Pertama
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold">
                        <input
                            type="checkbox"
                            checked={ruleForm.is_active}
                            onChange={(e) => setRuleForm({ ...ruleForm, is_active: e.target.checked })}
                        />
                        Aktif
                    </label>
                </div>

                <OmnichannelPublishBox
                    entityLabel="Aturan Diskon"
                    isPublicPublished={ruleForm.is_public_published}
                    showOnCFD={ruleForm.show_on_cfd}
                    publicBadge={ruleForm.public_badge}
                    publicSummary={ruleForm.public_summary}
                    publicBannerUrl={ruleForm.public_banner_url}
                    badgePlaceholder="Mis. DISKON 25% / HEMAT Rp 50.000"
                    isEmployeeRestricted={ruleForm.is_employee_only || ruleForm.customer_group === 'employee'}
                    isItemActive={ruleForm.is_active}
                    onChange={(patch) => setRuleForm((prev) => ({ ...prev, ...patch }))}
                    onFeedback={onFeedback}
                />

                <button
                    type="submit"
                    className={`w-full rounded-xl py-2.5 font-extrabold shadow-sm transition ${editModeSubmitButtonClass(
                        ruleForm.discount_id > 0,
                        'bg-indigo-600 hover:bg-indigo-700 text-white',
                    )}`}
                >
                    {ruleForm.discount_id > 0 ? 'Simpan Perubahan Aturan Diskon' : 'Simpan Aturan Diskon Baru'}
                </button>
            </form>

            {/* List Level 1 Rules (Standardized DataGridTable) */}
            <div className="xl:col-span-7 min-w-0 space-y-2">
                <div className="px-1 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Daftar Aturan Diskon Modular (public.t_discount_rules)
                    </h3>
                    <span className="text-[10px] text-slate-400">Urutan eksekusi: Priority kecil → besar</span>
                </div>
                <DataGridTable
                    rows={ruleGrid.visibleRows}
                    exportRows={ruleGrid.sortedRows}
                    columns={ruleColumns}
                    getRowId={(r) => r.discount_id}
                    sortKey={ruleGrid.sortKey}
                    sortDir={ruleGrid.sortDir}
                    onSort={ruleGrid.toggleSort}
                    showInlineFilter
                    columnFilters={ruleGrid.columnFilters}
                    onColumnFilterChange={ruleGrid.setColumnFilter}
                    activeRowId={ruleForm.discount_id > 0 ? ruleForm.discount_id : null}
                    onRowDoubleClick={handleEditRule}
                    hasMore={ruleGrid.hasMore}
                    onLoadMore={ruleGrid.loadMore}
                    emptyText="Belum ada aturan diskon. Buat aturan diskon pertama di form sebelah kiri."
                    hideFooterExport
                />
            </div>
        </div>
    );
}