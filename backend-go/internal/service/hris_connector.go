package service

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

type HRISConfigStore interface {
	ResolveDefaultTenantID(ctx context.Context) (int64, error)
	GetHRISConfig(ctx context.Context, tenantID int64) (*domain.HRISConnectorConfig, error)
	UpsertHRISConfig(ctx context.Context, cfg domain.HRISConnectorConfig, actor string) (*domain.HRISConnectorConfig, error)
	ListEnabledHRISConfigs(ctx context.Context) ([]domain.HRISConnectorConfig, error)
	UpdateHRISConfigSyncStatus(ctx context.Context, tenantID int64, status, message string)
	SyncHRISEmployees(ctx context.Context, tenantID int64, clientCode, idempotencyKey string, req domain.HRISSyncRequest) (*domain.HRISSyncSummary, error)
}

type HRISConnectorService struct {
	store  HRISConfigStore
	aesKey []byte
	logger *slog.Logger
}

func NewHRISConnectorService(store HRISConfigStore, secretSeed string, logger *slog.Logger) *HRISConnectorService {
	sum := sha256.Sum256([]byte("syspro-hris-cfg:" + secretSeed))
	if logger == nil {
		logger = slog.Default()
	}
	return &HRISConnectorService{
		store:  store,
		aesKey: sum[:],
		logger: logger,
	}
}

func (s *HRISConnectorService) EncryptSecret(plaintext string) (string, error) {
	if plaintext == "" {
		return "", nil
	}
	block, err := aes.NewCipher(s.aesKey)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return "v1:" + base64.StdEncoding.EncodeToString(sealed), nil
}

