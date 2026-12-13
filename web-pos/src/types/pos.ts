export interface UserProfile {
  user_id: number;
  user_name: string;
  active: boolean;
  role_id: number | null;
  pameran_id: number | null;
  tenant_id: number | null;
  user_scope_level: string | null;
  entity_id: number | null;
  branch_id: number | null;
  outlet_id: number | null;
  default_outlet_id: number | null;
  is_login: boolean;
  last_login_terminal: string | null;
  supplier_code?: string | null;
  supplier_sub_role?: string;
}

export type RoleAccessMode = 'BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY' | 'SUPPLIER_ONLY';
export type RoleDefaultLanding = 'POS' | 'BACKOFFICE' | 'SUPPLIER';

export interface UserRole {
  role_id: number;
  role_name: string;
  description?: string;
  access_mode?: RoleAccessMode;
  default_landing?: RoleDefaultLanding;
  can_cancel_transaction: boolean;
  can_edit_transaction: boolean;
  can_give_discount: boolean;
  can_issue_refund: boolean;
  can_manage_inventory: boolean;
  can_manage_users: boolean;
  can_view_reports: boolean;
  can_override_price: boolean;
  can_process_membership: boolean;
}

export interface UserScope {
  scope_id: number;
  user_id: number;
  tenant_id: number | null;
  entity_id: number | null;
  branch_id: number | null;
  outlet_id: number | null;
  role_id: number | null;
}

