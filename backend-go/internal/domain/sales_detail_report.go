package domain

// SalesDetailGridFilter filters the Excel-style 14-column Store Sales Detail Grid Report.
type SalesDetailGridFilter struct {
	StartDate      string
	EndDate        string
	KodePameran    string
	KodeSuplier    string
	KodeEvent      string
	PaymentMethod  string
	Query          string
	IncludeReturns bool
}

// SalesDetailGridRow represents 1 row of the 14-column "LAPORAN PENJUALAN TOKO" grid.
type SalesDetailGridRow struct {
	RowType          string  `json:"row_type"` // SALE | RETURN
	NomorTransaksi   string  `json:"nomor_transaksi"`
	Tanggal          string  `json:"tanggal"`     // YYYY-MM-DD
	TanggalID        string  `json:"tanggal_id"`  // DD/MM/YYYY
	KodeEvent        string  `json:"kode_event"`  // Event display (nama_event / kode_event)
	EventCodeRaw     string  `json:"event_code_raw,omitempty"`
	NamaSales        string  `json:"nama_sales"`
	KategoriCustomer string  `json:"kategori_customer"` // Pegawai | Institusi | Member | Umum
	NamaCustomer     string  `json:"nama_customer"`
	KodeBarang       string  `json:"kode_barang"`
	NamaBarang       string  `json:"nama_barang"`
	Qty              float64 `json:"qty"`
	Harga            float64 `json:"harga"`
	DiskonPersen     float64 `json:"diskon_persen"`
	Total            float64 `json:"total"`
	KodeSuplier      string  `json:"kode_suplier,omitempty"`
	NamaSuplier      string  `json:"nama_suplier"`
	PaymentType      string  `json:"payment_type"`
	KodePameran      string  `json:"kode_pameran,omitempty"`
	Seq              int     `json:"seq"`
}

type SalesDetailGridSummary struct {
	TotalRows      int     `json:"total_rows"`
	SaleRowCount   int     `json:"sale_row_count"`
	ReturnRowCount int     `json:"return_row_count"`
	SaleTxCount    int     `json:"sale_tx_count"`
	TotalSaleQty   float64 `json:"total_sale_qty"`
	TotalReturnQty float64 `json:"total_return_qty"`
	TotalGross     float64 `json:"total_gross"`
	TotalDiscount  float64 `json:"total_discount"`
	TotalNet       float64 `json:"total_net"`
}

type SalesDetailGridResult struct {
	StartDate string                 `json:"start_date"`
	EndDate   string                 `json:"end_date"`
	Summary   SalesDetailGridSummary `json:"summary"`
	Items     []SalesDetailGridRow   `json:"items"`
}
