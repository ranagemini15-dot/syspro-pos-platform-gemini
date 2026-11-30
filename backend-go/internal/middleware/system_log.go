package middleware

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

const AppBuildVersion = "syspro-pos-2.0"

// SystemLogWriter persists system log entries to PostgreSQL (public.t_system_log).
type SystemLogWriter interface {
	InsertSystemLog(ctx context.Context, in domain.SystemLogInsertInput) error
}

// AsyncSystemLogger writes operational, auth, error, panic, and slow-API events
// to public.t_system_log asynchronously via a buffered channel so POS checkout latency is never impacted.
type AsyncSystemLogger struct {
	writer   SystemLogWriter
	logger   *slog.Logger
	hostname string
	ch       chan domain.SystemLogInsertInput
	wg       sync.WaitGroup
	once     sync.Once
}

func NewAsyncSystemLogger(writer SystemLogWriter, logger *slog.Logger) *AsyncSystemLogger {
	if logger == nil {
		logger = slog.Default()
	}
	host, _ := os.Hostname()
	if strings.TrimSpace(host) == "" {
		host = "syspro-api-server"
	}

	al := &AsyncSystemLogger{
		writer:   writer,
		logger:   logger,
		hostname: host,
		ch:       make(chan domain.SystemLogInsertInput, 512),
	}

	if writer != nil {
		al.wg.Add(1)
		go al.runWorker()
	}
	return al
}

func (a *AsyncSystemLogger) runWorker() {
	defer a.wg.Done()
	for entry := range a.ch {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		if err := a.writer.InsertSystemLog(ctx, entry); err != nil {
			a.logger.Warn("failed to persist t_system_log entry", "error", err, "module", entry.ModuleName)
		}
		cancel()
	}
}

// Log enqueues an event non-blockingly into the async DB writer.
func (a *AsyncSystemLogger) Log(in domain.SystemLogInsertInput) {
	if a == nil || a.writer == nil {
		return
	}
	if strings.TrimSpace(in.MachineName) == "" {
		in.MachineName = a.hostname
	}
	if strings.TrimSpace(in.AppVersion) == "" {
		in.AppVersion = AppBuildVersion
	}
	select {
	case a.ch <- in:
	default:
		a.logger.Warn("system log buffer full, dropping entry", "module", in.ModuleName)
	}
}

// Close drains pending log writes cleanly during server shutdown.
func (a *AsyncSystemLogger) Close() {
	if a == nil || a.writer == nil {
		return
	}
	a.once.Do(func() {
		close(a.ch)
		a.wg.Wait()
	})
}

// RecoveryMiddleware catches any unhandled panic, records full stack_trace into public.t_system_log,
// and returns a clean 500 JSON error.
func (a *AsyncSystemLogger) RecoveryMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			if rec := recover(); rec != nil {
				stack := string(debug.Stack())
				user := "anonymous"
				if claims, ok := GetAuthClaims(c); ok && strings.TrimSpace(claims.UserName) != "" {
					user = claims.UserName
				}
				errMsg := fmt.Sprintf("PANIC %s %s: %v", c.Request.Method, c.Request.URL.Path, rec)
				a.logger.Error("recovered HTTP panic", "error", errMsg)

				// Write panics synchronously with short timeout so crash details are never lost
				if a != nil && a.writer != nil {
					ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
					_ = a.writer.InsertSystemLog(ctx, domain.SystemLogInsertInput{
						EventCategory: "CRITICAL",
						Username:      user,
						MachineName:   c.ClientIP(),
						ModuleName:    classifyModule(c.Request.URL.Path),
						Description:   fmt.Sprintf("Server panic saat memproses %s %s", c.Request.Method, c.Request.URL.Path),
						ErrorMessage:  errMsg,
						StackTrace:    stack,
						AppVersion:    AppBuildVersion,
					})
					cancel()
				}

				if !c.Writer.Written() {
					c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
						"success": false,
						"error": gin.H{
							"code":    "INTERNAL_PANIC",
							"message": "Terjadi kesalahan internal server (tercatat di System Log).",
						},
					})
				}
			}
		}()
		c.Next()
	}
}

