package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

// Display event types defined in Blueprint §5 (WS /ws/display/{terminal_id}).
const (
	DisplayEventConnected      = "CONNECTED"
	DisplayEventUpdateCart     = "UPDATE_CART"
	DisplayEventShowQRIS       = "SHOW_QRIS"
	DisplayEventHideQRIS       = "HIDE_QRIS"
	DisplayEventTxDone         = "TX_DONE"
	DisplayEventCloseDisplay   = "CLOSE_DISPLAY"
	DisplayEventRefreshSignage = "REFRESH_SIGNAGE"
)

// DisplayMessage is the JSON envelope sent over Customer Display WebSocket rooms.
type DisplayMessage struct {
	Type       string          `json:"type"`
	TerminalID string          `json:"terminal_id"`
	Payload    json.RawMessage `json:"payload,omitempty"`
	Timestamp  time.Time       `json:"timestamp"`
}

type wsClient struct {
	conn *websocket.Conn
	send chan []byte
}

// DisplayHub manages real-time WebSocket rooms keyed by terminal_id / outlet_code (Blueprint §2.A).
type DisplayHub struct {
	mu     sync.RWMutex
	rooms  map[string]map[*wsClient]struct{}
	logger *slog.Logger
}

func NewDisplayHub(logger *slog.Logger) *DisplayHub {
	if logger == nil {
		logger = slog.Default()
	}
	return &DisplayHub{
		rooms:  make(map[string]map[*wsClient]struct{}),
		logger: logger,
	}
}

func (h *DisplayHub) register(terminalID string, client *wsClient) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.rooms[terminalID]; !ok {
		h.rooms[terminalID] = make(map[*wsClient]struct{})
	}
	h.rooms[terminalID][client] = struct{}{}
}

func (h *DisplayHub) unregister(terminalID string, client *wsClient) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if clients, ok := h.rooms[terminalID]; ok {
		if _, exists := clients[client]; exists {
			delete(clients, client)
			close(client.send)
		}
		if len(clients) == 0 {
			delete(h.rooms, terminalID)
		}
	}
}

// Broadcast publishes a DisplayMessage to all connected customer display clients in terminalID's room.
func (h *DisplayHub) Broadcast(terminalID, eventType string, payload any) error {
	if h.RoomClientCount(terminalID) == 0 {
		return nil
	}

	var rawPayload json.RawMessage
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		rawPayload = b
	}

	msg := DisplayMessage{
		Type:       eventType,
		TerminalID: terminalID,
		Payload:    rawPayload,
		Timestamp:  time.Now(),
	}
	encoded, err := json.Marshal(msg)
	if err != nil {
		return err
	}

	h.mu.RLock()
	clients := h.rooms[terminalID]
	for client := range clients {
		select {
		case client.send <- encoded:
		default:
			// Drop message for slow consumer to avoid blocking POS operations.
		}
	}
	h.mu.RUnlock()
	return nil
}

// RoomClientCount returns the number of active subscribers for a terminal room.
func (h *DisplayHub) RoomClientCount(terminalID string) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.rooms[terminalID])
}

// SendCommand handles POST /api/v1/pos/display/:terminal_id/command (e.g. CLOSE_DISPLAY or REFRESH_SIGNAGE).
func (h *DisplayWSHandler) SendCommand(c *gin.Context) {
	terminalID := strings.TrimSpace(c.Param("terminal_id"))
	if terminalID == "" {
		respondError(c, http.StatusBadRequest, "INVALID_TERMINAL", "terminal_id wajib diisi")
		return
	}
	var req struct {
		Command string `json:"command" binding:"required"`
		Payload any    `json:"payload,omitempty"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	cmd := strings.ToUpper(strings.TrimSpace(req.Command))
	switch cmd {
	case DisplayEventCloseDisplay, DisplayEventRefreshSignage:
	default:
		respondError(c, http.StatusBadRequest, "INVALID_COMMAND", "Perintah display tidak dikenali")
		return
	}
	if err := h.hub.Broadcast(terminalID, cmd, req.Payload); err != nil {
		respondError(c, http.StatusInternalServerError, "BROADCAST_FAILED", err.Error())
		return
	}
	respondOK(c, gin.H{
		"terminal_id": terminalID,
		"command":     cmd,
		"clients":     h.hub.RoomClientCount(terminalID),
	})
}

// DisplayWSHandler upgrades HTTP connections to WebSocket for /ws/display/:terminal_id.
type DisplayWSHandler struct {
	hub      *DisplayHub
	upgrader websocket.Upgrader
	logger   *slog.Logger
}

func NewDisplayWSHandler(hub *DisplayHub, allowedOrigins []string, logger *slog.Logger) *DisplayWSHandler {
	if hub == nil {
		hub = NewDisplayHub(logger)
	}
	if logger == nil {
		logger = slog.Default()
	}

	allowAll := false
	originSet := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		trimmed := strings.TrimSpace(o)
		if trimmed == "*" {
			allowAll = true
			break
		}
		if trimmed != "" {
			originSet[trimmed] = struct{}{}
		}
	}

	return &DisplayWSHandler{
		hub:    hub,
		logger: logger,
		upgrader: websocket.Upgrader{
			ReadBufferSize:  1024,
			WriteBufferSize: 4096,
			CheckOrigin: func(r *http.Request) bool {
				if allowAll {
					return true
				}
				origin := r.Header.Get("Origin")
				if origin == "" {
					return true
				}
				if _, ok := originSet[origin]; ok {
					return true
				}
				// Same-origin (mis. akses via LAN IP / domain tunnel melalui proxy Vite): Origin host == Host request
				if u, err := url.Parse(origin); err == nil && strings.EqualFold(u.Host, r.Host) {
					return true
				}
				return false
			},
		},
	}
}

func (h *DisplayWSHandler) ServeWS(c *gin.Context) {
	terminalID := strings.TrimSpace(c.Param("terminal_id"))
	if terminalID == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "terminal_id is required")
		return
	}

	conn, err := h.upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		h.logger.Warn("websocket upgrade failed", "terminal_id", terminalID, "error", err)
		return
	}

	client := &wsClient{
		conn: conn,
		send: make(chan []byte, 32),
	}
	h.hub.register(terminalID, client)

	// Send initial handshake confirmation to the display client.
	if hello, err := json.Marshal(DisplayMessage{
		Type:       DisplayEventConnected,
		TerminalID: terminalID,
		Timestamp:  time.Now(),
	}); err == nil {
		client.send <- hello
	}

	go h.writePump(client)
	h.readPump(terminalID, client)
}

func (h *DisplayWSHandler) readPump(terminalID string, client *wsClient) {
	defer func() {
		h.hub.unregister(terminalID, client)
		_ = client.conn.Close()
	}()

	client.conn.SetReadLimit(64 * 1024)
	_ = client.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	client.conn.SetPongHandler(func(string) error {
		return client.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	})

	for {
		_, _, err := client.conn.ReadMessage()
		if err != nil {
			break
		}
	}
}

func (h *DisplayWSHandler) writePump(client *wsClient) {
	ticker := time.NewTicker(30 * time.Second)
	defer func() {
		ticker.Stop()
		_ = client.conn.Close()
	}()

	for {
		select {
		case msg, ok := <-client.send:
			_ = client.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = client.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := client.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = client.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := client.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
