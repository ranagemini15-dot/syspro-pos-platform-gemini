# Rancangan Fitur Support & Eskalasi WhatsApp Kontekstual — SYSPro POS

**Aplikasi:** SYSPro Point of Sales  
**Topik:** Komunikasi Cepat User ↔ Supervisor Outlet & Helpdesk IT via WhatsApp  
**Pendekatan:** Ringan (*Lightweight*), *Click-to-Chat* Ber-Template Kontekstual (Tanpa *Live Chat* Internal)

---

## 1. Latar Belakang & Prinsip Desain

Dalam operasional toko ritel dan booth pameran, kendala seperti perangkat terblokir (`403 DEVICE_NOT_REGISTERED`), bentrok sesi kasir (`409 CASHIER_ALREADY_ONLINE`), gangguan *Local Print Bridge*, atau kendala *Payment Gateway* membutuhkan respons cepat. Tanpa bantuan aplikasi, kasir umumnya hanya mengirim foto layar buram ke WhatsApp tanpa informasi cabang, terminal, atau kode error.

**Prinsip Utama (Anti *Over-Engineering*):**
1. **Tanpa *Live Chat* Internal:** Tidak membangun ruang obrolan sendiri di dalam database POS agar sistem tetap ringan dan tim Supervisor/IT cukup merespons dari WhatsApp HP mereka sehari-hari.
2. **Konteks Otomatis (*Zero Friction*):** Saat tombol WhatsApp diklik, pesan langsung terisi otomatis dengan identitas perangkat, outlet, kasir, versi aplikasi, dan kode error terakhir.
3. **Konfigurasi Dinamis dari Backoffice:** Nomor WhatsApp tujuan tidak di-*hardcode* di kode program, melainkan dikelola dari menu **Komunikasi** (`/backoffice/settings/communication`) dan/atau profil **Outlet**.

---

## 2. Dua Jalur Tujuan Eskalasi

| Jalur Tujuan | Target Penerima | Sumber Nomor WA | Kasus Penggunaan Utama |
| :--- | :--- | :--- | :--- |
| **1. Hubungi Supervisor Outlet** | Kepala Toko / Supervisor / PIC Event | Nomor WA PIC pada data Outlet (`t_org_outlet`) atau fallback Pengaturan Komunikasi | Permintaan **Kode Aktivasi 6-Karakter**, *Takeover* sesi kasir (`409`), konfirmasi *Void*/diskon, kendala operasional shift/laci. |
| **2. Hubungi Helpdesk IT** | Tim IT Support / Developer | Nomor WA Helpdesk global pada `/backoffice/settings/communication` (`t_app_config`) | *Print Bridge* offline, error jaringan/server, kendala *Payment Gateway* / webhook, bug tampilan, atau masalah *hardware*. |

---

## 3. Titik Penempatan di UI (*Entry Points*)

Agar mudah dijangkau tepat saat dibutuhkan tanpa memenuhi layar kasir:

1. **Halaman Pusat Bantuan (`/help` & `/help/:slug`):** Tombol kartu **"Butuh Bantuan Langsung?"** di bagian bawah halaman / panel *Troubleshooting* dengan pilihan **Chat Supervisor** dan **Chat Helpdesk IT**.
2. **Modal Error Kritis (Kontekstual):**
   * **Modal Merah `403 DEVICE_NOT_REGISTERED`:** Tombol *"Minta Kode Aktivasi ke Supervisor via WA"* (langsung mengirim `device_id` dan `computer_name`).
   * **Modal Oranye `409 CASHIER_ALREADY_ONLINE`:** Tombol *"Hubungi Supervisor untuk Takeover / Force Logout"*.
3. **Dropdown Profil User (Header POS & Backoffice):** Satu menu ringkas **"Hubungi Support (WhatsApp)"** di dalam *dropdown* profil user.

---

## 4. Format Template Pesan Otomatis

Aplikasi membentuk tautan `https://wa.me/<NOMOR_WA_62>?text=<ENCODED_MESSAGE>` dengan format terstruktur sehingga atasan/IT bisa langsung bertindak dalam sekali baca:

