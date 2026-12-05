# Arsitektur Kalender Event SPV Acara, Landing Page Wisata Qur'an, CMS, Kalender Promosi & Reservasi VIP

Dokumen ini mengompilasi secara lengkap arsitektur teknis, skema database (`000043`–`000046`), kontrak REST API, aturan bisnis, peta modul kode (*Backend Go* & *Frontend Web POS*), serta panduan operasional untuk ekosistem **Kalender Event & Promosi Terpadu** serta **Portal Publik Wisata Qur'an** pada platform **SYSPro Point of Sales**.

---

## 1. Ringkasan Eksekutif & Arsitektur Single Source of Truth

Seluruh jadwal **Wisata Qur'an**, **Kunjungan**, **Bazaar / Pameran**, maupun **Reservasi VIP** menggunakan **`public.t_event`** sebagai **Single Source of Truth (SSOT)** yang terisolasi per `tenant_id` (`Tenant → Entity → Branch → Outlet/Pameran`).

```mermaid
flowchart LR
    LP["Landing Page Publik (/wisata-quran)"] -->|"Reguler (Hari & Sesi) / VIP (Custom Jam)"| TE["public.t_event (PENDING_CONFIRMATION, is_active=false)"]
    TE -->|"Antrean PIC & SPV Event (/backoffice/event-calendar)"| SPV["Keputusan SPV Acara / Event"]
    SPV -->|"APPROVE (Atomik)"| LOCK["t_event APPROVED & is_active=true (Slot/Jam Terkunci)"]
    LOCK --> WA["Notifikasi WhatsApp (Gateway / wa.me)"]
    LOCK --> POS["Master Event & Quick Bar POS Kasir"]
    LOCK --> PIC["Laporan Komisi PIC (t_sales)"]
    PROMO["Master Promosi (t_promotion: BOGO/Diskon/Voucher)"] -->|"is_public_published=true & non-karyawan"| LP
    PROMO -->|"Layer Kalender Promosi"| SPV
    CMS["CMS Konten LP (t_lp_cms_config)"] --> LP
```

### Prinsip Utama Desain
1. **Integrasi Penuh ke `public.t_event`:** Reservasi publik langsung masuk ke `public.t_event` dengan status `PENDING_CONFIRMATION` (`is_active = FALSE`) agar tidak mencemari POS aktif sebelum divalidasi. Begitu SPV menyetujui (`APPROVE`), baris yang **sama** aktif (`is_active = TRUE`), mengunci jadwal secara atomik di PostgreSQL, mengirim pesan WhatsApp, dan otomatis muncul di *Master Event* & Quick Bar POS Kasir saat hari-H.
2. **Keamanan Promo Publik (Zero Internal Leakage):** Promo yang ditampilkan ke LP Publik berasal langsung dari `public.t_promotion` (mendukung **BOGO**, **Diskon %**, **Potongan Nominal**, **Cashback**, & **Kode Voucher**), bersifat **opt-in** (`is_public_published = TRUE`), dan secara ketat memblokir promo karyawan (`is_employee_only = TRUE` / `customer_group = 'employee'`).
3. **100% Dinamis Tanpa Ubah Kode:** Hari operasional mingguan, jumlah & jam sesi (termasuk sesi malam), *blackout dates*, paket Reguler vs VIP (termasuk status `TERSEDIA`/`HABIS`), hingga seluruh konten visual Landing Page (Hero, Banner, *Itinerary*, Galeri, Testimoni, FAQ) dikelola penuh dari Backoffice.

---

## 2. Evolusi Skema Database (Migrasi Aditif & Simetris `000043`–`000046`)

Seluruh perubahan skema dijalankan dalam blok transaksi `BEGIN; ... COMMIT;` dengan pasangan file `.up.sql` & `.down.sql` di `backend-go/internal/database/migrations/`:

