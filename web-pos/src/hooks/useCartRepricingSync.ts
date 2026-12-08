import { useEffect, useRef } from 'react';
import { APIError, posApi } from '../lib/api';

type PricedResult = Awaited<ReturnType<typeof posApi.repriceCart>>;

interface RepriceSyncLine {
    kode_produk: string;
    qty: number;
    override_price?: number;
    manual_discount_percent?: number;
    is_complimentary?: boolean;
    complimentary_reason?: string;
    cost_bearer?: 'INTERNAL' | 'SUPPLIER' | string;
    complimentary_approved_by?: string;
    complimentary_note?: string;
}

interface UseCartRepricingSyncParams {
    lines: RepriceSyncLine[];
    custKode: string;
    isEmployee: boolean;
    employeeDiscountPercent: number;
    globalDiscountPercent: number;
    globalDiscountAmount: number;
    eventCode: string;
    promoCode: string;
    kodePameran: string;
    kodeCabang: string;
    terminalId: string;
    setPriced: (priced: PricedResult | null, error: string | null) => void;
    setIsRepricing: (repricing: boolean) => void;
}

export function useCartRepricingSync({
    lines,
    custKode,
    isEmployee,
    employeeDiscountPercent,
    globalDiscountPercent,
    globalDiscountAmount,
    eventCode,
    promoCode,
    kodePameran,
    kodeCabang,
    terminalId,
    setPriced,
    setIsRepricing,
}: UseCartRepricingSyncParams) {
    const hadItemsRef = useRef(false);

    useEffect(() => {
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            if (lines.length === 0) {
                setPriced(null, null);
                if (hadItemsRef.current) {
                    hadItemsRef.current = false;
                    void posApi
                        .repriceCart(
                            {
                                kode_pameran: kodePameran,
                                kode_cabang: kodeCabang,
                                terminal_id: terminalId,
                                cust_kode: custKode,
                                is_employee: isEmployee,
                                employee_discount_percent: employeeDiscountPercent,
                                event_code: eventCode,
                                promo_code: promoCode,
                                items: [],
                            },
                            controller.signal,
                        )
                        .catch(() => { });
                }
                return;
            }

            hadItemsRef.current = true;
            setIsRepricing(true);
            try {
                const result = await posApi.repriceCart(
                    {
                        kode_pameran: kodePameran,
                        kode_cabang: kodeCabang,
                        terminal_id: terminalId,
                        cust_kode: custKode,
                        is_employee: isEmployee,
                        employee_discount_percent: employeeDiscountPercent,
                        global_discount_percent: globalDiscountPercent,
                        global_discount_amount: globalDiscountAmount,
                        event_code: eventCode,
                        promo_code: promoCode,
                        items: lines.map((l) => ({
                            kode_produk: l.kode_produk,
                            qty: l.qty,
                            override_price: l.override_price,
                            manual_discount_percent: l.manual_discount_percent,
                            is_complimentary: l.is_complimentary,
                            complimentary_reason: l.complimentary_reason,
                            cost_bearer: l.cost_bearer,
                            complimentary_approved_by: l.complimentary_approved_by,
                            complimentary_note: l.complimentary_note,
                        })),
                    },
                    controller.signal,
                );
                if (!controller.signal.aborted) {
                    setPriced(result, null);
                }
            } catch (err) {
                if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
                    return;
                }
                setPriced(null, err instanceof APIError ? err.message : 'Gagal menghitung ulang keranjang.');
            } finally {
                if (!controller.signal.aborted) setIsRepricing(false);
            }
        }, 100);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [
        lines,
        custKode,
        isEmployee,
        employeeDiscountPercent,
        globalDiscountPercent,
        globalDiscountAmount,
        eventCode,
        promoCode,
        kodePameran,
        kodeCabang,
        terminalId,
        setPriced,
        setIsRepricing,
    ]);
}