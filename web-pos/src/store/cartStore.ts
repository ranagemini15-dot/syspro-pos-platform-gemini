import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CartItemInput, Customer, POSEventOption, ReceiptPayload, RepriceCartResult } from '../types/pos';

export interface LocalCartLine extends CartItemInput {
  nama_produk?: string;
  qty_available?: number | null;
}

function consolidateQty(lines: LocalCartLine[], kodeProduk: string, nextQty: number): LocalCartLine[] {
  const cleanQty = Math.round(nextQty * 1000) / 1000;
  if (cleanQty <= 0) {
    return lines.filter((l) => l.kode_produk !== kodeProduk);
  }
  let replaced = false;
  const result: LocalCartLine[] = [];
  for (const line of lines) {
    if (line.kode_produk === kodeProduk && !line.is_promo_bonus) {
      if (!replaced) {
        result.push({ ...line, qty: cleanQty });
        replaced = true;
      }
    } else {
      result.push(line);
    }
  }
  return result;
}

interface CartState {
  lines: LocalCartLine[];
  lastScannedCode: string | null;
  lastScannedAt: number;
  customer: Customer | null;
  isEmployee: boolean;
  employeeDiscountPercent: number;
  globalDiscountPercent: number;
  globalDiscountAmount: number;

  // Sales Channel & Event Context (default: Store = 18; optional Event + PIC + Promo)
  salesTypeId: number;
  salesTypeName: string;
  isEventMode: boolean;
  selectedEvent: POSEventOption | null;
  picEventId: number | null;
  picEventName: string;
  eventCode: string;
  promoCode: string;

  notes: string;
  priced: RepriceCartResult | null;
  isRepricing: boolean;
  repriceError: string | null;
  lastReceipt: ReceiptPayload | null;

  addItem: (kodeProduk: string, qty: number, namaProduk?: string, qtyAvailable?: number | null) => void;
  adjustQty: (kodeProduk: string, delta: number) => void;
  updateQty: (kodeProduk: string, qty: number) => void;
  removeItem: (kodeProduk: string) => void;
  setOverridePrice: (kodeProduk: string, price: number | undefined) => void;
  setManualDiscount: (kodeProduk: string, percent: number) => void;
  setComplimentary: (
    kodeProduk: string,
    payload: {
      is_complimentary: boolean;
      complimentary_reason: string;
      cost_bearer: 'INTERNAL' | 'SUPPLIER' | string;
      complimentary_approved_by: string;
      complimentary_note?: string;
    } | null,
  ) => void;
  setAllComplimentary: (
    payload: {
      is_complimentary: boolean;
      complimentary_reason: string;
      cost_bearer: 'INTERNAL' | 'SUPPLIER' | string;
      complimentary_approved_by: string;
      complimentary_note?: string;
    } | null,
  ) => void;
  setCustomer: (customer: Customer | null) => void;
  setIsEmployee: (val: boolean) => void;
  setEmployeeDiscountPercent: (pct: number) => void;
  setGlobalDiscount: (percent: number, amount: number) => void;
  setSalesType: (id: number, name: string, isEvent: boolean) => void;
  setSelectedEvent: (ev: POSEventOption | null) => void;
  setPicEvent: (picId: number | null, picName: string) => void;
  setEventCode: (code: string) => void;
  setPromoCode: (code: string) => void;
  setNotes: (notes: string) => void;
  setPriced: (res: RepriceCartResult | null, error?: string | null) => void;
  setIsRepricing: (loading: boolean) => void;
  setLastReceipt: (receipt: ReceiptPayload | null) => void;
  loadFromHold: (items: LocalCartLine[], custKode?: string | null) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      lastScannedCode: null,
      lastScannedAt: 0,
      customer: null,
      isEmployee: false,
      employeeDiscountPercent: 0,
      globalDiscountPercent: 0,
      globalDiscountAmount: 0,

      salesTypeId: 18,
      salesTypeName: 'Store',
      isEventMode: false,
      selectedEvent: null,
      picEventId: null,
      picEventName: '',
      eventCode: '',
      promoCode: '',

      notes: '',
      priced: null,
      isRepricing: false,
      repriceError: null,
      lastReceipt: null,

      addItem: (kodeProduk, qty, namaProduk, qtyAvailable) =>
        set((state) => {
          const idx = state.lines.findIndex(
            (l) => l.kode_produk === kodeProduk && !l.is_promo_bonus,
          );
          const nowTs = Date.now();
          if (idx >= 0) {
            const existing = state.lines[idx];
            const updated = {
              ...existing,
              qty: existing.qty + qty,
              nama_produk: namaProduk ?? existing.nama_produk,
              qty_available: qtyAvailable ?? existing.qty_available,
            };
            return {
              lines: state.lines.map((l, i) => (i === idx ? updated : l)),
              lastScannedCode: kodeProduk,
              lastScannedAt: nowTs,
            };
          }
          return {
            lines: [
              ...state.lines,
              {
                kode_produk: kodeProduk,
                qty,
                nama_produk: namaProduk,
                qty_available: qtyAvailable,
              },
            ],
            lastScannedCode: kodeProduk,
            lastScannedAt: nowTs,
          };
        }),

      adjustQty: (kodeProduk, delta) =>
        set((state) => {
          if (delta === 0) return state;
          const matching = state.lines.filter((l) => l.kode_produk === kodeProduk && !l.is_promo_bonus);
          if (matching.length === 0) return state;
          const currentTotal = matching.reduce((sum, l) => sum + l.qty, 0);
          return { lines: consolidateQty(state.lines, kodeProduk, currentTotal + delta) };
        }),