| Migrasi | Fokus Utama | Perubahan Tabel & Indeks Kunci |
| :--- | :--- | :--- |
| **`000043`** | Pondasi Kalender Event & Role SPV Acara | • Perluasan `public.t_event` (`booking_code`, `event_category`, `slot_code`, `location_name`, `visitor_*`, `approval_status`, `is_public_published`, `source_channel`, `approved_by/at`, `wa_notified_at/status`).<br>• Indeks unik parsial pengunci slot `uq_t_event_locked_slot`.<br>• Tabel baru `public.t_event_slot_template` (template sesi Wisata Qur'an per `tenant_id`).<br>• Seed role **`SPV Acara / Event`** & menu **`frmEventCalendar`** (`/backoffice/event-calendar`) di bawah grup `Promosi & Event` (`parent_id = 35`). |
| **`000044`** | Modal Reservasi `wisataquran.id` & Master Paket | • Perluasan `public.t_event`: `visitor_origin_city`, `vehicle_type`, `vehicle_count`, `package_code`, `package_name`, `package_price_per_pax`, `estimated_package_total`, `referral_sources (JSONB)`, `data_confirmed`.<br>• Tambah `min_participants (DEFAULT 30)` pada `public.t_event_slot_template`.<br>• Tabel baru `public.t_event_package` + seed 5 paket Syaamil (`PKT-100K`, `PKT-75K`, `PKT-50K`, `PKT-25K` [`is_available = FALSE` / HABIS], `TANPA-PAKET`). |
| **`000045`** | Promo Publik, Kalender Promosi, Reschedule, Blackout & CMS LP | • Perluasan `public.t_promotion`: `is_public_published`, `public_badge`, `public_summary`, `public_banner_url`, `public_cta_label` + indeks `idx_t_promotion_public_active`.<br>• Perluasan `public.t_event`: `reschedule_count`, `rescheduled_from_date/slot`, `reschedule_reason`, `reschedule_requested_date/slot/at`, `reschedule_request_status`, `checked_in_at/by`.<br>• Tabel baru `public.t_event_blackout_date` (tutup seharian penuh atau per sesi) + indeks unik `uq_t_event_blackout_active`.<br>• Tabel baru `public.t_lp_cms_config` (CMS LP terisolasi per `tenant_id` + `slug`) beserta seed default siap pakai. |
| **`000046`** | Hari Operasional Dinamis, Sesi Malam & Reservasi VIP | • Perluasan `public.t_lp_cms_config`: `operational_days (JSONB, default ["WED","THU"])`, `allow_vip_booking`, `vip_allowed_days`, `vip_min_participants (10)`, `vip_max_participants (150)`, `vip_earliest_time (08:00)`, `vip_latest_time (21:00)`, `vip_description`.<br>• Perluasan `public.t_event_slot_template`: `active_days (JSONB)` & `slot_type` (`REGULAR`/`NIGHT`). Penyesuaian default operasional aktual: `SESI_1` (`09:00–11:30`), `SESI_2` (`13:00–15:30`), `SESI_3` (nonaktif opsional).<br>• Perluasan `public.t_event_package`: `package_tier` (`REGULAR`/`VIP`/`ALL`) + seed paket VIP (`VIP-250K`, `VIP-175K`, `VIP-CUSTOM`).<br>• Perluasan `public.t_event`: `booking_tier` (`REGULAR`/`VIP`) & pembaruan indeks `uq_t_event_locked_slot` (mengecualikan `VIP_CUSTOM` agar pengecekan VIP berbasis overlap jam). |

---

## 3. Kontrak Endpoint REST API

### A. Endpoint Publik (Tanpa Login — Landing Page `/wisata-quran`)

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/public/wisata-quran/cms` | Mengambil konfigurasi CMS LP (`hero`, `stats`, `itinerary`, `gallery`, `testimonials`, `faqs`, `location`, `operational_days`, aturan VIP & reschedule). Mendukung query `?tenant_id=&slug=wisata-quran`. |
| `GET` | `/api/v1/public/wisata-quran/promotions` | Mengambil daftar promo aktif/upcoming dari `t_promotion` yang **opt-in publik & non-karyawan** (BOGO, Diskon %, Potongan Rp, Cashback, Voucher). |
| `GET` | `/api/v1/public/wisata-quran/calendar` | Kalender bulanan (`?month=YYYY-MM&tenant_id=`) berisi `operational_days`, `allow_vip_booking`, `slots`, `packages`, `promotions`, `next_available_date`, dan status per hari (`AVAILABLE`, `PENDING_CONFIRMATION`, `LOCKED`, `BLACKOUT`, `is_operational_day`, `allow_vip_day`, `booked_buses`, `promo_badges`). |
| `POST` | `/api/v1/public/wisata-quran/bookings` | Mengirim reservasi **Reguler** (`booking_tier: "REGULAR"`) atau **VIP** (`booking_tier: "VIP"` + `custom_start_time` & `custom_end_time`). Validasi kuota, hari operasional, blackout, tier paket, ketersediaan paket (`HABIS`), & bentrok jadwal. |
| `GET` | `/api/v1/public/wisata-quran/bookings/:code` | Cek status konfirmasi mandiri berdasarkan Kode Booking (`WQ-...` / `WQ-VIP-...`), termasuk status pengajuan *reschedule*. |
| `POST` | `/api/v1/public/wisata-quran/bookings/:code/reschedule-request` | Pengajuan *reschedule* mandiri oleh pengunjung (wajib verifikasi `phone_last4` 4 digit terakhir nomor WA + batas `H-N` hari). |

### B. Endpoint Backoffice (JWT `RequireBackofficeAccess`)

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/v1/backoffice/event-calendar` | List event kalender (filter bulan, kategori, status, PIC) & buat/ubah event manual (Wisata Qur'an, Kunjungan, Bazaar, Lainnya). |
| `POST` | `/api/v1/backoffice/event-calendar/:id/decision` | Keputusan PIC/SPV (`APPROVE`, `REJECT`, `CANCEL`, `ASSIGN_PIC`) dengan penguncian slot/jam atomik & pengiriman WhatsApp otomatis/manual (`wa.me`). |
| `POST` | `/api/v1/backoffice/event-calendar/:id/reschedule` | *Reschedule* atomik oleh SPV (lepas kunci lama → cek blackout & konflik → kunci jadwal baru + catat riwayat + siapkan WA jadwal baru). |
| `POST` | `/api/v1/backoffice/event-calendar/:id/check-in` | Menandai rombongan telah hadir (*Checked-In*) di lokasi beserta timestamp & nama petugas. |
| `POST` | `/api/v1/backoffice/event-calendar/:id/reminder-wa` | Membuat pesan & link WhatsApp **Pengingat H-1** lengkap dengan alamat galeri & tautan Google Maps dari CMS. |
| `GET` / `POST` | `/api/v1/backoffice/event-calendar/slots` | CRUD template sesi (jam mulai/selesai, min/maks peserta, `slot_type` Reguler/Malam, `active_days` khusus sesi, toggle aktif/nonaktif). |
| `GET` / `POST` | `/api/v1/backoffice/event-calendar/packages` | CRUD paket mushaf (`package_tier`: `REGULAR` / `VIP` / `ALL`, harga/pax, toggle 1-klik `TERSEDIA` ↔ `HABIS`). |
| `GET` / `POST` / `DELETE` | `/api/v1/backoffice/event-calendar/blackouts` (`/:id`) | Kelola tanggal/sesi tutup (*Blackout Dates* untuk libur nasional, maintenance percetakan, atau acara VIP). |
| `GET` | `/api/v1/backoffice/event-calendar/promotions` | Layer **Kalender Promosi** bulanan dari `t_promotion` untuk ditampilkan berdampingan dengan kalender event. |
| `GET` / `POST` | `/api/v1/backoffice/event-calendar/cms` | Baca & simpan seluruh konfigurasi CMS Landing Page + Hari Operasional + Aturan VIP. |
| `POST` | `/api/v1/backoffice/event-calendar/cms/upload-media` | Upload gambar PNG/JPG/WEBP/GIF (maks. 8 MB) ke `./uploads/landing-page/` untuk Hero Banner, Galeri LP, dan Banner Promo. |

---

## 4. Aturan Bisnis & Validasi Kunci

1. **Modal Reservasi Standar `wisataquran.id`:**
   * Kolom wajib: `Nama Lembaga/Komunitas*`, `Email*`, `Jumlah peserta*` (`min–maks` dinamis sesuai sesi/VIP), `Asal daerah*`, `Nama Penanggungjawab*`, `WA Penanggungjawab*`, `Jenis kendaraan*` (preset Bus/Minibus/Minivan/Angkutan Umum), `Jumlah kendaraan*` (`unit`, info kapasitas parkir maks. 3 bus), `Pilih paket` (dengan kalkulator **Estimasi Total** real-time & proteksi paket `HABIS`), `Mengetahui dari?` (multi-select JSONB), serta checkbox konfirmasi wajib `Semua data sudah sesuai`.
2. **Hari Operasional & Sesi Dinamis:**
   * Default awal mengikuti kondisi aktual: **2 hari/pekan (`WED`, `THU`)** dengan **2 sesi (`09:00–11:30` & `13:00–15:30 WIB`)**.
   * Jika SPV menambah hari operasional (mis. menjadi 3 hari `WED, THU, SAT` atau 5 hari `MON–FRI`), atau menambah **Sesi Malam (`NIGHT`)** dengan `active_days` khusus (mis. hanya `SAT`), kalender publik otomatis beradaptasi tanpa restart/deploy.
   * Booking reguler di luar hari operasional langsung ditolak `HTTP 400` dengan arahan untuk menggunakan mode **Reservasi VIP**.
3. **Mode Reservasi VIP (`booking_tier = 'VIP'`):**
   * Pengunjung bebas memilih tanggal di luar hari reguler (selama termasuk `vip_allowed_days` & bukan *blackout date*) serta memilih **jam mulai & jam selesai sendiri** dalam rentang `vip_earliest_time`–`vip_latest_time` (default `08:00–21:00 WIB`, mendukung kunjungan malam).
   * Daftar paket tersaring otomatis hanya menampilkan paket bertier **`VIP`** atau **`ALL`**; validasi backend menolak paket VIP di mode Reguler dan sebaliknya (`HTTP 400`).
   * Validasi bentrok VIP menggunakan **overlap rentang waktu** (`event_start_time < new_end AND event_end_time > new_start`): dua VIP di tanggal sama namun jam berbeda (mis. `10:00–12:00` dan `19:00–21:00`) tetap diizinkan, sedangkan jam yang tumpang tindih ditolak `HTTP 409 EVENT_SLOT_ALREADY_LOCKED`.
   * Kode booking otomatis berawalan **`WQ-VIP-...`**, tampil dengan badge **`⭐ VIP`** di Kalender Backoffice, Antrean SPV, serta pesan WhatsApp.
4. **Reschedule, Blackout & Utilitas Pengunjung:**
   * **Blackout Dates:** Menutup 1 hari penuh atau 1 sesi tertentu; booking pada tanggal/sesi blackout ditolak `HTTP 409 EVENT_DATE_BLACKOUT`.
   * **Reschedule Mandiri:** Verifikasi Kode Booking + **4 digit terakhir WA** + batas `H-N` sebelum tanggal kunjungan → masuk ke SPV dengan status `REQUESTED` dan dapat diproses 1 klik di `EventRescheduleModal`.
   * **Google Calendar (`.ics`):** Pengunjung dapat mengunduh file `.ics` jadwal kunjungan langsung dari resi booking maupun hasil cek status.

---

## 5. Peta Struktur Kode Modular

### Backend Go (`backend-go/`)
* **Domain:**
  * `internal/domain/event_calendar.go` — DTO kalender event, slot dinamis (`active_days`, `slot_type`), paket (`package_tier`), reservasi reguler/VIP (`booking_tier`, `custom_start/end_time`), dan hasil keputusan WA.
  * `internal/domain/lp_cms.go` — DTO CMS LP (`LPCMSConfig`, `operational_days`, aturan VIP), `PublicPromoHighlight`, `PromoCalendarItem`, `EventBlackoutDate`, serta input *reschedule* SPV & publik.
  * `internal/domain/backoffice.go` — penambahan field publikasi LP pada `PromotionProgramRow` & `PromotionProgramUpsertInput`.
* **Repository (`internal/repository/postgres/`):**
  * `event_calendar_repo.go` — kalender publik dinamis, submit booking Reguler & VIP, status booking, daftar kalender backoffice, keputusan approval SPV, & notifikasi WhatsApp (dengan format Rupiah `formatRupiahInt`).
  * `event_package_repo.go` — CRUD master paket Wisata Qur'an & `package_tier` (`REGULAR`/`VIP`/`ALL`).
  * `lp_cms_repo.go` — CRUD konfigurasi CMS LP, query promo publik opt-in non-karyawan (`ListPublicPromotions`), & query layer kalender promosi (`ListPromoCalendarItems`).
  * `event_reschedule_blackout_repo.go` — CRUD *Blackout Dates*, *Reschedule* atomik SPV, pengajuan *Reschedule* mandiri publik, Check-In kehadiran, & WA Pengingat H-1.
  * `promo_program_repo.go` — persistensi kolom publikasi LP pada `public.t_promotion`.
* **Handler & Routing (`internal/handler/`):**
  * `event_calendar_handler.go` — handler kalender event, approval, slot, & paket.
  * `lp_cms_handler.go` — handler CMS publik & backoffice, upload media (`/uploads/landing-page/`), promo publik/kalender, blackout, reschedule, check-in, & WA reminder.
  * `response.go` & `router.go` — mapping `ShiftCloseGuardError` → `HTTP 409` & pendaftaran seluruh rute publik + backoffice.

### Frontend Web POS (`web-pos/src/`)
* **API Client & Routing:**
  * `lib/backoffice/eventCalendarApi.ts` & `lib/backoffice/promoEventApi.ts` (di-*re-export* melalui `lib/backofficeApi.ts`).
  * `App.tsx` (`/wisata-quran` publik & `/backoffice/event-calendar` backoffice) dan `lib/menuRegistry.ts` (`frmEventCalendar`).
* **Halaman & Komponen Publik:**
  * `pages/WisataQuranLandingPage.tsx` — Landing Page publik 100% dinamis dari CMS + Floating WA CS.
  * `components/events/PublicWisataQuranCalendar.tsx` — kalender publik interaktif dengan hari operasional dinamis, status `BLACKOUT`, penanda promo, beban parkir bus, *quick jump* slot terdekat, & tombol **Reservasi VIP**.
  * `components/events/WisataQuranReservationModal.tsx` — modal reservasi modern (Reguler & VIP dengan Custom Time Picker, preset jam siang/malam, filter tier paket, & kalkulator estimasi total).
  * `components/events/PublicWisataQuranSections.tsx` — seksi *Showcase Promo BOGO/Diskon*, *Showcase Paket Reguler & VIP*, *Itinerary*, *Galeri & Testimoni*, *FAQ Accordion & Lokasi*, unduh `.ics`, serta form pengajuan *Reschedule* mandiri.
* **Halaman & Komponen Backoffice:**
  * `pages/backoffice/EventCalendarPage.tsx` — 4 tab utama:
    1. **Kalender Event & Promosi Terpadu** (dengan *layer toggle* Promo & Blackout + cetak A4 Landscape Kop Surat Organisasi).
    2. **Antrean PIC & Approval SPV** (termasuk badge `⭐ VIP` & notifikasi permintaan *reschedule*).
    3. **Sesi, Paket & Hari Tutup** (Hari Operasional Mingguan, Aturan VIP, Template Sesi Reguler/Malam, Master Paket Reguler/VIP, & Blackout Dates).
    4. **CMS Konten LP** (editor penuh + upload foto + pratinjau langsung).
  * `components/events/EventCalendarGrid.tsx`, `EventBookingApprovalModal.tsx`, `EventRescheduleModal.tsx`, `EventBlackoutsPanel.tsx`, `SchedulePolicyPanel.tsx`, `WisataQuranCMSTab.tsx`.
  * `components/backoffice/promos/PromotionProgramsTab.tsx` — sakelar **"Tampilkan di LP Publik (`/wisata-quran`)"**, badge, ringkasan, CTA, & upload banner pada *Master Promosi*.

---

## 6. Panduan Operasional Cepat & Verifikasi Rilis

### Akses URL
* **Backoffice SPV Acara / Event:** `/backoffice/event-calendar` (grup menu **Promosi & Event → Kalender Event & Wisata Quran**).
* **Landing Page Publik (tanpa login):** `/wisata-quran` (opsional multi-tenant: `/wisata-quran?tenant_id=<id>`).

### Skenario Pengelolaan Harian oleh SPV / Marketing
1. **Menambah Hari Operasional (mis. jadi 3 atau 5 hari/pekan):** Buka Tab **3. Sesi, Paket & Hari Tutup** → klik preset atau hari pada panel *Hari Buka Kunjungan Reguler* → **Simpan Pola Jadwal**.
2. **Mengubah Jam Sesi atau Menambah Sesi Malam:** Di Tab **3**, edit `SESI_1`/`SESI_2` atau tambah kode baru (mis. `SESI_MALAM`), pilih jenis `Sesi Malam`, atur jam (mis. `19:00–21:00`) dan hari khusus jika perlu → **Simpan Template Sesi**.
3. **Menandai Paket HABIS atau Menambah Paket VIP:** Di Tab **3** bagian *Master Paket*, klik badge **`TERSEDIA` / `HABIS`** untuk toggle 1-klik, atau buat paket baru dengan *Tier Paket* = **`Khusus VIP`**.
4. **Menampilkan Promo BOGO / Diskon ke LP Publik:** Buka **Promosi & Event → Master Promosi**, edit/buat program promo, centang **Tampilkan di LP Publik (`/wisata-quran`)**, isi Badge & Banner (opsional), lalu simpan.
5. **Mengubah Konten Hero, Foto, Rundown, Testimoni & FAQ:** Buka Tab **4. CMS Konten LP**, ubah konten / upload foto banner → klik **Simpan & Publikasikan CMS**.

### Urutan Migrasi & Gerbang Verifikasi Wajib
```powershell
# 1. Jalankan migrasi SQL berurutan (idempoten)
go -C backend-go run ./cmd/runsql -file internal/database/migrations/000043_event_calendar_and_wisata_quran.up.sql
go -C backend-go run ./cmd/runsql -file internal/database/migrations/000044_wisata_quran_reservation_fields.up.sql
go -C backend-go run ./cmd/runsql -file internal/database/migrations/000045_lp_cms_promo_calendar_reschedule.up.sql
go -C backend-go run ./cmd/runsql -file internal/database/migrations/000046_dynamic_schedule_and_vip_booking.up.sql

# 2. Verifikasi Backend Go
go -C backend-go vet ./...
go -C backend-go test -count=1 ./...
go -C backend-go build -o bin/api.exe ./cmd/api

# 3. Verifikasi Frontend Web POS
npm --prefix web-pos run build
```

### Rekap Verifikasi E2E (Lulus 100% — 2026-12-05)
* **Migrasi `000043`–`000046`:** Seluruhnya berhasil dieksekusi bersih pada PostgreSQL `localhost:5434/db_syaamil_store_20240307_dev`.
* **Build & Unit Test:** `go vet`, `go test -count=1 ./...`, `go build`, dan `tsc -b && vite build` lulus dengan **0 error**.
* **Uji E2E Live API:** Terverifikasi penuh untuk alur booking reguler & modal `wisataquran.id` (`min/max pax`, guard paket `HABIS`, penyimpanan langsung ke `t_event`), approval SPV + WA + lock `409 EVENT_SLOT_ALREADY_LOCKED`, CMS publik + promo BOGO `t_promotion` di LP & Kalender Promosi Backoffice, guard *Blackout Date* (`409 EVENT_DATE_BLACKOUT`), *reschedule* mandiri (`phone_last4`) & SPV + WA Pengingat H-1 + Check-In, penolakan reguler di luar hari operasional (`Rabu, Kamis`), reservasi **VIP** malam hari di luar hari reguler + paket `VIP-250K` + anti-overlap jam VIP, serta ekspansi dinamis hari operasional & sesi malam.
