package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"

	"syspro-pos/backend/internal/domain"
)

type syncConfig struct {
	HRISHost       string
	HRISPort       string
	HRISUser       string
	HRISPassword   string
	HRISDBName     string
	HRISSSLMode    string
	SourceSystem   string
	POSAPIURL      string
	POSAPIKey      string
	SyncMode       string
	SinceMinutes   int
	EntityIDs      []int64
	DryRun         bool
	IdempotencyKey string
}

type rawHRISEmployee struct {
	NIKOld       string
	NIKNew       string
	EmpID        int64
	FirstName    string
	MidName      string
	LastName     string
	Divisi       string
	Departemen   string
	Posisi       string
	HPWA         string
	HP           string
	TelpAlt      string
	ActiveFlag   string
	TglKeluar    *time.Time
}

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	envFile := flag.String("env-file", ".env.hris-sync", "Path to optional HRIS sync env file")
	mode := flag.String("mode", "", "Sync mode: incremental | full_snapshot")
	sinceMin := flag.Int("since-minutes", -1, "For incremental mode: fetch rows updated in last N minutes (0 = all rows)")
	entityIDsFlag := flag.String("entity-ids", "", "Optional comma-separated emp_en_id filter (e.g. 1,13,53)")
	dryRun := flag.Bool("dry-run", false, "Query HRIS and preview mapped payload without posting to POS API")
	idemKey := flag.String("idempotency-key", "", "Optional explicit X-Idempotency-Key")
	flag.Parse()

	if strings.TrimSpace(*envFile) != "" {
		_ = godotenv.Load(*envFile)
	}

	cfg, err := loadConfig(*mode, *sinceMin, *entityIDsFlag, *dryRun, *idemKey)
	if err != nil {
		logger.Error("invalid configuration", "error", err)
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	employees, err := fetchHRISEmployees(ctx, cfg)
	if err != nil {
		logger.Error("failed to query HRIS emp_mstr", "error", err)
		os.Exit(1)
	}

	activeCount, inactiveCount := 0, 0
	for _, e := range employees {
		if e.Status == "ACTIVE" {
			activeCount++
		} else {
			inactiveCount++
		}
	}

	logger.Info("HRIS employees fetched",
		"mode", cfg.SyncMode,
		"total", len(employees),
		"active", activeCount,
		"inactive", inactiveCount,
	)

	if cfg.DryRun {
		limit := 5
		if len(employees) < limit {
			limit = len(employees)
		}
		preview, _ := json.MarshalIndent(map[string]any{
			"dry_run":        true,
			"sync_mode":      cfg.SyncMode,
			"source_system":  cfg.SourceSystem,
			"total":          len(employees),
			"active":         activeCount,
			"inactive":       inactiveCount,
			"sample_records": employees[:limit],
		}, "", "  ")
		fmt.Println(string(preview))
		return
	}

	if len(employees) == 0 && cfg.SyncMode == "incremental" {
		logger.Info("no incremental employee changes detected; skipping API call")
		return
	}

	summary, err := pushToPOS(ctx, cfg, employees)
	if err != nil {
		logger.Error("failed to push employees to SYSPro POS", "error", err)
		os.Exit(1)
	}

	out, _ := json.MarshalIndent(summary, "", "  ")
	fmt.Println(string(out))
}

