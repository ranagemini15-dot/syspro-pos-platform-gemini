package main

import (
"bufio"
"context"
"crypto/sha256"
"encoding/hex"
"flag"
"fmt"
"net/url"
"os"
"path/filepath"
"regexp"
"sort"
"strconv"
"strings"
"time"

"github.com/jackc/pgx/v5"
)

func loadEnvMap(path string) map[string]string {
m := make(map[string]string)
f, err := os.Open(path)
if err != nil {
return m
}
defer f.Close()

sc := bufio.NewScanner(f)
for sc.Scan() {
line := strings.TrimSpace(sc.Text())
if line == "" || strings.HasPrefix(line, "#") {
continue
}
line = strings.TrimPrefix(line, "export ")
idx := strings.IndexByte(line, '=')
if idx <= 0 {
continue
}
k := strings.TrimSpace(line[:idx])
v := strings.TrimSpace(line[idx+1:])
if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
v = v[1 : len(v)-1]
}
m[k] = v
}
return m
}

func envOr(m map[string]string, key, def string) string {
if v := strings.TrimSpace(m[key]); v != "" {
return v
}
if v := strings.TrimSpace(os.Getenv(key)); v != "" {
return v
}
return def
}

func main() {
envPath := flag.String("env", "/home/syspropos/backend/.env", "Path ke file .env")
migDir := flag.String("dir", "/home/syspropos/backend/migrations", "Folder berisi prod_sync_critical.sql & *.up.sql")
minVer := flag.Int("min-version", 53, "Nomor versi minimum file *.up.sql yang dijalankan otomatis")
flag.Parse()

env := loadEnvMap(*envPath)
appEnv := envOr(env, "APP_ENV", "production")
dbHost := envOr(env, "DB_HOST", "127.0.0.1")
dbPort := envOr(env, "DB_PORT", "5432")
dbUser := envOr(env, "DB_USER", "postgres")
dbPass := envOr(env, "DB_PASSWORD", "")
dbName := envOr(env, "DB_NAME", "")
sslMode := envOr(env, "DB_SSLMODE", "disable")

if dbName == "" {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] DB_NAME kosong pada %s\n", *envPath)
os.Exit(1)
}

fmt.Printf("[MIGRATE] Target: APP_ENV=%s | %s:%s/%s\n", appEnv, dbHost, dbPort, dbName)

u := &url.URL{
Scheme: "postgres",
User:   url.UserPassword(dbUser, dbPass),
Host:   fmt.Sprintf("%s:%s", dbHost, dbPort),
Path:   "/" + dbName,
}
q := u.Query()
q.Set("sslmode", sslMode)
u.RawQuery = q.Encode()

ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
conn, err := pgx.Connect(ctx, u.String())
cancel()
if err != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Gagal koneksi PostgreSQL: %v\n", err)
os.Exit(1)
}
defer conn.Close(context.Background())

// 1. Pastikan tabel pelacak migrasi tersedia
initCtx, initCancel := context.WithTimeout(context.Background(), 15*time.Second)
_, err = conn.Exec(initCtx, `
CREATE TABLE IF NOT EXISTS public.t_deploy_migrations (
filename   VARCHAR(255) PRIMARY KEY,
sha256     VARCHAR(64) NOT NULL,
applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`)
initCancel()
if err != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Gagal membuat t_deploy_migrations: %v\n", err)
os.Exit(1)
}

// 2. Selalu jalankan prod_sync_critical.sql (100% idempoten)
critPath := filepath.Join(*migDir, "prod_sync_critical.sql")
if raw, readErr := os.ReadFile(critPath); readErr == nil && strings.TrimSpace(string(raw)) != "" {
cCtx, cCancel := context.WithTimeout(context.Background(), 60*time.Second)
_, execErr := conn.Exec(cCtx, string(raw))
cCancel()
if execErr != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] prod_sync_critical.sql gagal: %v\n", execErr)
os.Exit(1)
}
fmt.Println("      -> [SYNC OK] prod_sync_critical.sql")
}

// 3. Jalankan file *.up.sql berurutan (>= min-version) jika belum tercatat di t_deploy_migrations
entries, err := os.ReadDir(*migDir)
if err != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Gagal membaca folder %s: %v\n", *migDir, err)
os.Exit(1)
}

numRx := regexp.MustCompile(`^(\d+)`)
var files []string
for _, e := range entries {
if e.IsDir() {
continue
}
name := e.Name()
if !strings.HasSuffix(name, ".up.sql") {
continue
}
if m := numRx.FindStringSubmatch(name); len(m) == 2 {
if n, convErr := strconv.Atoi(m[1]); convErr == nil && n < *minVer {
continue
}
}
files = append(files, name)
}
sort.Strings(files)

appliedCount := 0
skippedCount := 0
for _, name := range files {
fullPath := filepath.Join(*migDir, name)
raw, rErr := os.ReadFile(fullPath)
if rErr != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Gagal baca %s: %v\n", name, rErr)
os.Exit(1)
}
sumBytes := sha256.Sum256(raw)
sumHex := hex.EncodeToString(sumBytes[:])

var existingSum string
qCtx, qCancel := context.WithTimeout(context.Background(), 10*time.Second)
qErr := conn.QueryRow(qCtx, `SELECT sha256 FROM public.t_deploy_migrations WHERE filename = $1`, name).Scan(&existingSum)
qCancel()
if qErr == nil && existingSum == sumHex {
skippedCount++
continue
}

eCtx, eCancel := context.WithTimeout(context.Background(), 90*time.Second)
_, execErr := conn.Exec(eCtx, string(raw))
eCancel()
if execErr != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Migrasi %s gagal: %v\n", name, execErr)
os.Exit(1)
}

rCtx, rCancel := context.WithTimeout(context.Background(), 10*time.Second)
_, recErr := conn.Exec(rCtx, `
INSERT INTO public.t_deploy_migrations (filename, sha256, applied_at)
VALUES ($1, $2, NOW())
ON CONFLICT (filename) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW()
`, name, sumHex)
rCancel()
if recErr != nil {
fmt.Fprintf(os.Stderr, "[MIGRATE ERROR] Gagal mencatat status %s: %v\n", name, recErr)
os.Exit(1)
}
appliedCount++
fmt.Printf("      -> [APPLIED] %s\n", name)
}

fmt.Printf("[MIGRATE OK] Selesai: %d diterapkan baru, %d dilewati (sudah sinkron).\n", appliedCount, skippedCount)
}