### Contoh A — Kendala Umum / Bantuan dari `/help` atau Header
```text
Halo Tim Support SYSPro POS, saya butuh bantuan operasional:

• Pengguna : endah (Kasir)
• Outlet   : PMR-007 — SYAAMIL STORE PUSAT
• Terminal : POS-WEB-01 (PC-KASIR-01)
• Halaman  : /pos
• Versi App: v2.9.0
• Waktu    : 06/12/2026 16:40 WIB

Kendala yang dialami:
[Tuliskan kendala singkat di sini...]
```

### Contoh B — Permintaan Aktivasi Perangkat (`403 DEVICE_NOT_REGISTERED`)
```text
Halo Supervisor, mohon bantuannya untuk aktivasi perangkat kasir baru:

• Pengguna  : endah (Kasir)
• Komputer  : DESKTOP-BOOTH-02
• Device ID : dev-46f224b3-9e17-4985
• Error     : 403 DEVICE_NOT_REGISTERED
• Versi App : v2.9.0

Mohon dikirimkan Kode Aktivasi 6-Karakter (berlaku 15 menit) dari Backoffice. Terima kasih.
```

---

## 5. Pengaturan Nomor Tujuan di Backoffice

Memanfaatkan modul yang sudah tersedia di **Pengaturan → Komunikasi (`/backoffice/settings/communication`)**:

* **Kunci Konfigurasi (`public.t_app_config`):**
  * `support.whatsapp_helpdesk_number` — Nomor WA Helpdesk IT (format internasional tanpa `+`, mis. `6281234567890`).
  * `support.whatsapp_supervisor_default` — Nomor WA Supervisor cadangan apabila outlet belum memiliki nomor PIC khusus.
  * `support.whatsapp_enabled` — Saklar aktif/nonaktif tombol bantuan WhatsApp (`true` / `false`).
* **Opsional per Outlet (`public.t_org_outlet`):**
  * Menggunakan kolom nomor telepon/WA PIC outlet (jika tersedia) agar eskalasi **Hubungi Supervisor** otomatis mengarah ke Kepala Toko cabang terkait.

---

## 6. Aturan Keamanan Komunikasi (SOP Wajib)

1. **Dilarang Mengirim PIN 6-Digit Supervisor via WhatsApp:** Supervisor tidak boleh mengetikkan PIN 6-digit pribadinya di chat WhatsApp. Untuk aktivasi jarak jauh, wajib gunakan **Kode Aktivasi 6-Karakter sekali pakai** (berlaku 15 menit). Untuk memutus sesi kasir jarak jauh, gunakan tombol **Force Logout** di Backoffice.
2. **Normalisasi Nomor Otomatis:** Sistem otomatis mengubah awalan `08...` menjadi `628...` dan menghapus spasi/tanda hubung agar tautan `wa.me` selalu valid di HP maupun WhatsApp Web.
3. **Tanpa Data Sensitif di Pesan:** Pesan otomatis tidak pernah menyertakan *access token*, *password*, PIN, maupun data kartu pelanggan.

---

## 7. Peta Implementasi Singkat

| Tahap | Cakupan Perubahan | Estimasi |
| :--- | :--- | :--- |
| **1. Konfigurasi Backoffice** | Tambah input nomor WA Helpdesk & Supervisor Default di `CommunicationSettingsPanel.tsx` + expose endpoint baca publik ringan (`/api/v1/public/support-contacts`). | Ringan |
| **2. Utility Builder WA** | Buat helper `web-pos/src/lib/whatsappSupport.ts` untuk merakit URL `wa.me` + *auto-context* (user, outlet, terminal, versi, kode error). | Ringan |
| **3. Integrasi UI** | Pasang tombol ringkas di `HelpCenterPage.tsx`, `DeviceEnrollmentModal.tsx`, modal konflik `LoginPage.tsx`, dan dropdown profil user. | Ringan |