func loadConfig(modeFlag string, sinceFlag int, entityFlag string, dryRun bool, idemFlag string) (syncConfig, error) {
	syncMode := strings.ToLower(strings.TrimSpace(modeFlag))
	if syncMode == "" {
		syncMode = strings.ToLower(strings.TrimSpace(getEnvDefault("HRIS_SYNC_MODE", "incremental")))
	}
	if syncMode != "incremental" && syncMode != "full_snapshot" {
		return syncConfig{}, fmt.Errorf("mode must be 'incremental' or 'full_snapshot', got %q", syncMode)
	}

	sinceMinutes := sinceFlag
	if sinceMinutes < 0 {
		if raw := strings.TrimSpace(os.Getenv("HRIS_SINCE_MINUTES")); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n >= 0 {
				sinceMinutes = n
			}
		}
		if sinceMinutes < 0 {
			if syncMode == "full_snapshot" {
				sinceMinutes = 0
			} else {
				sinceMinutes = 60
			}
		}
	}

	rawEntities := strings.TrimSpace(entityFlag)
	if rawEntities == "" {
		rawEntities = strings.TrimSpace(os.Getenv("HRIS_ENTITY_IDS"))
	}
	entityIDs, err := parseEntityIDs(rawEntities)
	if err != nil {
		return syncConfig{}, err
	}

	cfg := syncConfig{
		HRISHost:       strings.TrimSpace(os.Getenv("HRIS_DB_HOST")),
		HRISPort:       getEnvDefault("HRIS_DB_PORT", "5432"),
		HRISUser:       strings.TrimSpace(os.Getenv("HRIS_DB_USER")),
		HRISPassword:   os.Getenv("HRIS_DB_PASSWORD"),
		HRISDBName:     strings.TrimSpace(os.Getenv("HRIS_DB_NAME")),
		HRISSSLMode:    getEnvDefault("HRIS_DB_SSLMODE", "disable"),
		SourceSystem:   getEnvDefault("HRIS_SOURCE_SYSTEM", "HRIS-VSU"),
		POSAPIURL:      strings.TrimRight(strings.TrimSpace(os.Getenv("POS_API_URL")), "/"),
		POSAPIKey:      strings.TrimSpace(os.Getenv("POS_API_KEY")),
		SyncMode:       syncMode,
		SinceMinutes:   sinceMinutes,
		EntityIDs:      entityIDs,
		DryRun:         dryRun,
		IdempotencyKey: strings.TrimSpace(idemFlag),
	}

	if cfg.HRISHost == "" || cfg.HRISUser == "" || cfg.HRISDBName == "" {
		return syncConfig{}, fmt.Errorf("HRIS_DB_HOST, HRIS_DB_USER, and HRIS_DB_NAME are required")
	}
	if !cfg.DryRun && (cfg.POSAPIURL == "" || cfg.POSAPIKey == "") {
		return syncConfig{}, fmt.Errorf("POS_API_URL and POS_API_KEY are required (or use --dry-run)")
	}
	if cfg.IdempotencyKey == "" {
		wib := time.FixedZone("WIB", 7*3600)
		cfg.IdempotencyKey = fmt.Sprintf("hris-%s-%s", cfg.SyncMode, time.Now().In(wib).Format("20060102-150405"))
	}
	return cfg, nil
}