func (s *HRISConnectorService) DecryptSecret(encoded string) (string, error) {
	if strings.TrimSpace(encoded) == "" {
		return "", nil
	}
	raw := strings.TrimPrefix(strings.TrimSpace(encoded), "v1:")
	data, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(s.aesKey)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(data) < gcm.NonceSize() {
		return "", fmt.Errorf("corrupted encrypted secret")
	}
	nonce, ciphertext := data[:gcm.NonceSize()], data[gcm.NonceSize():]
	plain, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

func (s *HRISConnectorService) ResolveTenantID(ctx context.Context, requested int64) (int64, error) {
	if requested > 0 {
		return requested, nil
	}
	tid, err := s.store.ResolveDefaultTenantID(ctx)
	if err != nil || tid <= 0 {
		return 0, fmt.Errorf("%w: tenant_id tidak ditemukan", domain.ErrInvalidInput)
	}
	return tid, nil
}

func (s *HRISConnectorService) GetConfig(ctx context.Context, tenantID int64) (*domain.HRISConnectorConfig, error) {
	tid, err := s.ResolveTenantID(ctx, tenantID)
	if err != nil {
		return nil, err
	}
	return s.store.GetHRISConfig(ctx, tid)
}

func (s *HRISConnectorService) SaveConfig(ctx context.Context, in domain.HRISConnectorConfigInput, actor string) (*domain.HRISConnectorConfig, error) {
	tid, err := s.ResolveTenantID(ctx, in.TenantID)
	if err != nil {
		return nil, err
	}
	var encPwd string
	if in.DBPassword != "" {
		encPwd, err = s.EncryptSecret(in.DBPassword)
		if err != nil {
			return nil, fmt.Errorf("encrypt hris password: %w", err)
		}
	}
	return s.store.UpsertHRISConfig(ctx, domain.HRISConnectorConfig{
		TenantID:            tid,
		Enabled:             in.Enabled,
		SourceSystem:        in.SourceSystem,
		DBHost:              in.DBHost,
		DBPort:              in.DBPort,
		DBName:              in.DBName,
		DBUser:              in.DBUser,
		DBPasswordEnc:       encPwd,
		DBSSLMode:           in.DBSSLMode,
		EntityIDs:           in.EntityIDs,
		SyncIntervalMinutes: in.SyncIntervalMinutes,
	}, actor)
}

func (s *HRISConnectorService) resolveConnParams(ctx context.Context, tenantID int64, override *domain.HRISConnectorConfigInput) (domain.HRISConnectorConfig, string, error) {
	tid, err := s.ResolveTenantID(ctx, tenantID)
	if err != nil {
		return domain.HRISConnectorConfig{}, "", err
	}
	saved, err := s.store.GetHRISConfig(ctx, tid)
	if err != nil {
		return domain.HRISConnectorConfig{}, "", err
	}
	cfg := *saved
	var plainPwd string
	if override != nil {
		if strings.TrimSpace(override.DBHost) != "" {
			cfg.DBHost = strings.TrimSpace(override.DBHost)
		}
		if strings.TrimSpace(override.DBPort) != "" {
			cfg.DBPort = strings.TrimSpace(override.DBPort)
		}
		if strings.TrimSpace(override.DBName) != "" {
			cfg.DBName = strings.TrimSpace(override.DBName)
		}
		if strings.TrimSpace(override.DBUser) != "" {
			cfg.DBUser = strings.TrimSpace(override.DBUser)
		}
		if strings.TrimSpace(override.DBSSLMode) != "" {
			cfg.DBSSLMode = strings.TrimSpace(override.DBSSLMode)
		}
		if strings.TrimSpace(override.SourceSystem) != "" {
			cfg.SourceSystem = strings.TrimSpace(override.SourceSystem)
		}
		if override.EntityIDs != "" {
			cfg.EntityIDs = strings.TrimSpace(override.EntityIDs)
		}
		plainPwd = override.DBPassword
	}
	if plainPwd == "" && cfg.DBPasswordEnc != "" {
		plainPwd, err = s.DecryptSecret(cfg.DBPasswordEnc)
		if err != nil {
			return domain.HRISConnectorConfig{}, "", fmt.Errorf("decrypt stored HRIS password: %w", err)
		}
	}
	if strings.TrimSpace(cfg.DBHost) == "" || strings.TrimSpace(cfg.DBName) == "" || strings.TrimSpace(cfg.DBUser) == "" {
		return domain.HRISConnectorConfig{}, "", fmt.Errorf("%w: DB Host, DB Name, dan DB User HRIS wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(cfg.DBPort) == "" {
		cfg.DBPort = "5432"
	}
	if strings.TrimSpace(cfg.DBSSLMode) == "" {
		cfg.DBSSLMode = "disable"
	}
	return cfg, plainPwd, nil
}

func connectHRISDB(ctx context.Context, cfg domain.HRISConnectorConfig, plainPwd string) (*pgx.Conn, error) {
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(cfg.DBUser, plainPwd),
		Host:   fmt.Sprintf("%s:%s", cfg.DBHost, cfg.DBPort),
		Path:   "/" + cfg.DBName,
	}
	q := u.Query()
	q.Set("sslmode", cfg.DBSSLMode)
	u.RawQuery = q.Encode()
	return pgx.Connect(ctx, u.String())
}

func (s *HRISConnectorService) TestConnection(ctx context.Context, tenantID int64, override *domain.HRISConnectorConfigInput) (*domain.HRISTestConnectionResult, error) {
	cfg, plainPwd, err := s.resolveConnParams(ctx, tenantID, override)
	if err != nil {
		return nil, err
	}
	connCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	conn, err := connectHRISDB(connCtx, cfg, plainPwd)
	if err != nil {
		return nil, fmt.Errorf("koneksi ke server HRIS (%s:%s/%s) gagal: %w", cfg.DBHost, cfg.DBPort, cfg.DBName, err)
	}
	defer func() { _ = conn.Close(connCtx) }()

	entityIDs := parseConnectorEntityIDs(cfg.EntityIDs)
	var activeCnt, inactiveCnt int
	// Menggunakan SUM(CASE WHEN ...) agar kompatibel dengan PostgreSQL < 9.4 (tanpa klausa FILTER).
	err = conn.QueryRow(connCtx, `
		SELECT
			COALESCE(SUM(CASE
				WHEN UPPER(BTRIM(COALESCE(emp_active, 'N'))) = 'Y'
				 AND (emp_tgl_keluar IS NULL OR emp_tgl_keluar > CURRENT_DATE)
				THEN 1 ELSE 0
			END), 0)::int,
			COALESCE(SUM(CASE
				WHEN UPPER(BTRIM(COALESCE(emp_active, 'N'))) <> 'Y'
				  OR (emp_tgl_keluar IS NOT NULL AND emp_tgl_keluar <= CURRENT_DATE)
				THEN 1 ELSE 0
			END), 0)::int
		FROM public.emp_mstr
		WHERE COALESCE(NULLIF(BTRIM(emp_nik_old), ''), NULLIF(BTRIM(emp_nik_new), '')) IS NOT NULL
		  AND (COALESCE(array_length($1::bigint[], 1), 0) = 0 OR emp_en_id = ANY($1::bigint[]))
	`, entityIDs).Scan(&activeCnt, &inactiveCnt)
	if err != nil {
		return nil, fmt.Errorf("gagal membaca public.emp_mstr: %w", err)
	}

	samples, sampleErr := queryHRISEmpMstr(connCtx, conn, entityIDs, true, 0, 5)
	if sampleErr != nil {
		s.logger.Warn("HRIS test connection sample query failed", "error", sampleErr)
		samples = nil
	}

	return &domain.HRISTestConnectionResult{
		OK:            true,
		ActiveCount:   activeCnt,
		InactiveCount: inactiveCnt,
		Message:       fmt.Sprintf("Koneksi berhasil! Ditemukan %d karyawan ACTIVE (dan %d non-aktif yang akan diabaikan).", activeCnt, inactiveCnt),
		SampleActive:  samples,
	}, nil
}

func (s *HRISConnectorService) RunSyncNow(ctx context.Context, tenantID int64, syncMode string, sinceMinutes int) (*domain.HRISSyncSummary, error) {
	cfg, plainPwd, err := s.resolveConnParams(ctx, tenantID, nil)
	if err != nil {
		return nil, err
	}

	mode := strings.ToLower(strings.TrimSpace(syncMode))
	if mode != "incremental" && mode != "full_snapshot" {
		mode = "full_snapshot"
	}
	activeOnly := mode == "full_snapshot"
	if activeOnly {
		sinceMinutes = 0
	} else if sinceMinutes <= 0 {
		sinceMinutes = cfg.SyncIntervalMinutes * 2
		if sinceMinutes < 60 {
			sinceMinutes = 60
		}
	}

	syncCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()

	conn, err := connectHRISDB(syncCtx, cfg, plainPwd)
	if err != nil {
		msg := fmt.Sprintf("Koneksi HRIS gagal: %v", err)
		s.store.UpdateHRISConfigSyncStatus(ctx, cfg.TenantID, "ERROR", msg)
		return nil, fmt.Errorf("%s", msg)
	}
	defer func() { _ = conn.Close(syncCtx) }()

	employees, err := queryHRISEmpMstr(syncCtx, conn, parseConnectorEntityIDs(cfg.EntityIDs), activeOnly, sinceMinutes, 0)
	if err != nil {
		msg := fmt.Sprintf("Query emp_mstr gagal: %v", err)
		s.store.UpdateHRISConfigSyncStatus(ctx, cfg.TenantID, "ERROR", msg)
		return nil, fmt.Errorf("%s", msg)
	}

	if len(employees) == 0 && mode == "incremental" {
		msg := "Incremental sync: tidak ada perubahan karyawan baru/keluar pada rentang waktu terakhir."
		s.store.UpdateHRISConfigSyncStatus(ctx, cfg.TenantID, "OK", msg)
		return &domain.HRISSyncSummary{
			Status:       "OK",
			SyncMode:     mode,
			SourceSystem: cfg.SourceSystem,
			TenantID:     cfg.TenantID,
		}, nil
	}

	wib := time.FixedZone("WIB", 7*3600)
	idemKey := fmt.Sprintf("auto-%s-%s", mode, time.Now().In(wib).Format("20060102-150405"))
	summary, err := s.store.SyncHRISEmployees(syncCtx, cfg.TenantID, cfg.SourceSystem, idemKey, domain.HRISSyncRequest{
		SyncMode:     mode,
		SourceSystem: cfg.SourceSystem,
		Employees:    employees,
	})
	if err != nil {
		msg := fmt.Sprintf("Sync POS gagal: %v", err)
		s.store.UpdateHRISConfigSyncStatus(ctx, cfg.TenantID, "ERROR", msg)
		return nil, err
	}

	okMsg := fmt.Sprintf("[%s] Diterima %d | Baru %d | Diperbarui %d | Dicabut %d",
		mode, summary.TotalReceived, summary.TotalInserted, summary.TotalUpdated, summary.TotalDeactivated)
	s.store.UpdateHRISConfigSyncStatus(ctx, cfg.TenantID, "OK", okMsg)
	return summary, nil
}

// StartScheduler periodically checks enabled tenant HRIS configs and runs automatic background syncs.
func (s *HRISConnectorService) StartScheduler(ctx context.Context) {
	if s == nil || s.store == nil {
		return
	}
	ticker := time.NewTicker(1 * time.Minute)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.runDueSchedules(ctx)
		}
	}
}