// errorCaptureWriter captures up to 1024 bytes of response body ONLY when HTTP status >= 400.
type errorCaptureWriter struct {
	gin.ResponseWriter
	buf bytes.Buffer
}

func (w *errorCaptureWriter) Write(b []byte) (int, error) {
	if w.Status() >= 400 && w.buf.Len() < 1024 {
		remain := 1024 - w.buf.Len()
		if len(b) > remain {
			w.buf.Write(b[:remain])
		} else {
			w.buf.Write(b)
		}
	}
	return w.ResponseWriter.Write(b)
}

func (w *errorCaptureWriter) WriteString(s string) (int, error) {
	if w.Status() >= 400 && w.buf.Len() < 1024 {
		remain := 1024 - w.buf.Len()
		if len(s) > remain {
			w.buf.WriteString(s[:remain])
		} else {
			w.buf.WriteString(s)
		}
	}
	return w.ResponseWriter.WriteString(s)
}

// OperationAuditMiddleware automatically logs all operational mutations, auth/security events,
// HTTP 4xx/5xx errors, and slow GET queries (>800ms) into public.t_system_log.
func (a *AsyncSystemLogger) OperationAuditMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if a == nil || a.writer == nil {
			c.Next()
			return
		}
		method := c.Request.Method
		path := c.Request.URL.Path

		// Skip noise & self-referencing log viewer polls
		if method == http.MethodOptions ||
			path == "/api/v1/health" ||
			strings.HasPrefix(path, "/uploads/") ||
			strings.HasPrefix(path, "/ws/") ||
			(method == http.MethodGet && strings.HasPrefix(path, "/api/v1/backoffice/system-logs")) {
			c.Next()
			return
		}

		// High-frequency read-only POS endpoints: only log on error or slow response
		isHighFreqCalc := path == "/api/v1/pos/cart/reprice" ||
			path == "/api/v1/pos/qris/generate" ||
			path == "/api/v1/pos/events/check-session" ||
			path == "/api/v1/pos/client-log"

		cw := &errorCaptureWriter{ResponseWriter: c.Writer}
		c.Writer = cw

		start := time.Now()
		c.Next()
		latencyMs := time.Since(start).Milliseconds()
		status := c.Writer.Status()

		isMutation := method == http.MethodPost || method == http.MethodPut || method == http.MethodPatch || method == http.MethodDelete
		isAuthRoute := strings.HasPrefix(path, "/api/v1/auth/")
		isSlowGet := method == http.MethodGet && latencyMs >= 800

		shouldLog := status >= 500 ||
			status == http.StatusUnauthorized ||
			status == http.StatusForbidden ||
			(isMutation && !isHighFreqCalc) ||
			(isHighFreqCalc && status >= 400) ||
			(isAuthRoute && isMutation) ||
			isSlowGet

		if !shouldLog {
			return
		}

		username := "anonymous"
		if claims, ok := GetAuthClaims(c); ok && strings.TrimSpace(claims.UserName) != "" {
			username = claims.UserName
		}

		category := classifyCategory(method, path, status, isSlowGet)
		moduleName := classifyModule(path)

		desc := fmt.Sprintf("%s %s -> HTTP %d (%dms)", method, path, status, latencyMs)
		if rawQ := c.Request.URL.RawQuery; rawQ != "" && len(rawQ) <= 160 {
			desc = fmt.Sprintf("%s %s?%s -> HTTP %d (%dms)", method, path, rawQ, status, latencyMs)
		}

		errMsg := ""
		stackTrace := ""
		if status >= 400 {
			bodySnippet := strings.TrimSpace(cw.buf.String())
			if len(c.Errors) > 0 {
				errMsg = c.Errors.String()
			}
			if bodySnippet != "" {
				if errMsg != "" {
					errMsg += " | " + bodySnippet
				} else {
					errMsg = bodySnippet
				}
			}
			if errMsg == "" {
				errMsg = fmt.Sprintf("HTTP %d %s", status, http.StatusText(status))
			}
			stackTrace = fmt.Sprintf("Method: %s\nPath: %s\nStatus: %d\nLatency: %dms\nClientIP: %s\nUserAgent: %s",
				method, path, status, latencyMs, c.ClientIP(), c.Request.UserAgent())
		} else if isSlowGet {
			errMsg = fmt.Sprintf("Slow API response: %dms (>= 800ms threshold)", latencyMs)
		}

		a.Log(domain.SystemLogInsertInput{
			EventCategory: category,
			Username:      username,
			MachineName:   c.ClientIP(),
			ModuleName:    moduleName,
			Description:   desc,
			ErrorMessage:  errMsg,
			StackTrace:    stackTrace,
			AppVersion:    AppBuildVersion,
		})
	}
}

