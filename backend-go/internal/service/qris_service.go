package service

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type QRISGenerateInput struct {
	StaticQRISRaw string  `json:"bank_qris_raw" binding:"required"`
	Amount        float64 `json:"amount" binding:"required,gt=0"`
	TerminalID    string  `json:"terminal_id"`
	ExpiryMinutes int     `json:"expiry_minutes"`
}

// QRISService ports QRISHelper.BuildDynamicQRIS (EMVCo Merchant-Presented QRIS with CRC16-CCITT).
type QRISService struct {
	broadcaster DisplayBroadcaster
}

func NewQRISService(broadcaster DisplayBroadcaster) *QRISService {
	return &QRISService{broadcaster: broadcaster}
}

type emvTLV struct {
	tag   string
	value string
}

// BuildDynamicQRIS converts a static EMVCo QRIS string into a dynamic QRIS payload with
// Tag 01 = "12" (dynamic), Tag 54 = formatted amount, and recalculated Tag 63 CRC16-CCITT (0x1021, init 0xFFFF).
func (s *QRISService) BuildDynamicQRIS(input QRISGenerateInput) (*domain.QRISGenerateResult, error) {
	raw := strings.TrimSpace(input.StaticQRISRaw)
	if raw == "" {
		return nil, fmt.Errorf("%w: bank_qris_raw is required", domain.ErrInvalidInput)
	}
	if input.Amount <= 0 {
		return nil, fmt.Errorf("%w: amount must be greater than 0", domain.ErrInvalidInput)
	}

	tlvs, err := parseEMVTLVs(raw)
	if err != nil {
		return nil, fmt.Errorf("%w: invalid static QRIS payload: %v", domain.ErrInvalidInput, err)
	}

	amountStr := formatQRISAmount(input.Amount)
	out := make([]emvTLV, 0, len(tlvs)+1)
	amountInserted := false
	hasInitTag := false

	for _, entry := range tlvs {
		switch entry.tag {
		case "63":
			// Strip existing CRC; we recalculate Tag 63 at the end.
			continue
		case "01":
			hasInitTag = true
			out = append(out, emvTLV{tag: "01", value: "12"})
		case "54":
			out = append(out, emvTLV{tag: "54", value: amountStr})
			amountInserted = true
		default:
			// Standard EMVCo placement puts Tag 54 right after Tag 53 (Currency) or before Tag 58 (Country).
			if !amountInserted && entry.tag == "58" {
				out = append(out, emvTLV{tag: "54", value: amountStr})
				amountInserted = true
			}
			out = append(out, entry)
		}
	}

	if !hasInitTag {
		out = append([]emvTLV{{tag: "01", value: "12"}}, out...)
	}
	if !amountInserted {
		out = append(out, emvTLV{tag: "54", value: amountStr})
	}

	var sb strings.Builder
	for _, entry := range out {
		sb.WriteString(entry.tag)
		sb.WriteString(fmt.Sprintf("%02d", len(entry.value)))
		sb.WriteString(entry.value)
	}
	sb.WriteString("6304")

	bodyWithCRCHeader := sb.String()
	crc := ComputeCRC16CCITT([]byte(bodyWithCRCHeader))
	fullPayload := bodyWithCRCHeader + crc

	expiryMin := input.ExpiryMinutes
	if expiryMin <= 0 {
		expiryMin = 5
	}
	now := time.Now()
	expiresAt := now.Add(time.Duration(expiryMin) * time.Minute)

	res := &domain.QRISGenerateResult{
		Payload:     fullPayload,
		Amount:      roundMoney(input.Amount),
		CRC:         crc,
		TerminalID:  strings.TrimSpace(input.TerminalID),
		GeneratedAt: now,
		ExpiresAt:   expiresAt,
	}

	if s.broadcaster != nil && res.TerminalID != "" {
		_ = s.broadcaster.Broadcast(res.TerminalID, "SHOW_QRIS", res)
	}

	return res, nil
}

// ComputeCRC16CCITT calculates the EMVCo CRC-16/CCITT-FALSE checksum (poly 0x1021, init 0xFFFF) as 4 uppercase hex chars.
func ComputeCRC16CCITT(data []byte) string {
	var crc uint16 = 0xFFFF
	for _, b := range data {
		crc ^= uint16(b) << 8
		for i := 0; i < 8; i++ {
			if (crc & 0x8000) != 0 {
				crc = (crc << 1) ^ 0x1021
			} else {
				crc <<= 1
			}
		}
	}
	return fmt.Sprintf("%04X", crc)
}

func parseEMVTLVs(raw string) ([]emvTLV, error) {
	items := make([]emvTLV, 0)
	pos := 0
	for pos < len(raw) {
		if pos+4 > len(raw) {
			return nil, fmt.Errorf("truncated TLV header at offset %d", pos)
		}
		tag := raw[pos : pos+2]
		lenStr := raw[pos+2 : pos+4]
		length, err := strconv.Atoi(lenStr)
		if err != nil || length < 0 || pos+4+length > len(raw) {
			return nil, fmt.Errorf("invalid TLV length %q for tag %s at offset %d", lenStr, tag, pos)
		}
		val := raw[pos+4 : pos+4+length]
		items = append(items, emvTLV{tag: tag, value: val})
		pos += 4 + length
	}
	if len(items) == 0 {
		return nil, fmt.Errorf("empty TLV list")
	}
	return items, nil
}

func formatQRISAmount(amount float64) string {
	rounded := roundMoney(amount)
	if math.Mod(rounded, 1.0) == 0 {
		return strconv.FormatInt(int64(rounded), 10)
	}
	return fmt.Sprintf("%.2f", rounded)
}
