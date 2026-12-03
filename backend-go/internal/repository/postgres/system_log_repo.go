package postgres

import (
	"context"
	"fmt"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// InsertSystemLog persists an operational, auth, performance, or error event into public.t_system_log.
func (r *BackofficeRepository) InsertSystemLog(ctx context.Context, in domain.SystemLogInsertInput) error {
	cat := strings.ToUpper(strings.TrimSpace(in.EventCategory))
	if cat == "" {
		cat = "INFO"
	}
	user := strings.TrimSpace(in.Username)
	if user == "" {
		user = "system"
	}
	machine := strings.TrimSpace(in.MachineName)
	if machine == "" {
		machine = "backend-go"
	}
	mod := strings.TrimSpace(in.ModuleName)
	if mod == "" {
		mod = "SYSPro API"
	}
	ver := strings.TrimSpace(in.AppVersion)
	if ver == "" {
		ver = "syspro-pos-2.0"
	}

	_, err := r.pool.Exec(ctx, `
		WITH next_id AS (
			SELECT nextval('public.t_system_log_id_seq') AS v
		)
		INSERT INTO public.t_system_log (
			log_id, id, log_time, created_at,
			event_category, reference_id, event_description,
			username, machine_name, module_name,
			error_message, stack_trace, app_version
		)
		SELECT
			v, v, NOW(), NOW(),
			$1, $2, NULLIF($3, ''),
			$4, $5, $6,
			NULLIF($7, ''), NULLIF($8, ''), $9
		FROM next_id
	`,
		clampUTF8(cat, 50),
		in.ReferenceID,
		strings.TrimSpace(in.Description),
		clampUTF8(user, 50),
		clampUTF8(machine, 100),
		clampUTF8(mod, 100),
		strings.TrimSpace(in.ErrorMessage),
		strings.TrimSpace(in.StackTrace),
		clampUTF8(ver, 50),
	)
	if err != nil {
		return fmt.Errorf("insert t_system_log: %w", err)
	}
	return nil
}

// ListSystemLogsFiltered ports & elevates frmSystemLog.vb with date-range, category, module,
// full-text search, stack-trace inspection, and live PostgreSQL diagnostics.
func (r *BackofficeRepository) ListSystemLogsFiltered(ctx context.Context, f domain.SystemLogFilter) (*domain.SystemLogListResult, error) {
	limit := f.Limit
	if limit <= 0 || limit > 1000 {
		limit = 250
	}

	conds := make([]string, 0, 5)
	args := make([]any, 0, 6)
	argIdx := 1

	if sd := strings.TrimSpace(f.StartDate); sd != "" {
		conds = append(conds, fmt.Sprintf("COALESCE(log_time, created_at)::date >= $%d::date", argIdx))
		args = append(args, sd)
		argIdx++
	}
	if ed := strings.TrimSpace(f.EndDate); ed != "" {
		conds = append(conds, fmt.Sprintf("COALESCE(log_time, created_at)::date <= $%d::date", argIdx))
		args = append(args, ed)
		argIdx++
	}
	if cat := strings.ToUpper(strings.TrimSpace(f.Category)); cat != "" && cat != "ALL" {
		if cat == "ERRORS_ALL" {
			conds = append(conds, "(UPPER(COALESCE(event_category, '')) IN ('ERROR', 'CRITICAL', 'CLIENT_ERROR') OR COALESCE(BTRIM(error_message), '') <> '')")
		} else {
			conds = append(conds, fmt.Sprintf("UPPER(COALESCE(event_category, '')) = $%d", argIdx))
			args = append(args, cat)
			argIdx++
		}
	}
	if mod := strings.TrimSpace(f.Module); mod != "" {
		conds = append(conds, fmt.Sprintf("LOWER(COALESCE(module_name, '')) LIKE $%d", argIdx))
		args = append(args, "%"+strings.ToLower(mod)+"%")
		argIdx++
	}
	if q := strings.TrimSpace(f.Search); q != "" {
		like := "%" + strings.ToLower(q) + "%"
		conds = append(conds, fmt.Sprintf(`(
			LOWER(COALESCE(username, '')) LIKE $%d OR
			LOWER(COALESCE(module_name, '')) LIKE $%d OR
			LOWER(COALESCE(machine_name, '')) LIKE $%d OR
			LOWER(COALESCE(event_category, '')) LIKE $%d OR
			LOWER(COALESCE(event_description, '')) LIKE $%d OR
			LOWER(COALESCE(error_message, '')) LIKE $%d OR
			LOWER(COALESCE(stack_trace, '')) LIKE $%d
		)`, argIdx, argIdx, argIdx, argIdx, argIdx, argIdx, argIdx))
		args = append(args, like)
		argIdx++
	}

	whereSQL := ""
	if len(conds) > 0 {
		whereSQL = "WHERE " + strings.Join(conds, " AND ")
	}

	queryArgs := append(append([]any{}, args...), limit)
	rows, err := r.pool.Query(ctx, fmt.Sprintf(`
		SELECT
			COALESCE(log_id, id, 0),
			COALESCE(TO_CHAR(COALESCE(log_time, created_at), 'YYYY-MM-DD HH24:MI:SS'), ''),
			COALESCE(username, ''),
			COALESCE(machine_name, ''),
			COALESCE(module_name, ''),
			COALESCE(event_category, 'INFO'),
			COALESCE(event_description, ''),
			COALESCE(error_message, ''),
			COALESCE(stack_trace, ''),
			COALESCE(app_version, ''),
			reference_id
		FROM public.t_system_log
		%s
		ORDER BY COALESCE(log_time, created_at) DESC NULLS LAST, COALESCE(log_id, id, 0) DESC
		LIMIT $%d
	`, whereSQL, argIdx), queryArgs...)
	if err != nil {
		return nil, fmt.Errorf("list t_system_log: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SystemLogRow, 0, 64)
	for rows.Next() {
		var row domain.SystemLogRow
		if err := rows.Scan(
			&row.LogID,
			&row.LogTime,
			&row.Username,
			&row.MachineName,
			&row.ModuleName,
			&row.EventCategory,
			&row.Description,
			&row.ErrorMessage,
			&row.StackTrace,
			&row.AppVersion,
			&row.ReferenceID,
		); err != nil {
			return nil, err
		}
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Build summary statistics for the active filter range + live PostgreSQL table diagnostics
	summary := domain.SystemLogSummary{
		Categories: make([]domain.SystemLogCategoryCount, 0),
	}

	_ = r.pool.QueryRow(ctx, fmt.Sprintf(`
		SELECT
			COUNT(*),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(event_category, '')) IN ('ERROR', 'CRITICAL', 'CLIENT_ERROR') OR COALESCE(BTRIM(error_message), '') <> ''),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(event_category, '')) IN ('WARNING', 'SLOW_API')),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(event_category, '')) IN ('TRANSACTION', 'SESSION', 'INVENTORY')),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(event_category, '')) IN ('AUTH', 'SECURITY'))
		FROM public.t_system_log
		%s
	`, whereSQL), args...).Scan(
		&summary.TotalInRange,
		&summary.ErrorCount,
		&summary.WarningCount,
		&summary.TransactionCount,
		&summary.AuthSecurityCount,
	)

	_ = r.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM public.t_system_log),
			pg_size_pretty(pg_total_relation_size('public.t_system_log')),
			(SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database()),
			(SELECT COUNT(*) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 't_system_log')
	`).Scan(
		&summary.TotalAllRows,
		&summary.TableSizePretty,
		&summary.DBActiveConnections,
		&summary.IndexesCount,
	)

	catRows, err := r.pool.Query(ctx, fmt.Sprintf(`
		SELECT COALESCE(NULLIF(UPPER(BTRIM(event_category)), ''), 'INFO') AS cat, COUNT(*)
		FROM public.t_system_log
		%s
		GROUP BY cat
		ORDER BY COUNT(*) DESC
	`, whereSQL), args...)
	if err == nil {
		for catRows.Next() {
			var cc domain.SystemLogCategoryCount
			if catRows.Scan(&cc.Category, &cc.Count) == nil {
				summary.Categories = append(summary.Categories, cc)
			}
		}
		catRows.Close()
	}

	return &domain.SystemLogListResult{
		Items:   items,
		Count:   len(items),
		Summary: summary,
	}, nil
}

// PurgeSystemLogs removes aged logs (or all logs when purgeAll=true, mirroring legacy frmSystemLog.btnClear_Click)
// and records a traceable SYSTEM retention event.
func (r *BackofficeRepository) PurgeSystemLogs(ctx context.Context, olderThanDays int, purgeAll bool, actor string) (int64, error) {
	var deleted int64
	if purgeAll {
		tag, err := r.pool.Exec(ctx, `DELETE FROM public.t_system_log`)
		if err != nil {
			return 0, fmt.Errorf("purge all t_system_log: %w", err)
		}
		deleted = tag.RowsAffected()
	} else {
		if olderThanDays < 1 {
			olderThanDays = 30
		}
		tag, err := r.pool.Exec(ctx, `
			DELETE FROM public.t_system_log
			WHERE COALESCE(log_time, created_at) < NOW() - ($1::int * INTERVAL '1 day')
		`, olderThanDays)
		if err != nil {
			return 0, fmt.Errorf("purge aged t_system_log: %w", err)
		}
		deleted = tag.RowsAffected()
	}

	// Record the purge operation itself so maintenance actions remain auditable
	desc := fmt.Sprintf("Pembersihan log lama (> %d hari): %d baris dihapus.", olderThanDays, deleted)
	if purgeAll {
		desc = fmt.Sprintf("Pembersihan penuh (Purge All) t_system_log: %d baris dihapus.", deleted)
	}
	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "SYSTEM",
		Username:      actor,
		MachineName:   "developer-console",
		ModuleName:    "System Log (frmSystemLog)",
		Description:   desc,
		AppVersion:    "syspro-pos-2.0",
	})
	return deleted, nil
}
