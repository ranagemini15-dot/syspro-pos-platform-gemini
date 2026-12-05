package postgres

import (
	"context"
	"strings"
)

// IsRequireShiftOpen checks the global pos.require_shift_open flag in public.t_app_config.
func (r *SessionRepository) IsRequireShiftOpen(ctx context.Context) bool {
	var raw string
	err := r.pool.QueryRow(ctx, `
SELECT COALESCE(config_value, '')
FROM public.t_app_config
WHERE config_key = 'pos.require_shift_open'
  AND COALESCE(is_active, true) = true
LIMIT 1
`).Scan(&raw)
	if err != nil {
		return false
	}
	return parseConfigBool(strings.TrimSpace(raw), false)
}
