package domain

import (
	"context"
	"time"
)

// UserRepository provides data access for t_user, t_user_role, t_user_scope, and menu RBAC.
type UserRepository interface {
	FindByID(ctx context.Context, userID int64) (*User, error)
	FindByUsername(ctx context.Context, username string) (*User, error)
	FindActiveUsersWithPIN(ctx context.Context) ([]User, error)
	FindRoleByID(ctx context.Context, roleID int64) (*UserRole, error)
	FindScopesByUserID(ctx context.Context, userID int64) ([]UserScope, error)
	FindMenuAccessByRoleID(ctx context.Context, roleID int64) ([]MenuAccess, error)
	FindActiveSupervisorsWithPIN(ctx context.Context, supervisorUsername string) ([]UserWithRole, error)
	UpdateLoginState(ctx context.Context, userID int64, isLogin bool, terminal string) error
}

// OutletRepository provides data access for public.t_org_outlet.
type OutletRepository interface {
	FindAccessibleOutlets(ctx context.Context, user *User, scopes []UserScope) ([]Outlet, error)
	FindByCodeOrID(ctx context.Context, outletCode string, outletID *int64) (*Outlet, error)
}

// PameranRepository provides data access for public.t_pameran.
type PameranRepository interface {
	FindAccessiblePameran(ctx context.Context, user *User, scopes []UserScope) ([]Pameran, error)
	FindByKodePameran(ctx context.Context, kodePameran string) (*Pameran, error)
}

// SessionRepository provides atomic data access for public.t_sesi_kasir.
type SessionRepository interface {
	FindActiveSession(ctx context.Context, userID int64, kodeCabang string) (*CashierSession, error)
	OpenSession(ctx context.Context, userID int64, kodeCabang string, modalAwal float64) (*CashierSession, error)
	CloseSession(ctx context.Context, sessionID int64, actorUserID int64, actorUserName string, canOverrideOwner bool, totalUangFisik float64) (*CloseSessionResult, error)
}

// ProductRepository provides fast lookup & search over t_produk + t_stok_lokasi and t_customer + t_customer_membership.
type ProductRepository interface {
	FindByScanCode(ctx context.Context, code string, kodeCabang string) (*Product, error)
	FindByKodeProdukBatch(ctx context.Context, codes []string, kodeCabang string) (map[string]Product, error)
	SearchProducts(ctx context.Context, query string, category string, kodeCabang string, limit, offset int) ([]Product, error)
	SearchCustomers(ctx context.Context, query string, limit int) ([]Customer, error)
	FindCustomerByCode(ctx context.Context, custKode string) (*Customer, error)
}

// PromoRepository loads active promotion & discount rules from t_discount_rules, t_promotion*, t_event_promotion, and t_promotions.
type PromoRepository interface {
	FindActiveDiscountRules(ctx context.Context, asOf time.Time, locationCode, eventCode, promoCode string) ([]DiscountRule, error)
	FindActivePromotionBenefits(ctx context.Context, asOf time.Time, locationCode, eventCode string) ([]PromotionBenefit, error)
	FindActivePromoCodeVoucher(ctx context.Context, asOf time.Time, promoCode string) (*PromoCodeVoucher, error)
}

// SaveSaleParams carries validated, repriced data to persist atomically into PostgreSQL.
type SaveSaleParams struct {
	KodePameran      string
	PameranID        *int64
	KodeCabang       string
	KodeSalesType    *int
	EventCode        string
	PromoCode        string
	PromoCodeID      *int64
	PicEventID       *int64
	CustKode         string
	CustName         string
	CustPhone        string
	KodePayment      *int
	NamaBank         string
	NomorRekening    string
	Keterangan       string
	CashierUserID    int64
	CashierName      string
	DeviceID         string
	PaymentMethod    string
	Subtotal         float64
	TotalDiscount    float64
	RoundingAmount   float64
	GrandTotal       float64
	Uang             float64
	Kembalian        float64
	QRISPayload      string
	IdempotencyKey   string
	RedeemPoints     float64
	RedeemCashback   float64
	Items            []PricedCartItem
	Payments         []SalePaymentInput
	AppliedDiscounts []AppliedDiscountLog
}

// SalePaymentInput represents one payment leg (supports split payment).
type SalePaymentInput struct {
	PaymentMethod string  `json:"payment_method" binding:"required"`
	Amount        float64 `json:"amount" binding:"required,gt=0"`
	BankCode      string  `json:"bank_code,omitempty"`
	NamaBank      string  `json:"nama_bank,omitempty"`
}

// VoidSaleParams carries validated cancellation details for atomic void + stock rollback.
type VoidSaleParams struct {
	KodePenjualan  string
	KodeCabang     string
	ActorUserID    int64
	ApprovedBy     string
	CancelReason   string
	CancelEvidence string
	Remarks        string
}

// SalesRepository handles atomic transaction persistence, hold/recall, void/stock rollback, and receipts.
type SalesRepository interface {
	CreateFinalSale(ctx context.Context, params SaveSaleParams) (*SaleTransaction, error)
	CreateHoldSale(ctx context.Context, params SaveSaleParams) (*SaleTransaction, error)
	ListHeldSales(ctx context.Context, kodePameran string, userEntry string, limit int) ([]SaleTransaction, error)
	VoidSale(ctx context.Context, params VoidSaleParams) (*SaleTransaction, *TransactionCancel, error)
	GetSaleByCode(ctx context.Context, kodePenjualan string) (*SaleTransaction, error)
	RecordReprint(ctx context.Context, kodePenjualan string, actorName string) (reprintCount int, reprintedAt time.Time, err error)
}

// HealthChecker verifies backing dependency availability.
type HealthChecker interface {
	Ping(ctx context.Context) error
}
