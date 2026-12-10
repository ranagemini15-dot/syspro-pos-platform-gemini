package postgres

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	qrcode "github.com/skip2/go-qrcode"

	"syspro-pos/backend/internal/domain"
)

func pdfEscapeWinAnsi(raw string) string {
	replacer := strings.NewReplacer(
		"\u2014", "-",
		"\u2013", "-",
		"\u2022", "-",
		"\u2019", "'",
		"\u2018", "'",
		"\u201c", "\"",
		"\u201d", "\"",
	)
	clean := replacer.Replace(raw)
	var b strings.Builder
	for _, r := range clean {
		if r < 32 || r > 126 {
			if r >= 0xA0 && r <= 0xFF {
				b.WriteByte(byte(r))
			} else {
				b.WriteByte(' ')
			}
			continue
		}
		switch r {
		case '\\', '(', ')':
			b.WriteByte('\\')
			b.WriteRune(r)
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func wrapPDFText(text string, maxChars int) []string {
	t := strings.TrimSpace(text)
	if t == "" {
		return []string{"-"}
	}
	words := strings.Fields(t)
	if len(words) == 0 {
		return []string{"-"}
	}
	lines := make([]string, 0, 3)
	cur := words[0]
	for _, w := range words[1:] {
		if len(cur)+1+len(w) <= maxChars {
			cur += " " + w
		} else {
			lines = append(lines, cur)
			cur = w
		}
	}
	lines = append(lines, cur)
	return lines
}

// GenerateWisataApprovalPDF generates an official A4 PDF approval letter with embedded QR code
// under uploads/wisata/Persetujuan-<bookingCode>.pdf and returns its /uploads/... relative URL.
func (r *BackofficeRepository) GenerateWisataApprovalPDF(
	ctx context.Context,
	ev domain.EventCalendarItem,
	picName string,
	picPhone string,
	statusURL string,
) (string, error) {
	code := strings.ToUpper(strings.TrimSpace(ev.BookingCode))
	if code == "" {
		code = strings.ToUpper(strings.TrimSpace(ev.KodeEvent))
	}
	if code == "" {
		code = fmt.Sprintf("WQ-%d", ev.EventID)
	}
	safeCode := strings.Map(func(r rune) rune {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			return r
		}
		return '-'
	}, code)

	orgTitle := "SYAAMIL QURAN - WISATA QURAN"
	orgSub := "Kawasan Edukasi & Percetakan Al-Quran | Bandung, Jawa Barat"
	var dbTenantName string
	if err := r.pool.QueryRow(ctx, `
SELECT COALESCE(NULLIF(BTRIM(tenant_name), ''), '')
FROM public.t_org_tenant
WHERE COALESCE(tenant_id, 1) = COALESCE($1::bigint, 1)
LIMIT 1
`, ev.TenantID).Scan(&dbTenantName); err == nil && dbTenantName != "" {
		orgTitle = strings.ToUpper(dbTenantName) + " - WISATA QURAN"
	}

	nowWIB := time.Now().In(jakartaLoc())
	issuedAtStr := nowWIB.Format("02 January 2006, 15:04 WIB")

	timeSlot := "All Day"
	if !ev.IsAllDay && ev.EventStartTime != "" && ev.EventEndTime != "" {
		timeSlot = fmt.Sprintf("%s - %s WIB", ev.EventStartTime, ev.EventEndTime)
	}
	if ev.SlotCode != "" {
		timeSlot = fmt.Sprintf("%s (%s)", ev.SlotCode, timeSlot)
	}

	tierLabel := "Kunjungan Reguler"
	if strings.EqualFold(ev.BookingTier, domain.BookingTierVIP) {
		tierLabel = "Reservasi VIP (Jadwal Khusus)"
	}

	pkgLabel := "Tanpa Paket Mushaf"
	if strings.TrimSpace(ev.PackageName) != "" {
		if ev.EstimatedPackageTotal > 0 {
			pkgLabel = fmt.Sprintf("%s (Est. Rp %s)", ev.PackageName, formatRupiahInt(ev.EstimatedPackageTotal))
		} else {
			pkgLabel = ev.PackageName
		}
	}

	picDisplay := strings.TrimSpace(picName)
	if picDisplay == "" {
		picDisplay = "Tim PIC Wisata Quran"
	}
	if strings.TrimSpace(picPhone) != "" {
		picDisplay = fmt.Sprintf("%s (WA: %s)", picDisplay, strings.TrimSpace(picPhone))
	}

	approvedBy := strings.TrimSpace(ev.ApprovedBy)
	if approvedBy == "" {
		approvedBy = "SPV Acara / PIC Wisata Quran"
	}

	statusHeadline := "DISETUJUI & JADWAL KUNJUNGAN TERKUNCI (APPROVED)"
	if ev.ApprovalStatus == domain.EventApprovalWaitingPayment {
		statusHeadline = "JADWAL DISETUJUI - MENUNGGU KONFIRMASI PEMBAYARAN PAKET"
	}

	var s bytes.Buffer
	// Header Banner (A4: 595.28 x 841.89 pt)
	s.WriteString("0.024 0.373 0.275 rg 36 734 523.28 72 re f\n")
	s.WriteString("0.851 0.467 0.024 rg 36 730 523.28 4 re f\n")

	// Header Text (White)
	s.WriteString("BT 1 1 1 rg /F2 15 Tf 52 782 Td (" + pdfEscapeWinAnsi(orgTitle) + ") Tj ET\n")
	s.WriteString("BT 0.85 0.96 0.91 rg /F1 9.5 Tf 52 765 Td (" + pdfEscapeWinAnsi(orgSub) + ") Tj ET\n")
	s.WriteString("BT 1 1 1 rg /F2 10.5 Tf 52 746 Td (SURAT PERSETUJUAN RESERVASI KUNJUNGAN WISATA QURAN) Tj ET\n")

	// Document Meta Line
	s.WriteString("BT 0.12 0.16 0.22 rg /F2 9.5 Tf 40 710 Td (" + pdfEscapeWinAnsi("No. Dokumen: WQ-APR/"+safeCode) + ") Tj ET\n")
	s.WriteString("BT 0.35 0.40 0.46 rg /F1 9 Tf 355 710 Td (" + pdfEscapeWinAnsi("Diterbitkan: "+issuedAtStr) + ") Tj ET\n")

	// Status Pill Box
	s.WriteString("0.925 0.992 0.961 rg 40 676 515.28 24 re f\n")
	s.WriteString("0.063 0.725 0.506 RG 0.8 w 40 676 515.28 24 re S\n")
	s.WriteString("BT 0.024 0.373 0.275 rg /F2 9.5 Tf 52 684 Td (" + pdfEscapeWinAnsi("STATUS: "+statusHeadline) + ") Tj ET\n")

	// Opening Paragraph
	s.WriteString("BT 0.15 0.20 0.26 rg /F1 9.5 Tf 40 656 Td (Assalamu'alaikum Warahmatullahi Wabarakatuh. Pengajuan kunjungan rombongan Anda telah diverifikasi dan disetujui:) Tj ET\n")

	// Detail Table
	rows := [][2]string{
		{"Kode Booking", safeCode + "  (" + tierLabel + ")"},
		{"Nama Lembaga / Instansi", strings.TrimSpace(ev.VisitorOrgName)},
		{"Asal Daerah / Kota", strings.TrimSpace(ev.VisitorOriginCity)},
		{"Penanggung Jawab Tamu", strings.TrimSpace(ev.VisitorContactName) + "  (WA: " + strings.TrimSpace(ev.VisitorPhone) + ")"},
		{"Tanggal Kunjungan", strings.TrimSpace(ev.EventStartDate)},
		{"Sesi & Waktu Kunjungan", timeSlot},
		{"Jumlah Peserta & Kendaraan", fmt.Sprintf("%d Peserta  |  %s (%d unit)", ev.VisitorCount, strings.TrimSpace(ev.VehicleType), ev.VehicleCount)},
		{"Paket Mushaf", pkgLabel},
		{"Lokasi Kunjungan", func() string {
			if strings.TrimSpace(ev.LocationName) != "" {
				return strings.TrimSpace(ev.LocationName)
			}
			return "Kawasan Wisata Quran Syaamil"
		}()},
		{"PIC Pendamping", picDisplay},
		{"Disetujui Oleh", approvedBy},
		{"Catatan SPV / PIC", func() string {
			if strings.TrimSpace(ev.ApprovalNotes) != "" {
				return strings.TrimSpace(ev.ApprovalNotes)
			}
			return "Jadwal telah dikunci. Harap hadir 15 menit sebelum sesi dimulai."
		}()},
	}

	yTop := 642.0
	leftX := 40.0
	col1W := 165.0
	totalW := 515.28

	for idx, row := range rows {
		wrapped := wrapPDFText(row[1], 56)
		if len(wrapped) > 2 {
			wrapped = wrapped[:2]
		}
		rowH := 23.0
		if len(wrapped) > 1 {
			rowH = 33.0
		}
		yBot := yTop - rowH

		if idx%2 == 1 {
			s.WriteString(fmt.Sprintf("0.973 0.980 0.988 rg %.2f %.2f %.2f %.2f re f\n", leftX, yBot, totalW, rowH))
		}
		s.WriteString(fmt.Sprintf("0.82 0.85 0.89 RG 0.5 w %.2f %.2f %.2f %.2f re S\n", leftX, yBot, totalW, rowH))
		s.WriteString(fmt.Sprintf("0.82 0.85 0.89 RG 0.5 w %.2f %.2f m %.2f %.2f l S\n", leftX+col1W, yBot, leftX+col1W, yTop))

		labelY := yTop - 15.0
		s.WriteString(fmt.Sprintf("BT 0.28 0.33 0.41 rg /F2 9 Tf %.2f %.2f Td (%s) Tj ET\n", leftX+10, labelY, pdfEscapeWinAnsi(row[0])))

		for li, line := range wrapped {
			valY := yTop - 15.0 - float64(li)*11.5
			fontTag := "/F1"
			if idx == 0 || idx == 4 || idx == 5 {
				fontTag = "/F2"
			}
			s.WriteString(fmt.Sprintf("BT 0.08 0.11 0.16 rg %s 9 Tf %.2f %.2f Td (%s) Tj ET\n", fontTag, leftX+col1W+10, valY, pdfEscapeWinAnsi(line)))
		}

		yTop = yBot
	}

	// Ketentuan Kunjungan Box
	boxTop := yTop - 14.0
	boxH := 66.0
	boxBot := boxTop - boxH
	s.WriteString(fmt.Sprintf("0.996 0.988 0.941 rg %.2f %.2f %.2f %.2f re f\n", leftX, boxBot, totalW, boxH))
	s.WriteString(fmt.Sprintf("0.961 0.620 0.043 RG 0.6 w %.2f %.2f %.2f %.2f re S\n", leftX, boxBot, totalW, boxH))
	s.WriteString(fmt.Sprintf("BT 0.573 0.251 0.055 rg /F2 9 Tf %.2f %.2f Td (KETENTUAN & PERSIAPAN KUNJUNGAN:) Tj ET\n", leftX+10, boxTop-15))
	s.WriteString(fmt.Sprintf("BT 0.25 0.28 0.33 rg /F1 8.5 Tf %.2f %.2f Td (1. Rombongan dimohon hadir 15 menit sebelum jadwal sesi dimulai untuk registrasi ulang di pos kedatangan.) Tj ET\n", leftX+10, boxTop-29))
	s.WriteString(fmt.Sprintf("BT 0.25 0.28 0.33 rg /F1 8.5 Tf %.2f %.2f Td (2. Tunjukkan dokumen persetujuan PDF ini atau QR Code verifikasi di bawah kepada petugas / PIC lapangan.) Tj ET\n", leftX+10, boxTop-41))
	s.WriteString(fmt.Sprintf("BT 0.25 0.28 0.33 rg /F1 8.5 Tf %.2f %.2f Td (3. Apabila terdapat perubahan jumlah peserta atau jadwal, segera hubungi PIC minimal H-2 sebelum kunjungan.) Tj ET\n", leftX+10, boxTop-53))

	// QR Code Verification + Electronic Approval Footer
	footTop := boxBot - 18.0
	if qr, qErr := qrcode.New(statusURL, qrcode.Medium); qErr == nil {
		bmp := qr.Bitmap()
		n := len(bmp)
		if n > 0 {
			qrSize := 84.0
			cell := qrSize / float64(n)
			qrX := leftX + 4.0
			qrYTop := footTop
			s.WriteString("0.06 0.09 0.14 rg\n")
			for rIdx := 0; rIdx < n; rIdx++ {
				for cIdx := 0; cIdx < len(bmp[rIdx]); cIdx++ {
					if bmp[rIdx][cIdx] {
						x := qrX + float64(cIdx)*cell
						y := qrYTop - float64(rIdx+1)*cell
						s.WriteString(fmt.Sprintf("%.2f %.2f %.2f %.2f re f\n", x, y, cell+0.15, cell+0.15))
					}
				}
			}
		}
	}

	s.WriteString(fmt.Sprintf("BT 0.12 0.16 0.22 rg /F2 8.5 Tf %.2f %.2f Td (Verifikasi Status Reservasi Online:) Tj ET\n", leftX+100, footTop-16))
	s.WriteString(fmt.Sprintf("BT 0.28 0.33 0.41 rg /F1 8 Tf %.2f %.2f Td (Scan QR Code di samping atau buka alamat halaman status berikut:) Tj ET\n", leftX+100, footTop-30))
	s.WriteString(fmt.Sprintf("BT 0.024 0.373 0.275 rg /F2 8 Tf %.2f %.2f Td (%s) Tj ET\n", leftX+100, footTop-44, pdfEscapeWinAnsi(statusURL)))
	s.WriteString(fmt.Sprintf("BT 0.40 0.45 0.52 rg /F1 7.5 Tf %.2f %.2f Td (Dokumen ini sah dan diterbitkan otomatis oleh Sistem Wisata Quran SYSPro POS.) Tj ET\n", leftX+100, footTop-62))

	// Right Signature Box
	sigX := 395.0
	s.WriteString(fmt.Sprintf("BT 0.25 0.30 0.36 rg /F1 8.5 Tf %.2f %.2f Td (Bandung, %s) Tj ET\n", sigX, footTop-14, pdfEscapeWinAnsi(nowWIB.Format("02 January 2006"))))
	s.WriteString(fmt.Sprintf("BT 0.12 0.16 0.22 rg /F2 8.5 Tf %.2f %.2f Td (Disetujui Secara Elektronik Oleh:) Tj ET\n", sigX, footTop-27))
	s.WriteString(fmt.Sprintf("0.024 0.373 0.275 RG 0.8 w %.2f %.2f 155 28 re S\n", sigX, footTop-62))
	s.WriteString(fmt.Sprintf("BT 0.024 0.373 0.275 rg /F2 8.5 Tf %.2f %.2f Td (APPROVED - TERVERIFIKASI) Tj ET\n", sigX+12, footTop-51))
	s.WriteString(fmt.Sprintf("BT 0.10 0.14 0.20 rg /F2 8.5 Tf %.2f %.2f Td (%s) Tj ET\n", sigX, footTop-76, pdfEscapeWinAnsi(approvedBy)))

	streamBytes := s.Bytes()

	// Assemble valid PDF 1.4 document
	var pdf bytes.Buffer
	pdf.WriteString("%PDF-1.4\n")
	offsets := make([]int, 7)

	offsets[1] = pdf.Len()
	pdf.WriteString("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")

	offsets[2] = pdf.Len()
	pdf.WriteString("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n")

	offsets[3] = pdf.Len()
	pdf.WriteString("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n")

	offsets[4] = pdf.Len()
	pdf.WriteString("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n")

	offsets[5] = pdf.Len()
	pdf.WriteString("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n")

	offsets[6] = pdf.Len()
	pdf.WriteString(fmt.Sprintf("6 0 obj\n<< /Length %d >>\nstream\n", len(streamBytes)))
	pdf.Write(streamBytes)
	pdf.WriteString("\nendstream\nendobj\n")

	xrefOffset := pdf.Len()
	pdf.WriteString("xref\n0 7\n")
	pdf.WriteString("0000000000 65535 f \n")
	for i := 1; i <= 6; i++ {
		pdf.WriteString(fmt.Sprintf("%010d 00000 n \n", offsets[i]))
	}
	pdf.WriteString(fmt.Sprintf("trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", xrefOffset))

	outDir := filepath.Join(resolveUploadBaseDir(), "wisata")
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return "", fmt.Errorf("create uploads/wisata dir: %w", err)
	}
	fileName := fmt.Sprintf("Persetujuan-%s.pdf", safeCode)
	fullPath := filepath.Join(outDir, fileName)
	if err := os.WriteFile(fullPath, pdf.Bytes(), 0o644); err != nil {
		return "", fmt.Errorf("write approval pdf: %w", err)
	}

	return "/uploads/wisata/" + fileName, nil
}