func (s *HRISConnectorService) runDueSchedules(ctx context.Context) {
	configs, err := s.store.ListEnabledHRISConfigs(ctx)
	if err != nil || len(configs) == 0 {
		return
	}
	now := time.Now()
	for _, cfg := range configs {
		interval := time.Duration(cfg.SyncIntervalMinutes) * time.Minute
		if interval < 5*time.Minute {
			interval = 30 * time.Minute
		}
		if cfg.LastSyncAt != nil && now.Sub(*cfg.LastSyncAt) < interval {
			continue
		}
		// Run full_snapshot on first sync or once daily (between 00:00-01:59 WIB), otherwise incremental
		mode := "full_snapshot"
		if cfg.LastSyncAt != nil && now.Sub(*cfg.LastSyncAt) < 12*time.Hour {
			mode = "incremental"
		}
		res, syncErr := s.RunSyncNow(ctx, cfg.TenantID, mode, cfg.SyncIntervalMinutes*2)
		if syncErr != nil {
			s.logger.Warn("scheduled HRIS sync failed", "tenant_id", cfg.TenantID, "mode", mode, "error", syncErr)
		} else {
			s.logger.Info("scheduled HRIS sync completed",
				"tenant_id", cfg.TenantID,
				"mode", mode,
				"received", res.TotalReceived,
				"inserted", res.TotalInserted,
				"updated", res.TotalUpdated,
				"deactivated", res.TotalDeactivated,
			)
		}
	}
}