      updateQty: (kodeProduk, qty) =>
        set((state) => ({
          lines: consolidateQty(state.lines, kodeProduk, qty),
        })),

      removeItem: (kodeProduk) =>
        set((state) => ({
          lines: state.lines.filter((l) => l.kode_produk !== kodeProduk),
        })),

      setOverridePrice: (kodeProduk, price) =>
        set((state) => ({
          lines: state.lines.map((l) =>
            l.kode_produk === kodeProduk ? { ...l, override_price: price } : l,
          ),
        })),

      setManualDiscount: (kodeProduk, percent) =>
        set((state) => ({
          lines: state.lines.map((l) =>
            l.kode_produk === kodeProduk
              ? {
                  ...l,
                  manual_discount_percent: percent,
                  is_complimentary: false,
                  complimentary_reason: undefined,
                  cost_bearer: undefined,
                  complimentary_approved_by: undefined,
                  complimentary_note: undefined,
                }
              : l,
          ),
        })),

      setComplimentary: (kodeProduk, payload) =>
        set((state) => ({
          lines: state.lines.map((l) => {
            if (l.kode_produk !== kodeProduk || l.is_promo_bonus) return l;
            if (!payload || !payload.is_complimentary) {
              return {
                ...l,
                is_complimentary: false,
                complimentary_reason: undefined,
                cost_bearer: undefined,
                complimentary_approved_by: undefined,
                complimentary_note: undefined,
              };
            }
            return {
              ...l,
              override_price: undefined,
              manual_discount_percent: undefined,
              is_complimentary: true,
              complimentary_reason: payload.complimentary_reason,
              cost_bearer: payload.cost_bearer,
              complimentary_approved_by: payload.complimentary_approved_by,
              complimentary_note: payload.complimentary_note,
            };
          }),
        })),

      setAllComplimentary: (payload) =>
        set((state) => ({
          lines: state.lines.map((l) => {
            if (l.is_promo_bonus) return l;
            if (!payload || !payload.is_complimentary) {
              return {
                ...l,
                is_complimentary: false,
                complimentary_reason: undefined,
                cost_bearer: undefined,
                complimentary_approved_by: undefined,
                complimentary_note: undefined,
              };
            }
            return {
              ...l,
              override_price: undefined,
              manual_discount_percent: undefined,
              is_complimentary: true,
              complimentary_reason: payload.complimentary_reason,
              cost_bearer: payload.cost_bearer,
              complimentary_approved_by: payload.complimentary_approved_by,
              complimentary_note: payload.complimentary_note,
            };
          }),
        })),

      setCustomer: (customer) =>
        set({
          customer,
          isEmployee: customer ? customer.is_employee : false,
        }),

      setIsEmployee: (isEmployee) => set({ isEmployee }),
      setEmployeeDiscountPercent: (employeeDiscountPercent) => set({ employeeDiscountPercent }),
      setGlobalDiscount: (globalDiscountPercent, globalDiscountAmount) =>
        set({ globalDiscountPercent, globalDiscountAmount }),

      setSalesType: (salesTypeId, salesTypeName, isEventMode) =>
        set((state) => ({
          salesTypeId,
          salesTypeName,
          isEventMode,
          // When switching back to Store default, clear event-specific fields
          selectedEvent: isEventMode ? state.selectedEvent : null,
          eventCode: isEventMode ? state.eventCode : '',
          picEventId: isEventMode ? state.picEventId : null,
          picEventName: isEventMode ? state.picEventName : '',
        })),

      setSelectedEvent: (ev) =>
        set({
          selectedEvent: ev,
          eventCode: ev?.kode_event ?? '',
          picEventId: ev?.event_sls_id ?? null,
          picEventName: ev?.pic_name ?? '',
          promoCode: ev?.promotion_name ?? '',
        }),

      setPicEvent: (picEventId, picEventName) => set({ picEventId, picEventName }),
      setEventCode: (eventCode) => set({ eventCode }),
      setPromoCode: (promoCode) => set({ promoCode }),
      setNotes: (notes) => set({ notes }),
      setPriced: (priced, repriceError = null) => set({ priced, repriceError }),
      setIsRepricing: (isRepricing) => set({ isRepricing }),
      setLastReceipt: (lastReceipt) => set({ lastReceipt }),

      loadFromHold: (items) =>
        set({
          lines: items,
          priced: null,
          repriceError: null,
        }),

      // Preserves active Store/Event/PIC session context & lastReceipt for high-speed consecutive checkout
      clearCart: () =>
        set((state) => ({
          lines: [],
          customer: null,
          isEmployee: false,
          employeeDiscountPercent: 0,
          globalDiscountPercent: 0,
          globalDiscountAmount: 0,
          promoCode: state.isEventMode ? (state.selectedEvent?.promotion_name ?? '') : '',
          notes: '',
          priced: null,
          repriceError: null,
        })),
    }),
    {
      name: 'syspro-pos-cart-draft',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        lines: state.lines,
        customer: state.customer,
        isEmployee: state.isEmployee,
        employeeDiscountPercent: state.employeeDiscountPercent,
        globalDiscountPercent: state.globalDiscountPercent,
        globalDiscountAmount: state.globalDiscountAmount,
        salesTypeId: state.salesTypeId,
        salesTypeName: state.salesTypeName,
        isEventMode: state.isEventMode,
        selectedEvent: state.selectedEvent,
        picEventId: state.picEventId,
        picEventName: state.picEventName,
        eventCode: state.eventCode,
        promoCode: state.promoCode,
        notes: state.notes,
      }),
    },
  ),
);