export interface MenuAccess {
  menu_id: number;
  parent_id: number | null;
  menu_name: string;
  menu_caption: string | null;
  menu_icon: string | null;
  menu_url: string | null;
  form_name: string | null;
  web_route?: string | null;
  is_web_enabled?: boolean;
  menu_order: number | null;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export interface Outlet {
  outlet_id: number;
  tenant_id?: number | null;
  entity_id?: number | null;
  branch_id: number | null;
  default_warehouse_id?: number | null;
  default_warehouse_code?: string;
  entity_name?: string;
  entity_legal_name?: string;
  entity_npwp?: string;
  entity_alamat?: string;
  entity_phone?: string;
  entity_logo_url?: string;
  tenant_brand_name?: string;
  tenant_logo_url?: string;
  branch_name?: string;
  outlet_code: string;
  outlet_name: string;
  outlet_type: string | null;
  alamat?: string | null;
  kota?: string | null;
  phone?: string | null;
  logo_url?: string;
  is_active: boolean;
  is_pkp: boolean;
  tax_rate: number;
  service_charge_rate: number;
  rounding_mode?: string;
  rounding_value?: number;
  is_tax_included?: boolean;
  is_current_event?: boolean;
  receipt_header: string | null;
  receipt_header_2: string | null;
  receipt_footer: string | null;
  receipt_footer_2: string | null;
  use_sesi_kasir: boolean;
}

export interface Pameran {
  kode_pameran: string;
  pameran_id: number | null;
  tenant_id?: number | null;
  outlet_id?: number | null;
  nama_pameran: string;
  is_current_event: boolean;
  tax_rate: number;
  service_charge_rate: number;
  rounding_mode: string | null;
  rounding_value: number;
  currency_symbol: string | null;
  is_tax_included: boolean;
  header_struk_1: string | null;
  header_struk_2: string | null;
  footer_struk_1: string | null;
  footer_struk_2: string | null;
}

export interface LoginResponse {
  session_id?: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_at: string;
  refresh_expires_at: string;
  is_super_admin: boolean;
  user: UserProfile;
  role: UserRole | null;
  scopes: UserScope[];
  menus: MenuAccess[];
  accessible_outlets: Outlet[];
  accessible_pameran: Pameran[];
}

export interface VerifyPINResponse {
  authorized: boolean;
  permission?: string;
  supervisor: {
    user_id: number;
    user_name: string;
    role_id: number;
    role_name: string;
  };
  verified_at: string;
}

export interface ShiftDenomination {
  denom: number;
  qty: number;
  subtotal: number;
}

export interface NonCashReconciliationItem {
  payment_method: string;
  system_amount: number;
  actual_amount: number;
  variance: number;
  ref_note?: string;
}

export interface CashierSession {
  id_sesi: number;
  kode_cabang: string;
  user_id: string;
  waktu_buka: string;
  waktu_tutup: string | null;
  modal_awal: number;
  total_penjualan_sistem: number;
  total_uang_fisik: number;
  selisih: number;
  status_sesi: string;
  opening_denominations?: ShiftDenomination[];
  closing_denominations?: ShiftDenomination[];
  variance_reason?: string;
  verified_by?: string;
  verified_at?: string | null;
  retained_float?: number;
  cash_to_deposit?: number;
  blind_closing_used?: boolean;
  non_cash_reconciliation?: NonCashReconciliationItem[];
  non_cash_variance_total?: number;
  is_force_closed?: boolean;
  force_closed_by?: string;
  force_close_reason?: string;
}

export interface LastClosedShiftInfo {
  id_sesi: number;
  cashier_name: string;
  waktu_tutup?: string | null;
  retained_float: number;
}

export interface ActiveSessionInfo {
  kode_cabang: string;
  use_sesi_kasir: boolean;
  must_open_session: boolean;
  has_active_session: boolean;
  today_eod_locked?: boolean;
  suggested_opening_float?: number;
  last_closed_shift?: LastClosedShiftInfo | null;
  session: CashierSession | null;
}

export interface ShiftCashFlowRow {
  id_arus: number;
  tanggal: string;
  kode_cabang: string;
  jenis_transaksi: 'MASUK' | 'KELUAR' | string;
  kategori: string;
  jumlah: number;
  keterangan: string;
  no_referensi: string;
  is_safe_drop?: boolean;
  verified_by?: string;
  verified_at?: string | null;
}

export interface ShiftPaymentSummary {
  payment_method: string;
  tx_count: number;
  total_amount: number;
}

export interface ShiftSummaryResult {
  session: CashierSession | null;
  cash_sales_total: number;
  non_cash_total: number;
  cash_in_total: number;
  cash_out_total: number;
  expected_cash: number;
  payment_breakdown: ShiftPaymentSummary[];
  cash_flows: ShiftCashFlowRow[];
  held_tx_count?: number;
  blind_closing_enabled?: boolean;
  expected_cash_hidden?: boolean;
  variance_tolerance?: number;
  block_close_if_held?: boolean;
  safe_drop_total?: number;
  cash_drawer_limit?: number;
  drawer_limit_exceeded?: boolean;
  cash_out_pin_threshold?: number;
}

export interface ClosingReceipt {
  id_sesi: number;
  kode_cabang: string;
  cashier_user_id: string;
  cashier_user_name: string;
  waktu_buka: string;
  waktu_tutup: string;
  modal_awal: number;
  total_penjualan_sistem: number;
  cash_sales_total?: number;
  non_cash_total?: number;
  cash_in_total?: number;
  cash_out_total?: number;
  expected_cash: number;
  total_uang_fisik: number;
  selisih: number;
  variance_status: 'BALANCED' | 'OVER' | 'SHORT';
  payment_breakdown?: ShiftPaymentSummary[];
  variance_reason?: string;
  verified_by?: string;
  retained_float?: number;
  cash_to_deposit?: number;
  blind_closing_used?: boolean;
  closing_denominations?: ShiftDenomination[];
  safe_drop_total?: number;
  non_cash_reconciliation?: NonCashReconciliationItem[];
  non_cash_variance_total?: number;
}

export interface CloseSessionResult {
  session: CashierSession;
  expected_cash: number;
  closing_receipt: ClosingReceipt;
}

export interface Product {
  tenant_id?: number | null;
  entity_id?: number | null;
  entity_name?: string;
  kode_produk: string;
  nama_produk: string;
  kode_isbn: string | null;
  kode_barcode: string | null;
  image_url?: string | null;
  promo_badge?: string | null;
  satuan: string | null;
  harga: number;
  diskon: number;
  hpp?: number;
  category: string | null;
  product_line_code?: string | null;
  stock_classification?: string;
  classification_locked?: boolean;
  classification_source?: string;
  classification_updated_at?: string | null;
  kode_suplier?: string | null;
  nama_suplier?: string | null;
  status_aktif: string;
  qty_fisik?: number | null;
  qty_booked?: number | null;
  qty_available?: number | null;
  rak_display?: string | null;
}

export interface ProductScanResult {
  raw_input: string;
  code: string;
  qty: number;
  product: Product;
}

export interface Customer {
  acquisition_source?: string | null;
  customer_id: number;
  kode_customer: string;
  nama_customer: string;
  alamat_customer: string | null;
  telepon_customer: string | null;
  remark?: string | null;
  is_employee: boolean;
  is_institution: boolean;
  is_member: boolean;
  membership_id?: number | null;
  membership_name?: string | null;
  membership_discount?: number;
  membership_active: boolean;
  total_points: number;
  cashback_balance: number;
}

export interface SalesTypeOption {
  id: number;
  code: string;
  name: string;
  is_event: boolean;
  is_active: boolean;
}

export interface EventPICOption {
  sales_id: number;
  customer_id: number;
  kode_customer: string;
  nama_pic: string;
  pic_type?: string;
  default_commission_pct?: number;
  assigned_area?: string | null;
  organization_name?: string | null;
  payout_method?: string;
  phone?: string | null;
}

export interface POSEventOption {
  event_id: number;
  kode_event: string;
  nama_event: string;
  event_desc?: string | null;
  event_start_date?: string | null;
  event_end_date?: string | null;
  is_all_day?: boolean;
  event_start_time?: string | null;
  event_end_time?: string | null;
  is_live_now?: boolean;
  event_status: string;
  is_current_event: boolean;
  event_sls_id?: number | null;
  pic_name?: string | null;
  event_sls_comm_prctg?: number;
  promotion_id?: number | null;
  promotion_name?: string | null;
  event_cst_id?: number | null;
  cust_kode?: string | null;
  cust_name?: string | null;
  cust_phone?: string | null;
}

export interface POSActivePromoOption {
  source: string;
  id: number;
  code: string;
  name: string;
  discount_type: string;
  discount_value: number;
  customer_group?: string;
}

export interface POSSalesContext {
  sales_types: SalesTypeOption[];
  events: POSEventOption[];
  pics: EventPICOption[];
  active_promos: POSActivePromoOption[];
}

export interface CartItemInput {
  kode_produk: string;
  qty: number;
  override_price?: number;
  manual_discount_percent?: number;
  is_promo_bonus?: boolean;
  is_split_line?: boolean;
  is_complimentary?: boolean;
  complimentary_reason?: string;
  cost_bearer?: 'INTERNAL' | 'SUPPLIER' | string;
  complimentary_approved_by?: string;
  complimentary_note?: string;
  is_bundle_child?: boolean;
}

export interface PricedCartItem {
  seq: number;
  kode_produk: string;
  kode_barcode?: string | null;
  nama_produk: string;
  stock_classification?: string;
  satuan?: string | null;
  qty: number;
  harga: number;
  diskon_persen: number;
  diskon_angka: number;
  harga_net: number;
  total: number;
  tax_amount: number;
  service_charge: number;
  is_promo_bonus: boolean;
  is_split_line?: boolean;
  promo_label?: string;
  discount_source?: string;
  promotion_id?: number | null;
  discount_rule_id?: number | null;
  event_id?: number | null;
  is_complimentary?: boolean;
  complimentary_reason?: string;
  cost_bearer?: 'INTERNAL' | 'SUPPLIER' | string;
  complimentary_approved_by?: string;
  complimentary_note?: string;
  hpp_snapshot?: number;
  is_bundle_parent?: boolean;
  is_bundle_child?: boolean;
  bundle_code?: string;
  bundle_parent_seq?: number | null;
  bundle_mode?: string;
  allocated_revenue?: number;
}

export interface CartAlert {
  type: 'EMPLOYEE_QUOTA' | 'APPLIED' | 'OFFER_BOGO' | 'CART_BENEFIT' | 'UPSELL' | string;
  title: string;
  message: string;
  kode_produk?: string;
}

export interface UpsellPrompt {
  type: 'BOGO_ALMOST_MET' | 'MEMBER_BOGO_AVAILABLE' | 'MIN_PURCHASE_ALMOST_MET' | string;
  kode_produk?: string;
  nama_produk?: string;
  title: string;
  message: string;
  action_label: string;
  add_qty?: number;
  requires_member: boolean;
  promotion_id?: number | null;
  discount_rule_id?: number | null;
}

export interface RepriceCartResult {
  items: PricedCartItem[];
  customer?: Customer | null;
  applied_promo_code?: string;
  applied_promo_id?: number | null;
  subtotal: number;
  item_discount_total: number;
  cart_discount_total: number;
  total_discount: number;
  tax_amount: number;
  service_charge: number;
  rounding_amount: number;
  rounding_mode?: string;
  rounding_value?: number;
  grand_total: number;
  total_saved: number;
  upsell_prompts: UpsellPrompt[];
  alerts?: CartAlert[];
  applied_event_id?: number | null;
  applied_discounts?: AppliedDiscountLog[];
}

export interface QRISGenerateResult {
  payload: string;
  amount: number;
  crc: string;
  terminal_id?: string;
  generated_at: string;
  expires_at: string;
}

export interface SalePaymentInput {
  payment_method: string;
  amount: number;
  bank_code?: string;
  nama_bank?: string;
}

export interface SaleMaster {
  penjualan_id: number;
  kode_penjualan: string;
  tanggal: string;
  kode_pameran: string | null;
  cust_kode: string | null;
  cust_name: string | null;
  status: string;
  total: number;
  diskon: number;
  rounding_amount?: number;
  grand_total: number;
  user_entry: string;
  waktu: string;
  uang: number;
  kembalian: number;
  payment_status: string;
  nama_bank?: string | null;
}

export interface SaleDetail {
  kode_penjualan: string;
  kode_produk: string;
  nama_produk?: string;
  jumlah: number;
  diskon_persen: number;
  diskon_angka: number;
  harga: number;
  total: number;
  harga_net: number;
  seq: number;
  payment_method: string;
  is_complimentary?: boolean;
  complimentary_reason?: string | null;
  cost_bearer?: string | null;
  complimentary_approved_by?: string | null;
  complimentary_note?: string | null;
  hpp_snapshot?: number;
  is_bundle_parent?: boolean;
  is_bundle_child?: boolean;
  bundle_code?: string | null;
  bundle_parent_seq?: number | null;
  allocated_revenue?: number;
}

export interface SaleTransaction {
  master: SaleMaster;
  items: SaleDetail[];
  payments?: Array<{
    payment_id: number;
    payment_method: string;
    amount: number;
    payment_status: string;
  }>;
}

export interface ReceiptPayload {
  kode_penjualan: string;
  tanggal: string;
  waktu: string;
  status: string;
  cashier_name: string;
  kode_pameran?: string | null;
  currency_symbol: string;
  logo_url?: string;
  header_lines: string[];
  footer_lines: string[];
  customer_code?: string | null;
  customer_name?: string | null;
  items: SaleDetail[];
  payments: Array<{
    payment_method: string;
    amount: number; nama_bank?: string | null; bank_code?: string | null;
  }>;
  applied_discounts?: AppliedDiscountLog[];
  subtotal: number;
  total_discount: number;
  rounding_amount?: number;
  grand_total: number;
  uang_diterima: number;
  kembalian: number;
  is_copy?: boolean;
  reprint_count?: number;
  reprinted_at?: string | null;
  reprinted_by?: string;
  reprint_source?: string;
  nama_bank?: string | null;
}

export interface DisplayWSMessage {
  type: 'CONNECTED' | 'UPDATE_CART' | 'SHOW_QRIS' | 'HIDE_QRIS' | 'TX_DONE' | 'CLOSE_DISPLAY' | 'REFRESH_SIGNAGE';
  terminal_id: string;
  payload?: unknown;
  timestamp: string;
}

export interface AppliedDiscountLog {
  seq_item?: number | null;
  kode_produk?: string | null;
  apply_stage: 'ITEM' | 'INVOICE' | string;
  priority: number;
  discount_id?: number | null;
  promotion_id?: number | null;
  event_id?: number | null;
  discount_name: string;
  base_amount: number;
  discount_amount: number;
}

// Pada interface PricedCartItem, tambahkan:
//   event_id?: number | null;

// Pada interface RepriceCartResult, tambahkan:
//   applied_event_id?: number | null;
//   applied_discounts?: AppliedDiscountLog[];

export interface PaymentRuleCondition {
  method: string;
  bank_codes?: string[];
}

export interface PaymentContextInput {
  payment_method: string;
  bank_code?: string;
  nama_bank?: string;
  amount?: number;
}
