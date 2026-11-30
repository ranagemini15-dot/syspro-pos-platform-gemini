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

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	AppEnv             string
	AppPort            string
	CORSAllowedOrigins []string

	DBURL                string
	DBHost               string
	DBPort               string
	DBUser               string
	DBPassword           string
	DBName               string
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

// Load reads .env (or backend-go/.env when launched from repo root) and parses required environment variables.
func Load() (*Config, error) {
	// Load .env if present; ignore missing file in container/production setups.
	if err := godotenv.Load(".env"); err != nil {
		_ = godotenv.Load("backend-go/.env")
	}

	port := getEnv("APP_PORT", "")
	if port == "" {
		port = getEnv("PORT", "8080")
	}

	cfg := &Config{
		AppEnv:                  getEnv("APP_ENV", "development"),
		AppPort:                 port,
		CORSAllowedOrigins:      splitAndTrim(getEnv("CORS_ALLOWED_ORIGINS", "*")),
		DBURL:                   strings.TrimSpace(os.Getenv("DB_URL")),
		DBHost:                  getEnv("DB_HOST", "127.0.0.1"),
		DBPort:                  getEnv("DB_PORT", "5432"),
		DBUser:                  getEnv("DB_USER", "postgres"),
		DBPassword:              os.Getenv("DB_PASSWORD"),
		DBName:                  getEnv("DB_NAME", "syspro_pos"),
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
