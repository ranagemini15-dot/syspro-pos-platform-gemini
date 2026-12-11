package main

import (
	"bufio"
	"bytes"
	"context"
	"flag"
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

func stripUTF8BOM(b []byte) []byte {
	for bytes.HasPrefix(b, utf8BOM) {
		b = bytes.TrimPrefix(b, utf8BOM)
	}
	return b
}

func loadDotEnv(paths ...string) map[string]string {
	env := make(map[string]string)
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		sc := bufio.NewScanner(f)
		firstLine := true
		for sc.Scan() {
			line := sc.Text()
			if firstLine {
				line = strings.TrimPrefix(line, "\uFEFF")
				firstLine = false
			}
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			k = strings.TrimSpace(k)
			v = strings.TrimSpace(v)
			v = strings.Trim(v, `"'`)
			if _, exists := env[k]; !exists {
				env[k] = v
			}
		}
		_ = f.Close()
	}
	return env
}

func getEnv(dotEnv map[string]string, key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	if v := strings.TrimSpace(dotEnv[key]); v != "" {
		return v
	}
	return fallback
}

func resolveDSN(flagDSN string, dotEnv map[string]string) string {
	if strings.TrimSpace(flagDSN) != "" {
		return strings.TrimSpace(flagDSN)
	}
	for _, k := range []string{"DATABASE_URL", "DB_URL"} {
		if v := getEnv(dotEnv, k, ""); v != "" {
			return v
		}
	}
	host := getEnv(dotEnv, "DB_HOST", "localhost")
	port := getEnv(dotEnv, "DB_PORT", "5434")
	user := getEnv(dotEnv, "DB_USER", "postgres")
	pass := getEnv(dotEnv, "DB_PASSWORD", "")
	name := getEnv(dotEnv, "DB_NAME", "db_syaamil_store_20240307_dev")
	ssl := getEnv(dotEnv, "DB_SSLMODE", "disable")

	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(user, pass),
		Host:   fmt.Sprintf("%s:%s", host, port),
		Path:   "/" + name,
	}
	q := u.Query()
	q.Set("sslmode", ssl)
	u.RawQuery = q.Encode()
	return u.String()
}

func main() {
	sqlFile := flag.String("file", "", "Path file SQL yang akan dieksekusi")
	dsnFlag := flag.String("dsn", "", "Override PostgreSQL DSN (opsional, default baca .env)")
	flag.Parse()

	if strings.TrimSpace(*sqlFile) == "" {
		fmt.Fprintln(os.Stderr, "Usage: go run ./cmd/runsql -file internal/database/migrations/000089_lookup_code_master_extension.up.sql")
		os.Exit(1)
	}

	rawSQL, err := os.ReadFile(*sqlFile)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Gagal membaca file SQL: %v\n", err)
		os.Exit(1)
	}
	cleanSQL := string(stripUTF8BOM(rawSQL))
	if strings.TrimSpace(cleanSQL) == "" {
		fmt.Fprintf(os.Stderr, "File SQL kosong: %s\n", *sqlFile)
		os.Exit(1)
	}

	dotEnv := loadDotEnv(".env", "backend-go/.env")
	dsn := resolveDSN(*dsnFlag, dotEnv)

	cfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "DSN tidak valid: %v\n", err)
		os.Exit(1)
	}
	// Wajib SimpleProtocol agar multi-statement (BEGIN; ... COMMIT;) bisa dieksekusi sekaligus
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	cfg.OnNotice = func(_ *pgconn.PgConn, n *pgconn.Notice) {
		if n != nil && strings.TrimSpace(n.Message) != "" {
			fmt.Printf("NOTICE: %s\n", n.Message)
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Gagal konek PostgreSQL (%s:%d/%s): %v\n", cfg.Host, cfg.Port, cfg.Database, err)
		os.Exit(1)
	}
	defer func() { _ = conn.Close(context.Background()) }()

	if _, err := conn.Exec(ctx, cleanSQL); err != nil {
		fmt.Fprintf(os.Stderr, "Eksekusi SQL gagal: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("OK: %s berhasil dieksekusi ke %s:%d/%s\n", *sqlFile, cfg.Host, cfg.Port, cfg.Database)
}
