package domain

import "time"

// Warehouse represents an operational or distribution warehouse/storage facility
// mapped to public.t_inv_warehouse within the Multi-Tenant ERP/SCM hierarchy.
type Warehouse struct {
	WarehouseID         int64      `json:"warehouse_id"`
	TenantID            int64      `json:"tenant_id"`
	EntityID            *int64     `json:"entity_id,omitempty"`
	EntityCode          *string    `json:"entity_code,omitempty"`
	EntityName          *string    `json:"entity_name,omitempty"`
	BranchID            *int64     `json:"branch_id,omitempty"`
	BranchCode          *string    `json:"branch_code,omitempty"`
	BranchName          *string    `json:"branch_name,omitempty"`
	OutletID            *int64     `json:"outlet_id,omitempty"`
	OutletCode          *string    `json:"outlet_code,omitempty"`
	OutletName          *string    `json:"outlet_name,omitempty"`
	WarehouseCode       string     `json:"warehouse_code"`
	WarehouseName       string     `json:"warehouse_name"`
	WarehouseType       string     `json:"warehouse_type"` // CENTRAL_DC, BRANCH_WH, STORE_STOCK, EXHIBITION_BOX, TRANSIT, QUARANTINE
	Address             *string    `json:"address,omitempty"`
	Phone               *string    `json:"phone,omitempty"`
	AllowNegativeStock  bool       `json:"allow_negative_stock"`
	IsActive            bool       `json:"is_active"`
	IsDefaultForOutlet  bool       `json:"is_default_for_outlet"`
	LocationCount       int        `json:"location_count"`
	ActiveLocationCount int        `json:"active_location_count"`
	CreatedBy           *string    `json:"created_by,omitempty"`
	UpdatedBy           *string    `json:"updated_by,omitempty"`
	CreatedAt           *time.Time `json:"created_at,omitempty"`
	UpdatedAt           *time.Time `json:"updated_at,omitempty"`
}

// WarehouseFilter defines query filters for listing warehouses.
type WarehouseFilter struct {
	EntityID        *int64
	BranchID        *int64
	OutletID        *int64
	WarehouseType   string
	Search          string
	IncludeInactive bool
}

// WarehouseUpsertInput is the payload for creating or updating a warehouse.
type WarehouseUpsertInput struct {
	WarehouseID        int64   `json:"warehouse_id"`
	TenantID           *int64  `json:"tenant_id,omitempty"`
	EntityID           int64   `json:"entity_id"`
	BranchID           *int64  `json:"branch_id,omitempty"`
	OutletID           *int64  `json:"outlet_id,omitempty"`
	WarehouseCode      string  `json:"warehouse_code"`
	WarehouseName      string  `json:"warehouse_name"`
	WarehouseType      string  `json:"warehouse_type"`
	Address            *string `json:"address,omitempty"`
	Phone              *string `json:"phone,omitempty"`
	AllowNegativeStock bool    `json:"allow_negative_stock"`
	IsActive           bool    `json:"is_active"`
	SetAsOutletDefault bool    `json:"set_as_outlet_default"`
}

// WarehouseLocation represents a rack, shelf, or bin location inside a warehouse (public.t_inv_location).
type WarehouseLocation struct {
	LocationID    int64      `json:"location_id"`
	TenantID      int64      `json:"tenant_id"`
	EntityID      *int64     `json:"entity_id,omitempty"`
	WarehouseID   int64      `json:"warehouse_id"`
	WarehouseCode string     `json:"warehouse_code,omitempty"`
	WarehouseName string     `json:"warehouse_name,omitempty"`
	LocationCode  string     `json:"location_code"`
	LocationName  string     `json:"location_name"`
	LocationType  string     `json:"location_type"` // STORAGE, PICKING, RECEIVING, STAGING, QUARANTINE, DAMAGED
	Aisle         *string    `json:"aisle,omitempty"`
	Rack          *string    `json:"rack,omitempty"`
	Bin           *string    `json:"bin,omitempty"`
	Description   *string    `json:"description,omitempty"`
	IsDefault     bool       `json:"is_default"`
	IsActive      bool       `json:"is_active"`
	CreatedBy     *string    `json:"created_by,omitempty"`
	UpdatedBy     *string    `json:"updated_by,omitempty"`
	CreatedAt     *time.Time `json:"created_at,omitempty"`
	UpdatedAt     *time.Time `json:"updated_at,omitempty"`
}

// WarehouseLocationUpsertInput is the payload for creating or updating a rack/bin inside a warehouse.
type WarehouseLocationUpsertInput struct {
	LocationID   int64   `json:"location_id"`
	WarehouseID  int64   `json:"warehouse_id"`
	LocationCode string  `json:"location_code"`
	LocationName string  `json:"location_name"`
	LocationType string  `json:"location_type"`
	Aisle        *string `json:"aisle,omitempty"`
	Rack         *string `json:"rack,omitempty"`
	Bin          *string `json:"bin,omitempty"`
	Description  *string `json:"description,omitempty"`
	IsDefault    bool    `json:"is_default"`
	IsActive     bool    `json:"is_active"`
}