func fetchHRISEmployees(ctx context.Context, cfg syncConfig) ([]domain.HRISEmployeeInput, error) {
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(cfg.HRISUser, cfg.HRISPassword),
		Host:   fmt.Sprintf("%s:%s", cfg.HRISHost, cfg.HRISPort),
		Path:   "/" + cfg.HRISDBName,
	}
	q := u.Query()
	q.Set("sslmode", cfg.HRISSSLMode)
	u.RawQuery = q.Encode()

	conn, err := pgx.Connect(ctx, u.String())
	if err != nil {
		return nil, fmt.Errorf("connect HRIS DB: %w", err)
	}
	defer func() { _ = conn.Close(ctx) }()

	// Read-only query strictly selecting non-sensitive identity fields from public.emp_mstr.
	// In full_snapshot mode, only ACTIVE employees are fetched ($3 = true) so inactive/former
	// employees are ignored and never inserted into POS t_customer; POS automatically revokes
	// any existing t_customer(is_employee='Y') whose NIK is absent from the active snapshot.
	const sqlQuery = `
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

	sinceParam := cfg.SinceMinutes
	activeOnly := cfg.SyncMode == "full_snapshot"
	if activeOnly {
		sinceParam = 0
	}

	rows, err := conn.Query(ctx, sqlQuery, cfg.EntityIDs, sinceParam, activeOnly)
	if err != nil {
		return nil, fmt.Errorf("query public.emp_mstr: %w", err)
	}
	defer rows.Close()

	now := time.Now()
	byNIK := make(map[string]domain.HRISEmployeeInput)
	order := make([]string, 0, 512)

	for rows.Next() {
		var r rawHRISEmployee
		if err := rows.Scan(
			&r.NIKOld, &r.NIKNew, &r.EmpID,
			&r.FirstName, &r.MidName, &r.LastName,
			&r.Divisi, &r.Departemen, &r.Posisi,
			&r.HPWA, &r.HP, &r.TelpAlt,
			&r.ActiveFlag, &r.TglKeluar,
		); err != nil {
			return nil, fmt.Errorf("scan emp_mstr: %w", err)
		}

		mapped, ok := mapRawEmployee(r, now)
		if !ok {
			continue
		}
		if prev, exists := byNIK[mapped.NIK]; exists {
			// Keep ACTIVE record if duplicate NIK exists in legacy data
			if prev.Status != "ACTIVE" && mapped.Status == "ACTIVE" {
				byNIK[mapped.NIK] = mapped
			}
			continue
		}
		byNIK[mapped.NIK] = mapped
		order = append(order, mapped.NIK)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate emp_mstr: %w", err)
	}

	result := make([]domain.HRISEmployeeInput, 0, len(order))
	for _, nik := range order {
		result = append(result, byNIK[nik])
	}
	return result, nil
}

func mapRawEmployee(r rawHRISEmployee, now time.Time) (domain.HRISEmployeeInput, bool) {
	nik := resolveNIK(r.NIKOld, r.NIKNew, r.EmpID)
	fullName := buildFullName(r.FirstName, r.MidName, r.LastName)
	if nik == "" || fullName == "" {
		return domain.HRISEmployeeInput{}, false
	}
	phone := firstNonEmpty(r.HPWA, r.HP, r.TelpAlt)
	return domain.HRISEmployeeInput{
		NIK:        nik,
		FullName:   fullName,
		Department: buildDepartment(r.Divisi, r.Departemen, r.Posisi),
		Phone:      phone,
		Status:     resolveEmployeeStatus(r.ActiveFlag, r.TglKeluar, now),
	}, true
}

// resolveNIK prioritizes emp_nik_old because POS t_customer.kode_customer uses X.YY.ZZZZ stored in emp_nik_old.
func resolveNIK(nikOld, nikNew string, empID int64) string {
	if v := strings.ToUpper(strings.TrimSpace(nikOld)); v != "" {
		return v
	}
	if v := strings.ToUpper(strings.TrimSpace(nikNew)); v != "" {
		return v
	}
	if empID > 0 {
		return strconv.FormatInt(empID, 10)
	}
	return ""
}

// buildFullName uses emp_fname directly because vsu_20260305 stores the complete name in emp_fname
// while emp_mname/emp_lname often contain nicknames (e.g. "Asep/Abah", "Lili").
func buildFullName(first, mid, last string) string {
	if f := cleanPlaceholder(first); f != "" {
		return f
	}
	parts := make([]string, 0, 2)
	for _, p := range []string{mid, last} {
		if t := cleanPlaceholder(p); t != "" {
			parts = append(parts, t)
		}
	}
	return strings.Join(parts, " ")
}

func buildDepartment(divisi, departemen, posisi string) string {
	d := cleanPlaceholder(divisi)
	dep := cleanPlaceholder(departemen)
	if d != "" && dep != "" && !strings.EqualFold(d, dep) {
		return d + " - " + dep
	}
	return firstNonEmpty(d, dep, cleanPlaceholder(posisi))
}

func cleanPlaceholder(raw string) string {
	t := strings.TrimSpace(raw)
	switch strings.ToLower(t) {
	case "", "-", "--", "---", "n/a", "na", "null", "none":
		return ""
	default:
		return t
	}
}

func resolveEmployeeStatus(activeFlag string, tglKeluar *time.Time, now time.Time) string {
	if !strings.EqualFold(strings.TrimSpace(activeFlag), "Y") {
		return "INACTIVE"
	}
	if tglKeluar != nil {
		today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
		exitDay := time.Date(tglKeluar.Year(), tglKeluar.Month(), tglKeluar.Day(), 0, 0, 0, 0, time.UTC)
		if !exitDay.After(today) {
			return "INACTIVE"
		}
	}
	return "ACTIVE"
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if t := strings.TrimSpace(v); t != "" {
			return t
		}
	}
	return ""
}

func parseEntityIDs(raw string) ([]int64, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	parts := strings.Split(raw, ",")
	out := make([]int64, 0, len(parts))
	for _, p := range parts {
		t := strings.TrimSpace(p)
		if t == "" {
			continue
		}
		id, err := strconv.ParseInt(t, 10, 64)
		if err != nil || id <= 0 {
			return nil, fmt.Errorf("invalid entity_id %q", t)
		}
		out = append(out, id)
	}
	return out, nil
}

func pushToPOS(ctx context.Context, cfg syncConfig, employees []domain.HRISEmployeeInput) (*domain.HRISSyncSummary, error) {
	return pushToPOSWithClient(ctx, &http.Client{Timeout: 60 * time.Second}, cfg, employees)
}

func pushToPOSWithClient(ctx context.Context, client *http.Client, cfg syncConfig, employees []domain.HRISEmployeeInput) (*domain.HRISSyncSummary, error) {
	payload := domain.HRISSyncRequest{
		SyncMode:     cfg.SyncMode,
		SourceSystem: cfg.SourceSystem,
		Employees:    employees,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal sync payload: %w", err)
	}

	endpoint := cfg.POSAPIURL + "/api/v1/integrations/hris/employees/sync"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-API-Key", cfg.POSAPIKey)
	req.Header.Set("X-Idempotency-Key", cfg.IdempotencyKey)

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("POST %s: %w", endpoint, err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("POST %s returned HTTP %d: %s", endpoint, resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var summary domain.HRISSyncSummary
	if err := json.Unmarshal(respBytes, &summary); err != nil {
		return nil, fmt.Errorf("decode POS response: %w", err)
	}
	return &summary, nil
}

func getEnvDefault(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}