func classifyCategory(method, path string, status int, isSlowGet bool) string {
	switch {
	case status >= 500:
		return "ERROR"
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return "SECURITY"
	case strings.HasPrefix(path, "/api/v1/auth/"):
		if status >= 400 {
			return "SECURITY"
		}
		return "AUTH"
	case status >= 400:
		return "WARNING"
	case isSlowGet:
		return "SLOW_API"
	case strings.Contains(path, "/transactions"):
		return "TRANSACTION"
	case strings.Contains(path, "/session"):
		return "SESSION"
	case strings.Contains(path, "/stock") || strings.Contains(path, "/purchases") || strings.Contains(path, "/returns") || strings.Contains(path, "/paket"):
		return "INVENTORY"
	case strings.Contains(path, "/promo") || strings.Contains(path, "/events"):
		return "PROMO"
	case strings.Contains(path, "/cfd") || strings.Contains(path, "/display/") || strings.Contains(path, "/broadcasts"):
		return "CFD"
	case strings.Contains(path, "/settings") || strings.Contains(path, "/hardware") || strings.Contains(path, "/terminals") || strings.Contains(path, "/communication") || strings.Contains(path, "/change-password"):
		return "SETTINGS"
	case strings.Contains(path, "/users") || strings.Contains(path, "/roles") || strings.Contains(path, "/menus"):
		return "SECURITY"
	case method == http.MethodPost || method == http.MethodPut || method == http.MethodPatch || method == http.MethodDelete:
		return "MASTER"
	default:
		return "INFO"
	}
}

func classifyModule(path string) string {
	switch {
	case strings.HasPrefix(path, "/api/v1/auth/"):
		return "Autentikasi & Login (frmLogin)"
	case strings.Contains(path, "/transactions"):
		return "Transaksi Kasir (frmPenjualanPameran)"
	case strings.Contains(path, "/session"):
		return "Sesi & Arus Kas Shift"
	case strings.Contains(path, "/products"):
		return "Master Produk (frmProduk)"
	case strings.Contains(path, "/customers"):
		return "Master Pelanggan & Member"
	case strings.Contains(path, "/promo") || strings.Contains(path, "/events"):
		return "Promosi & Event"
	case strings.Contains(path, "/stock") || strings.Contains(path, "/purchases") || strings.Contains(path, "/returns") || strings.Contains(path, "/paket"):
		return "Inventory, Pembelian & Retur"
	case strings.Contains(path, "/cfd") || strings.Contains(path, "/display/") || strings.Contains(path, "/broadcasts"):
		return "Customer Display & Signage (frmSettingCFD)"
	case strings.Contains(path, "/hardware"):
		return "Printer & Hardware (frmSettingHardware)"
	case strings.Contains(path, "/communication"):
		return "Komunikasi Email/WA/Telegram"
	case strings.Contains(path, "/pos-settings"):
		return "Kebijakan Kasir & Toko"
	case strings.Contains(path, "/terminals"):
		return "Master Terminal POS"
	case strings.Contains(path, "/users") || strings.Contains(path, "/roles"):
		return "User & Hak Akses RBAC"
	case strings.Contains(path, "/menus"):
		return "Manajemen Menu (frmMasterMenu)"
	case strings.Contains(path, "/reports") || strings.Contains(path, "/dashboard"):
		return "Dashboard & Laporan"
	case strings.Contains(path, "/system-logs"):
		return "System Log (frmSystemLog)"
	default:
		return "SYSPro API"
	}
}
