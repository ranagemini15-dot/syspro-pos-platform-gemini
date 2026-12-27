# SYSPRO ERP — Read-Only CRM Integration API Contract (`/api/integration/v1`)

Dokumen ini merupakan kontrak resmi endpoint **Read-Only Integration API** pada backend Go SYSPRO Web ERP (`api/syspro-backend`) untuk menyuplai data komersial, operasional, piutang, dan agregasi harian ke `CRMChatEngineBroadcast`.

---

## 1. Autentikasi, Multi-Tenant & Batasan Produksi

- **Base Path:** `/api/integration/v1`
- **Metode HTTP:** **100% Read-Only (`GET`)**
- **Autentikasi Wajib:**
  - Header: `X-ERP-Integration-Key: <CRM_INTEGRATION_API_KEY>`
  - Divalidasi menggunakan constant-time comparison (`crypto/subtle`). Jika tidak cocok/kosong, server mengembalikan `401 Unauthorized`.
- **Multi-Tenant Header / Query:**
  - Sertakan salah satu: header `X-Tenant-Code` (atau `X-Company-Code`) atau query `?tenant_code=` / `?db_code=` sesuai gateway multi-tenant SYSPRO.
- **Pagination:** `page` (default `1`) dan `limit` (default `100`, maksimum `500`).
- **Incremental Sync:** `updated_since` (ISO-8601 / RFC3339, contoh `2026-12-01T00:00:00Z`).
- **Query Timeout:** Maksimum `15 detik` per request.

---

## 2. Daftar Endpoint & Contoh Payload

### 2.1 `GET /api/integration/v1/health`
Mengecek status server, koneksi database tenant, versi integrasi, dan timestamp server.

```json
{
  "success": true,
  "status": "UP",
  "database": "sygma_exa",
  "tenant_code": "SEG",
  "integration_version": "v1",
  "server_time": "2026-12-19T08:30:00Z"
}
```

---

### 2.2 `GET /api/integration/v1/partners`
**Query Params:** `?updated_since=&page=1&limit=100`