func queryHRISEmpMstr(ctx context.Context, conn *pgx.Conn, entityIDs []int64, activeOnly bool, sinceMinutes int, limit int) ([]domain.HRISEmployeeInput, error) {
	q := `
		SELECT
			COALESCE(BTRIM(emp_nik_old), ''),
			COALESCE(BTRIM(emp_nik_new), ''),
			COALESCE(emp_id, 0),
			COALESCE(BTRIM(emp_fname), ''),
			COALESCE(BTRIM(emp_mname), ''),
			COALESCE(BTRIM(emp_lname), ''),
			COALESCE(BTRIM(emp_divisi), ''),
			COALESCE(BTRIM(emp_departemen), ''),
			COALESCE(BTRIM(emp_posisi), ''),
			COALESCE(BTRIM(emp_hp_wa), ''),
			COALESCE(BTRIM(emp_hp), ''),
			COALESCE(BTRIM(emp_telp_alt), ''),
			COALESCE(BTRIM(emp_active), 'N'),
			emp_tgl_keluar
		FROM public.emp_mstr
		WHERE COALESCE(NULLIF(BTRIM(emp_nik_old), ''), NULLIF(BTRIM(emp_nik_new), '')) IS NOT NULL
		  AND (COALESCE(array_length($1::bigint[], 1), 0) = 0 OR emp_en_id = ANY($1::bigint[]))
		  AND (
			NOT $3::boolean
			OR (
				UPPER(BTRIM(COALESCE(emp_active, 'N'))) = 'Y'
				AND (emp_tgl_keluar IS NULL OR emp_tgl_keluar > CURRENT_DATE)
			)
		  )
		  AND (
			$2::int <= 0
			OR emp_upd_date >= NOW() - ($2::int * INTERVAL '1 minute')
			OR emp_add_date >= NOW() - ($2::int * INTERVAL '1 minute')
			OR (emp_tgl_keluar IS NOT NULL AND emp_tgl_keluar >= CURRENT_DATE - INTERVAL '7 days')
		  )
		ORDER BY emp_id ASC
	`
	if limit > 0 {
		q += fmt.Sprintf(" LIMIT %d", limit)
	}

	rows, err := conn.Query(ctx, q, entityIDs, sinceMinutes, activeOnly)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	wib := time.FixedZone("WIB", 7*3600)
	now := time.Now().In(wib)
	byNIK := make(map[string]domain.HRISEmployeeInput)
	order := make([]string, 0, 512)
	for rows.Next() {
		var nikOld, nikNew, fname, mname, lname, divisi, dept, posisi, hpWA, hp, telpAlt, activeFlag string
		var empID int64
		var tglKeluar *time.Time
		if err := rows.Scan(
			&nikOld, &nikNew, &empID,
			&fname, &mname, &lname,
			&divisi, &dept, &posisi,
			&hpWA, &hp, &telpAlt,
			&activeFlag, &tglKeluar,
		); err != nil {
			return nil, err
		}

		nik := strings.ToUpper(cleanHRISStr(nikOld))
		if nik == "" {
			nik = strings.ToUpper(cleanHRISStr(nikNew))
		}
		if nik == "" && empID > 0 {
			nik = strconv.FormatInt(empID, 10)
		}
		fullName := cleanHRISStr(fname)
		if fullName == "" {
			fullName = strings.TrimSpace(cleanHRISStr(mname) + " " + cleanHRISStr(lname))
		}
		if nik == "" || fullName == "" {
			continue
		}

		status := "INACTIVE"
		if strings.EqualFold(strings.TrimSpace(activeFlag), "Y") {
			if tglKeluar == nil {
				status = "ACTIVE"
			} else {
				today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
				exitDay := time.Date(tglKeluar.Year(), tglKeluar.Month(), tglKeluar.Day(), 0, 0, 0, 0, time.UTC)
				if exitDay.After(today) {
					status = "ACTIVE"
				}
			}
		}

		d1, d2 := cleanHRISStr(divisi), cleanHRISStr(dept)
		department := ""
		if d1 != "" && d2 != "" && !strings.EqualFold(d1, d2) {
			department = d1 + " - " + d2
		} else if d1 != "" {
			department = d1
		} else if d2 != "" {
			department = d2
		} else {
			department = cleanHRISStr(posisi)
		}

		phone := cleanHRISStr(hpWA)
		if phone == "" {
			phone = cleanHRISStr(hp)
		}
		if phone == "" {
			phone = cleanHRISStr(telpAlt)
		}

		rec := domain.HRISEmployeeInput{
			NIK:        nik,
			FullName:   fullName,
			Department: department,
			Phone:      phone,
			Status:     status,
		}
		if prev, exists := byNIK[nik]; exists {
			if prev.Status != "ACTIVE" && rec.Status == "ACTIVE" {
				byNIK[nik] = rec
			}
			continue
		}
		byNIK[nik] = rec
		order = append(order, nik)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make([]domain.HRISEmployeeInput, 0, len(order))
	for _, nik := range order {
		out = append(out, byNIK[nik])
	}
	return out, nil
}

func cleanHRISStr(raw string) string {
	t := strings.TrimSpace(raw)
	switch strings.ToLower(t) {
	case "", "-", "--", "---", "n/a", "na", "null", "none":
		return ""
	default:
		return t
	}
}

func parseConnectorEntityIDs(raw string) []int64 {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	var out []int64
	for _, p := range strings.Split(raw, ",") {
		if id, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64); err == nil && id > 0 {
			out = append(out, id)
		}
	}
	return out
}
