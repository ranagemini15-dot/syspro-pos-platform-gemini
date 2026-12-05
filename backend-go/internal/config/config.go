package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const (
	DefaultDevDBName  = "db_syaamil_store_20240307_dev"
	DefaultProdDBName = "db_syaamil_store_20240307_comp"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	AppEnv             string
	AppPort            string
	CORSAllowedOrigins []string
	UploadDir          string

	DBURL                string
	DBHost               string
	DBPort               string
	DBUser               string
	DBPassword           string
	DBName               string
	DBNameDev            string
	DBNameProd           string
	DBSSLMode            string
	DBMaxConns           int32
	DBMinConns           int32
	DBMaxConnLifetimeMin int

	JWTSecret             string
	JWTExpiryHours        int
	JWTRefreshExpiryHours int

	QRISDefaultMerchantName string
	QRISDefaultCurrencyCode string
}

// Load reads .env (and optional .env.<APP_ENV>) and parses required environment variables.
func Load() (*Config, error) {
	rawPreEnv := strings.TrimSpace(os.Getenv("APP_ENV"))
	if rawPreEnv != "" {
		preEnv := normalizeAppEnv(rawPreEnv)
		_ = godotenv.Load(".env." + preEnv)
		_ = godotenv.Load("backend-go/.env." + preEnv)
	}

	// Load .env if present; ignore missing file in container/production setups.
	if err := godotenv.Load(".env"); err != nil {
		_ = godotenv.Load("backend-go/.env")
	}

	// If APP_ENV was defined inside .env, also load .env.<APP_ENV> for remaining unset keys.
	if rawPreEnv == "" {
		postEnv := normalizeAppEnv(getEnv("APP_ENV", "development"))
		_ = godotenv.Load(".env." + postEnv)
		_ = godotenv.Load("backend-go/.env." + postEnv)
	}

	appEnv := normalizeAppEnv(getEnv("APP_ENV", "development"))

	port := getEnv("APP_PORT", "")
	if port == "" {
		port = getEnv("PORT", "8080")
	}

	dbNameDev := getEnv("DB_NAME_DEV", DefaultDevDBName)
	dbNameProd := getEnv("DB_NAME_PROD", DefaultProdDBName)
	resolvedDBName := resolveDatabaseName(appEnv, getEnv("DB_NAME", ""), dbNameDev, dbNameProd)

	cfg := &Config{
		AppEnv:                  appEnv,
		AppPort:                 port,
		CORSAllowedOrigins:      splitAndTrim(getEnv("CORS_ALLOWED_ORIGINS", "*")),
		UploadDir:               getEnv("UPLOAD_DIR", "./uploads"),
		DBURL:                   strings.TrimSpace(os.Getenv("DB_URL")),
		DBHost:                  getEnv("DB_HOST", "127.0.0.1"),
		DBPort:                  getEnv("DB_PORT", "5432"),
		DBUser:                  getEnv("DB_USER", "postgres"),
		DBPassword:              os.Getenv("DB_PASSWORD"),
		DBName:                  resolvedDBName,
		DBNameDev:               dbNameDev,
		DBNameProd:              dbNameProd,
		DBSSLMode:               getEnv("DB_SSLMODE", "disable"),
		DBMaxConns:              int32(getEnvInt("DB_MAX_CONNS", 20)),
		DBMinConns:              int32(getEnvInt("DB_MIN_CONNS", 2)),
		DBMaxConnLifetimeMin:    getEnvInt("DB_MAX_CONN_LIFETIME_MIN", 30),
		JWTSecret:               os.Getenv("JWT_SECRET"),
		JWTExpiryHours:          getEnvInt("JWT_EXPIRY_HOURS", 12),
		JWTRefreshExpiryHours:   getEnvInt("JWT_REFRESH_EXPIRY_HOURS", 168),
		QRISDefaultMerchantName: getEnv("QRIS_DEFAULT_MERCHANT_NAME", "SYSPRO POS"),
		QRISDefaultCurrencyCode: getEnv("QRIS_DEFAULT_CURRENCY_CODE", "360"),
	}

	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

// IsProduction reports whether the application is running in production mode.
func (c *Config) IsProduction() bool {
	return normalizeAppEnv(c.AppEnv) == "production"
}

// IsDevelopment reports whether the application is running in development mode.
func (c *Config) IsDevelopment() bool {
	return !c.IsProduction()
}

func normalizeAppEnv(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "prod", "production":
		return "production"
	case "", "dev", "development":
		return "development"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

func resolveDatabaseName(appEnv, explicitDB, devDB, prodDB string) string {
	if strings.TrimSpace(devDB) == "" {
		devDB = DefaultDevDBName
	}
	if strings.TrimSpace(prodDB) == "" {
		prodDB = DefaultProdDBName
	}

	db := strings.TrimSpace(explicitDB)
	if normalizeAppEnv(appEnv) == "production" {
		if db == "" || strings.EqualFold(db, devDB) || strings.EqualFold(db, "db_syaamil_store_20240308_20260520_new") {
			return prodDB
		}
		return db
	}

	if db == "" || strings.EqualFold(db, prodDB) {
		return devDB
	}
	return db
}

// Validate checks mandatory configuration fields.
func (c *Config) Validate() error {
	var missing []string
	if c.DBURL == "" {
		if strings.TrimSpace(c.DBHost) == "" {
			missing = append(missing, "DB_HOST")
		}
		if strings.TrimSpace(c.DBUser) == "" {
			missing = append(missing, "DB_USER")
		}
		if strings.TrimSpace(c.DBName) == "" {
			missing = append(missing, "DB_NAME")
		}
	}
	if strings.TrimSpace(c.JWTSecret) == "" {
		missing = append(missing, "JWT_SECRET")
	}
	if len(missing) > 0 {
		return fmt.Errorf("missing required environment variables: %s", strings.Join(missing, ", "))
	}
	if c.JWTExpiryHours <= 0 {
		return fmt.Errorf("JWT_EXPIRY_HOURS must be greater than 0")
	}
	if c.JWTRefreshExpiryHours <= 0 {
		return fmt.Errorf("JWT_REFRESH_EXPIRY_HOURS must be greater than 0")
	}
	return nil
}

// DatabaseURL returns DB_URL when explicitly set, or constructs a PostgreSQL URI from DB_* fields.
func (c *Config) DatabaseURL() string {
	if c.DBURL != "" {
		return c.DBURL
	}
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(c.DBUser, c.DBPassword),
		Host:   fmt.Sprintf("%s:%s", c.DBHost, c.DBPort),
		Path:   c.DBName,
	}
	q := u.Query()
	q.Set("sslmode", c.DBSSLMode)
	u.RawQuery = q.Encode()
	return u.String()
}

// JWTExpiry returns the access token lifetime duration.
func (c *Config) JWTExpiry() time.Duration {
	return time.Duration(c.JWTExpiryHours) * time.Hour
}

// JWTRefreshExpiry returns the refresh token lifetime duration.
func (c *Config) JWTRefreshExpiry() time.Duration {
	return time.Duration(c.JWTRefreshExpiryHours) * time.Hour
}

func getEnv(key, fallback string) string {
	if val, ok := os.LookupEnv(key); ok && strings.TrimSpace(val) != "" {
		return strings.TrimSpace(val)
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	raw, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil {
		return fallback
	}
	return v
}

func splitAndTrim(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return []string{"*"}
	}
	return out
}

// package config

// import (
// "fmt"
// "net/url"
// "os"
// "strconv"
// "strings"
// "time"

// "github.com/joho/godotenv"
// )

// const (
// DefaultDevDBName  = "db_syaamil_store_20240307_dev"
// DefaultProdDBName = "db_syaamil_store_20240307_comp"
// )

// // Config holds all runtime configuration loaded from environment variables.
// type Config struct {
// AppEnv             string
// AppPort            string
// CORSAllowedOrigins []string

// DBURL                string
// DBHost               string
// DBPort               string
// DBUser               string
// DBPassword           string
// DBName               string
// DBNameDev            string
// DBNameProd           string
// DBSSLMode            string
// DBMaxConns           int32
// DBMinConns           int32
// DBMaxConnLifetimeMin int

// JWTSecret             string
// JWTExpiryHours        int
// JWTRefreshExpiryHours int

// QRISDefaultMerchantName string
// QRISDefaultCurrencyCode string
// }

// // Load reads .env (and optional .env.<APP_ENV>) and parses required environment variables.
// func Load() (*Config, error) {
// preEnv := normalizeAppEnv(os.Getenv("APP_ENV"))
// if strings.TrimSpace(os.Getenv("APP_ENV")) != "" {
// _ = godotenv.Load(".env." + preEnv)
// _ = godotenv.Load("backend-go/.env." + preEnv)
// }

// // Load .env if present; ignore missing file in container/production setups.
// if err := godotenv.Load(".env"); err != nil {
// _ = godotenv.Load("backend-go/.env")
// }

// appEnv := normalizeAppEnv(getEnv("APP_ENV", "development"))

// port := getEnv("APP_PORT", "")
// if port == "" {
// port = getEnv("PORT", "8080")
// }

// dbNameDev := getEnv("DB_NAME_DEV", DefaultDevDBName)
// dbNameProd := getEnv("DB_NAME_PROD", DefaultProdDBName)
// resolvedDBName := resolveDatabaseName(appEnv, getEnv("DB_NAME", ""), dbNameDev, dbNameProd)

// cfg := &Config{
// AppEnv:                  appEnv,
// AppPort:                 port,
// CORSAllowedOrigins:      splitAndTrim(getEnv("CORS_ALLOWED_ORIGINS", "*")),
// DBURL:                   strings.TrimSpace(os.Getenv("DB_URL")),
// DBHost:                  getEnv("DB_HOST", "127.0.0.1"),
// DBPort:                  getEnv("DB_PORT", "5432"),
// DBUser:                  getEnv("DB_USER", "postgres"),
// DBPassword:              os.Getenv("DB_PASSWORD"),
// DBName:                  resolvedDBName,
// DBNameDev:               dbNameDev,
// DBNameProd:              dbNameProd,
// DBSSLMode:               getEnv("DB_SSLMODE", "disable"),
// DBMaxConns:              int32(getEnvInt("DB_MAX_CONNS", 20)),
// DBMinConns:              int32(getEnvInt("DB_MIN_CONNS", 2)),
// DBMaxConnLifetimeMin:    getEnvInt("DB_MAX_CONN_LIFETIME_MIN", 30),
// JWTSecret:               os.Getenv("JWT_SECRET"),
// JWTExpiryHours:          getEnvInt("JWT_EXPIRY_HOURS", 12),
// JWTRefreshExpiryHours:   getEnvInt("JWT_REFRESH_EXPIRY_HOURS", 168),
// QRISDefaultMerchantName: getEnv("QRIS_DEFAULT_MERCHANT_NAME", "SYSPRO POS"),
// QRISDefaultCurrencyCode: getEnv("QRIS_DEFAULT_CURRENCY_CODE", "360"),
// }

// if err := cfg.Validate(); err != nil {
// return nil, err
// }
// return cfg, nil
// }

// // IsProduction reports whether the application is running in production mode.
// func (c *Config) IsProduction() bool {
// return normalizeAppEnv(c.AppEnv) == "production"
// }

// // IsDevelopment reports whether the application is running in development mode.
// func (c *Config) IsDevelopment() bool {
// return !c.IsProduction()
// }

// func normalizeAppEnv(raw string) string {
// switch strings.ToLower(strings.TrimSpace(raw)) {
// case "prod", "production":
// return "production"
// case "", "dev", "development":
// return "development"
// default:
// return strings.ToLower(strings.TrimSpace(raw))
// }
// }

// func resolveDatabaseName(appEnv, explicitDB, devDB, prodDB string) string {
// if strings.TrimSpace(devDB) == "" {
// devDB = DefaultDevDBName
// }
// if strings.TrimSpace(prodDB) == "" {
// prodDB = DefaultProdDBName
// }

// db := strings.TrimSpace(explicitDB)
// if normalizeAppEnv(appEnv) == "production" {
// if db == "" || strings.EqualFold(db, devDB) || strings.EqualFold(db, "db_syaamil_store_20240308_20260520_new") {
// return prodDB
// }
// return db
// }

// if db == "" || strings.EqualFold(db, prodDB) {
// return devDB
// }
// return db
// }

// // Validate checks mandatory configuration fields.
// func (c *Config) Validate() error {
// var missing []string
// if c.DBURL == "" {
// if strings.TrimSpace(c.DBHost) == "" {
// missing = append(missing, "DB_HOST")
// }
// if strings.TrimSpace(c.DBUser) == "" {
// missing = append(missing, "DB_USER")
// }
// if strings.TrimSpace(c.DBName) == "" {
// missing = append(missing, "DB_NAME")
// }
// }
// if strings.TrimSpace(c.JWTSecret) == "" {
// missing = append(missing, "JWT_SECRET")
// }
// if len(missing) > 0 {
// return fmt.Errorf("missing required environment variables: %s", strings.Join(missing, ", "))
// }
// if c.JWTExpiryHours <= 0 {
// return fmt.Errorf("JWT_EXPIRY_HOURS must be greater than 0")
// }
// if c.JWTRefreshExpiryHours <= 0 {
// return fmt.Errorf("JWT_REFRESH_EXPIRY_HOURS must be greater than 0")
// }
// return nil
// }

// // DatabaseURL returns DB_URL when explicitly set, or constructs a PostgreSQL URI from DB_* fields.
// func (c *Config) DatabaseURL() string {
// if c.DBURL != "" {
// return c.DBURL
// }
// u := &url.URL{
// Scheme: "postgres",
// User:   url.UserPassword(c.DBUser, c.DBPassword),
// Host:   fmt.Sprintf("%s:%s", c.DBHost, c.DBPort),
// Path:   c.DBName,
// }
// q := u.Query()
// q.Set("sslmode", c.DBSSLMode)
// u.RawQuery = q.Encode()
// return u.String()
// }

// // JWTExpiry returns the access token lifetime duration.
// func (c *Config) JWTExpiry() time.Duration {
// return time.Duration(c.JWTExpiryHours) * time.Hour
// }

// // JWTRefreshExpiry returns the refresh token lifetime duration.
// func (c *Config) JWTRefreshExpiry() time.Duration {
// return time.Duration(c.JWTRefreshExpiryHours) * time.Hour
// }

// func getEnv(key, fallback string) string {
// if val, ok := os.LookupEnv(key); ok && strings.TrimSpace(val) != "" {
// return strings.TrimSpace(val)
// }
// return fallback
// }

// func getEnvInt(key string, fallback int) int {
// raw, ok := os.LookupEnv(key)
// if !ok || strings.TrimSpace(raw) == "" {
// return fallback
// }
// v, err := strconv.Atoi(strings.TrimSpace(raw))
// if err != nil {
// return fallback
// }
// return v
// }

// func splitAndTrim(raw string) []string {
// parts := strings.Split(raw, ",")
// out := make([]string, 0, len(parts))
// for _, p := range parts {
// trimmed := strings.TrimSpace(p)
// if trimmed != "" {
// out = append(out, trimmed)
// }
// }
// if len(out) == 0 {
// return []string{"*"}
// }
// return out
// }