```json
{
  "success": true,
  "data": [
    {
      "partner_id": 1024,
      "partner_code": "CUST-0012",
      "name": "Yayasan Pembina Masjid Salman ITB",
      "phone": "022-2501234",
      "mobile_phone": "081234567890",
      "email": "pengadaan@salmanitb.com",
      "customer_group": "Institusi / Yayasan",
      "city": "Bandung",
      "region": "Jawa Barat",
      "sales_person_code": "SLS-04",
      "sales_person_name": "Deden Ramdani",
      "credit_limit": 250000000,
      "term_of_payment_days": 30,
      "is_active": true,
      "updated_at": "2026-12-18T10:15:00Z"
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

---

### 2.3 `GET /api/integration/v1/products`
**Query Params:** `?updated_since=&page=1&limit=100`

```json
{
  "success": true,
  "data": [
    {
      "product_id": 5501,
      "product_code": "PT91400006963",
      "name": "Al Quran Al Hifz A5",
      "description": "Cover Laminasi Doff + Spot UV",
      "category": "Al Quran",
      "brand_group": "Sygma",
      "uom": "Eksemplar",
      "qty_available": 1240,
      "min_stock": 200,
      "base_price": 85000,
      "is_active": true,
      "warehouses": [
        {
          "site_code": "00000",
          "site_name": "Exa",
          "warehouse_code": "WH-FG",
          "warehouse_name": "Gudang Barang Jadi",
          "qty_on_hand": 1300,
          "qty_allocated": 60,
          "qty_booked": 0,
          "qty_available": 1240
        }
      ],
      "pricelists": [
        {
          "pricelist_code": "PL-REG-2026",
          "pricelist_name": "Pricelist Reguler 2026",
          "payment_type": "Tempo 30 Hari",
          "min_qty": 100,
          "price": 76500,
          "discount_pct": 10,
          "start_date": "2026-01-01",
          "end_date": "2026-12-31",
          "is_active": true
        }
      ],
      "updated_at": "2026-12-18T09:00:00Z"
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

---

### 2.4 `GET /api/integration/v1/sales-orders`
**Query Params:** `?updated_since=&from_date=YYYY-MM-DD&to_date=YYYY-MM-DD&page=1&limit=100`

```json
{
  "success": true,
  "data": [
    {
      "so_number": "SO261200045",
      "so_date": "2026-12-18",
      "partner_id": 1024,
      "partner_code": "CUST-0012",
      "sales_person_code": "SLS-04",
      "status": "I",
      "subtotal": 76500000,
      "discount_total": 0,
      "grand_total": 84915000,
      "items": [
        {
          "product_code": "PT91400006963",
          "product_name": "Al Quran Al Hifz A5",
          "qty_ordered": 1000,
          "qty_shipped": 500,
          "unit_price": 76500,
          "line_total": 76500000
        }
      ],
      "updated_at": "2026-12-18T14:22:00Z"
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

---

### 2.5 `GET /api/integration/v1/shipments`
**Query Params:** `?updated_since=&from_date=&to_date=&status=delayed|partial|shipped|delivered|pending&page=1&limit=100`

```json
{
  "success": true,
  "data": [
    {
      "shipment_number": "SJ261200088",
      "so_number": "SO261200045",
      "partner_id": 1024,
      "partner_code": "CUST-0012",
      "sales_person_code": "SLS-04",
      "scheduled_date": "2026-12-15",
      "shipped_date": "2026-12-17",
      "delivery_status": "partial",
      "delay_days": 2,
      "warehouse_code": "WH-FG",
      "items": [
        {
          "product_code": "PT91400006963",
          "qty_ordered": 1000,
          "qty_shipped": 500,
          "qty_remaining": 500
        }
      ],
      "updated_at": "2026-12-17T16:10:00Z"
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

---

### 2.6 `GET /api/integration/v1/ar-invoices` & `GET /api/integration/v1/ar-aging`
**Query Params:** `?as_of_date=YYYY-MM-DD&page=1&limit=100`

Bucket aging:
- `current`: `days_overdue <= 0`
- `days_1_30`: `1 <= days_overdue <= 30`
- `days_31_60`: `31 <= days_overdue <= 60`
- `days_61_90`: `61 <= days_overdue <= 90`
- `days_over_90`: `days_overdue > 90`

Contoh `/ar-invoices`:
```json
{
  "success": true,
  "as_of_date": "2026-12-19",
  "data": [
    {
      "invoice_number": "AR261100120",
      "so_number": "SO261100031",
      "partner_id": 1024,
      "partner_code": "CUST-0012",
      "invoice_date": "2026-11-01",
      "due_date": "2026-12-01",
      "invoice_amount": 50000000,
      "paid_amount": 20000000,
      "outstanding_amount": 30000000,
      "days_overdue": 18,
      "aging_bucket": "days_1_30",
      "status": "O"
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

Contoh `/ar-aging`:
```json
{
  "success": true,
  "as_of_date": "2026-12-19",
  "data": [
    {
      "partner_id": 1024,
      "partner_code": "CUST-0012",
      "partner_name": "Yayasan Pembina Masjid Salman ITB",
      "sales_person_code": "SLS-04",
      "current": 25000000,
      "days_1_30": 30000000,
      "days_31_60": 0,
      "days_61_90": 0,
      "days_over_90": 0,
      "total_outstanding": 55000000
    }
  ],
  "pagination": { "page": 1, "limit": 100, "total": 1, "total_pages": 1 }
}
```

---

### 2.7 `GET /api/integration/v1/analytics/daily-snapshot`
**Query Params:** `?date=YYYY-MM-DD&window_days=30`

```json
{
  "success": true,
  "data": {
    "date": "2026-12-19",
    "window_days": 30,
    "sales_summary": {
      "today_revenue": 15000000,
      "today_order_count": 4,
      "window_avg_daily_revenue": 10000000,
      "window_total_revenue": 300000000,
      "top_sales_persons": [
        {
          "sales_person_code": "SLS-04",
          "sales_person_name": "Deden Ramdani",
          "order_count": 12,
          "total_revenue": 180000000
        }
      ],
      "group_trends": [
        {
          "customer_group": "Retail",
          "city": "Bandung",
          "order_count": 10,
          "total_revenue": 120000000
        }
      ]
    },
    "shipment_alerts": [
      {
        "shipment_number": "SJ261200088",
        "so_number": "SO261200045",
        "partner_code": "CUST-0012",
        "partner_name": "Yayasan Pembina Masjid Salman ITB",
        "sales_person_code": "SLS-04",
        "delivery_status": "delayed",
        "delay_days": 4,
        "scheduled_date": "2026-12-15"
      }
    ],
    "stock_health": {
      "low_or_out_of_stock": [
        {
          "product_code": "PT91400006963",
          "product_name": "Al Quran Al Hifz A5",
          "status": "out_of_stock",
          "qty_available": 0,
          "min_stock": 200,
          "sold_window_qty": 500,
          "base_price": 85000
        }
      ],
      "slow_or_dead_stock": []
    },
    "ar_aging_summary": {
      "totals": {
        "current": 50000000,
        "days_1_30": 20000000,
        "days_31_60": 10000000,
        "days_61_90": 5000000,
        "days_over_90": 2000000,
        "total_outstanding": 87000000
      },
      "high_risk_partners": [
        {
          "partner_id": 1088,
          "partner_code": "CUST-0088",
          "partner_name": "CV Berkah",
          "sales_person_code": "SLS-02",
          "current": 0,
          "days_1_30": 0,
          "days_31_60": 0,
          "days_61_90": 5000000,
          "days_over_90": 2000000,
          "total_outstanding": 7000000
        }
      ],
      "due_in_3_days": [
        {
          "invoice_number": "AR261200019",
          "partner_code": "CUST-0012",
          "partner_name": "Yayasan Pembina Masjid Salman ITB",
          "sales_person_code": "SLS-04",
          "due_date": "2026-12-21",
          "outstanding_amount": 12500000
        }
      ]
    },
    "customer_reorder_signals": [
      {
        "partner_id": 1024,
        "partner_code": "CUST-0012",
        "partner_name": "Yayasan Pembina Masjid Salman ITB",
        "sales_person_code": "SLS-04",
        "last_so_date": "2026-11-25",
        "avg_reorder_days": 14.5,
        "days_since_last_order": 24,
        "total_revenue_90d": 45000000
      }
    ],
    "generated_at": "2026-12-19T08:30:00Z"
  }
}
```
