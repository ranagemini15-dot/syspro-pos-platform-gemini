package domain

type SupplierSalesReportRow struct {
	KodeSuplier     string  `json:"kode_suplier"`
	NamaSuplier     string  `json:"nama_suplier"`
	KotaSuplier     string  `json:"kota_suplier"`
	TeleponSuplier  string  `json:"telepon_suplier"`
	JumlahFaktur    int     `json:"jumlah_faktur"`
	JumlahSKU       int     `json:"jumlah_sku"`
	TotalQty        float64 `json:"total_qty"`
	OmzetKotor      float64 `json:"omzet_kotor"`
	TotalDiskonItem float64 `json:"total_diskon_item"`
	OmzetBersih     float64 `json:"omzet_bersih"`
	TotalHPP        float64 `json:"total_hpp"`
}

type SupplierSalesDetailRow struct {
	Tanggal       string  `json:"tanggal"`
	KodePenjualan string  `json:"kode_penjualan"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	Qty           float64 `json:"qty"`
	Harga         float64 `json:"harga"`
	DiskonAngka   float64 `json:"diskon_angka"`
	HargaNet      float64 `json:"harga_net"`
	Total         float64 `json:"total"`
	HPP           float64 `json:"hpp"`
}
