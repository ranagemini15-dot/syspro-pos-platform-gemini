package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ERPWorkflowRepository manages t_erp_approval_matrix, t_erp_approval_request,
// t_erp_approval_log, t_erp_doc_link, and Customer/Vendor credit & tax profiles.
type ERPWorkflowRepository struct {
	pool *pgxpool.Pool
}

func NewERPWorkflowRepository(pool *pgxpool.Pool) *ERPWorkflowRepository {
	return &ERPWorkflowRepository{pool: pool}
}

func resolveERPTenantID(ctx context.Context) int64 {
	if id := domain.EffectiveTenantWriteID(ctx); id != nil && *id > 0 {
		return *id
	}
	return 1
}

func (r *ERPWorkflowRepository) ListApprovalRules(ctx context.Context, docType string, entityID *int64, onlyActive bool) ([]domain.ERPApprovalRule, error) {
	tenantID := resolveERPTenantID(ctx)
	conds := []string{"m.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2

	if v := strings.ToUpper(strings.TrimSpace(docType)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(m.doc_type) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if entityID != nil && *entityID > 0 {
		conds = append(conds, fmt.Sprintf("(m.entity_id IS NULL OR m.entity_id = $%d)", idx))
		args = append(args, *entityID)
		idx++
	}
	if onlyActive {
		conds = append(conds, "m.is_active = TRUE")
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			m.rule_id, m.tenant_id, m.entity_id, COALESCE(e.entity_name, ''),
			m.branch_id, COALESCE(b.branch_name, ''),
			m.doc_type, m.rule_name, m.step_order,
			m.min_amount::float8, m.max_amount::float8,
			m.approver_role_id, COALESCE(ur.role_name, ''),
			m.approver_user_id, COALESCE(u.user_name, ''),
			m.require_comment_on_reject, m.notify_whatsapp, m.is_active,
			COALESCE(m.created_by, ''), COALESCE(m.updated_by, ''),
			m.created_at, m.updated_at
		FROM public.t_erp_approval_matrix m
		LEFT JOIN public.t_org_entity e ON e.entity_id = m.entity_id
		LEFT JOIN public.t_org_branch b ON b.branch_id = m.branch_id
		LEFT JOIN public.t_user_role ur ON ur.role_id = m.approver_role_id
		LEFT JOIN public.t_user u ON u.user_id = m.approver_user_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY m.doc_type ASC, m.step_order ASC, m.min_amount ASC, m.rule_id ASC
	`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.ERPApprovalRule
	for rows.Next() {
		var item domain.ERPApprovalRule
		var maxAmt *float64
		var approverUID *int64
		if err := rows.Scan(
			&item.RuleID, &item.TenantID, &item.EntityID, &item.EntityName,
			&item.BranchID, &item.BranchName,
			&item.DocType, &item.RuleName, &item.StepOrder,
			&item.MinAmount, &maxAmt,
			&item.ApproverRoleID, &item.ApproverRoleName,
			&approverUID, &item.ApproverUserName,
			&item.RequireCommentOnReject, &item.NotifyWhatsApp, &item.IsActive,
			&item.CreatedBy, &item.UpdatedBy,
			&item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.MaxAmount = maxAmt
		item.ApproverUserID = approverUID
		out = append(out, item)
	}
	if out == nil {
		out = []domain.ERPApprovalRule{}
	}
	return out, rows.Err()
}

func (r *ERPWorkflowRepository) UpsertApprovalRule(ctx context.Context, in domain.ERPApprovalRuleUpsertInput, actor string) (*domain.ERPApprovalRule, error) {
	tenantID := resolveERPTenantID(ctx)
	var ruleID int64

	if in.RuleID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_erp_approval_matrix
			SET entity_id = $1,
				branch_id = $2,
				doc_type = $3,
				rule_name = $4,
				step_order = $5,
				min_amount = $6,
				max_amount = $7,
				approver_role_id = $8,
				approver_user_id = $9,
				require_comment_on_reject = $10,
				notify_whatsapp = $11,
				is_active = $12,
				updated_by = $13,
				updated_at = NOW()
			WHERE rule_id = $14 AND tenant_id = $15
			RETURNING rule_id
		`,
			in.EntityID, in.BranchID, in.DocType, in.RuleName, in.StepOrder,
			in.MinAmount, in.MaxAmount, in.ApproverRoleID, in.ApproverUserID,
			in.RequireCommentOnReject, in.NotifyWhatsApp, in.IsActive,
			actor, in.RuleID, tenantID,
		).Scan(&ruleID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		if err != nil {
			return nil, err
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_erp_approval_matrix (
				tenant_id, entity_id, branch_id, doc_type, rule_name, step_order,
				min_amount, max_amount, approver_role_id, approver_user_id,
				require_comment_on_reject, notify_whatsapp, is_active, created_by, updated_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14)
			RETURNING rule_id
		`,
			tenantID, in.EntityID, in.BranchID, in.DocType, in.RuleName, in.StepOrder,
			in.MinAmount, in.MaxAmount, in.ApproverRoleID, in.ApproverUserID,
			in.RequireCommentOnReject, in.NotifyWhatsApp, in.IsActive, actor,
		).Scan(&ruleID)
		if err != nil {
			return nil, err
		}
	}

	rules, err := r.ListApprovalRules(ctx, in.DocType, nil, false)
	if err != nil {
		return nil, err
	}
	for i := range rules {
		if rules[i].RuleID == ruleID {
			return &rules[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *ERPWorkflowRepository) DeleteApprovalRule(ctx context.Context, ruleID int64) error {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM public.t_erp_approval_matrix
		WHERE rule_id = $1 AND tenant_id = $2
	`, ruleID, tenantID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *ERPWorkflowRepository) CreateApprovalRequest(
	ctx context.Context,
	in domain.ERPApprovalSubmitInput,
	steps []domain.ERPApprovalRule,
	actor string,
	actorUserID *int64,
) (*domain.ERPApprovalRequest, error) {
	tenantID := resolveERPTenantID(ctx)
	var reqID int64

	totalSteps := len(steps)
	status := domain.ERPApprovalPending
	currentStep := 1
	initAction := domain.ERPActionSubmit
	initComment := strings.TrimSpace(in.Notes)
	if totalSteps == 0 {
		totalSteps = 1
		status = domain.ERPApprovalApproved
		initAction = domain.ERPActionAutoApprove
		if initComment == "" {
			initComment = "Tidak ada aturan approval yang cocok; disetujui otomatis."
		}
	}

	payloadBytes, _ := json.Marshal(in.Payload)
	if len(payloadBytes) == 0 || string(payloadBytes) == "null" {
		payloadBytes = []byte("{}")
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		reqNo, err := nextERPDocNo(ctx, tx, tenantID, "APR", "APR")
		if err != nil {
			return err
		}

		var completedAt any = nil
		if status == domain.ERPApprovalApproved {
			completedAt = "NOW"
		}
		if completedAt != nil {
			err = tx.QueryRow(ctx, `
				INSERT INTO public.t_erp_approval_request (
					request_no, tenant_id, entity_id, branch_id, outlet_id,
					doc_type, doc_id, doc_no, doc_title, doc_amount, currency_code,
					current_step, total_steps, status, requested_by, requested_by_user_id,
					completed_at, notes, payload_snapshot
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NULLIF($17,''),$18::jsonb)
				RETURNING request_id
			`,
				reqNo, tenantID, in.EntityID, in.BranchID, in.OutletID,
				in.DocType, in.DocID, in.DocNo, in.DocTitle, in.DocAmount, in.CurrencyCode,
				currentStep, totalSteps, status, actor, actorUserID,
				strings.TrimSpace(in.Notes), string(payloadBytes),
			).Scan(&reqID)
		} else {
			err = tx.QueryRow(ctx, `
				INSERT INTO public.t_erp_approval_request (
					request_no, tenant_id, entity_id, branch_id, outlet_id,
					doc_type, doc_id, doc_no, doc_title, doc_amount, currency_code,
					current_step, total_steps, status, requested_by, requested_by_user_id,
					notes, payload_snapshot
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NULLIF($17,''),$18::jsonb)
				RETURNING request_id
			`,
				reqNo, tenantID, in.EntityID, in.BranchID, in.OutletID,
				in.DocType, in.DocID, in.DocNo, in.DocTitle, in.DocAmount, in.CurrencyCode,
				currentStep, totalSteps, status, actor, actorUserID,
				strings.TrimSpace(in.Notes), string(payloadBytes),
			).Scan(&reqID)
		}
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO public.t_erp_approval_log (
				request_id, step_order, actor_user_id, actor_username, action, comment
			) VALUES ($1, 1, $2, $3, $4, NULLIF($5, ''))
		`, reqID, actorUserID, actor, initAction, initComment)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetApprovalRequest(ctx, reqID)
}

func (r *ERPWorkflowRepository) ListApprovalRequests(ctx context.Context, f domain.ERPApprovalListFilter) ([]domain.ERPApprovalRequest, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}

	conds := []string{"tenant_id = $1"}
	args := []any{tenantID}
	idx := 2

	if v := strings.ToUpper(strings.TrimSpace(f.DocType)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(doc_type) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(request_no ILIKE $%d OR doc_no ILIKE $%d OR doc_title ILIKE $%d OR requested_by ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			request_id, request_no, tenant_id, entity_id, branch_id, outlet_id,
			doc_type, doc_id, doc_no, doc_title, doc_amount::float8, currency_code,
			current_step, total_steps, status, requested_by, requested_by_user_id,
			requested_at, completed_at, COALESCE(notes, ''), updated_at
		FROM public.t_erp_approval_request
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, requested_at DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.ERPApprovalRequest
	for rows.Next() {
		var item domain.ERPApprovalRequest
		if err := rows.Scan(
			&item.RequestID, &item.RequestNo, &item.TenantID, &item.EntityID, &item.BranchID, &item.OutletID,
			&item.DocType, &item.DocID, &item.DocNo, &item.DocTitle, &item.DocAmount, &item.CurrencyCode,
			&item.CurrentStep, &item.TotalSteps, &item.Status, &item.RequestedBy, &item.RequestedByUserID,
			&item.RequestedAt, &item.CompletedAt, &item.Notes, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	if out == nil {
		out = []domain.ERPApprovalRequest{}
	}
	return out, rows.Err()
}

func (r *ERPWorkflowRepository) GetApprovalRequest(ctx context.Context, requestID int64) (*domain.ERPApprovalRequest, error) {
	tenantID := resolveERPTenantID(ctx)
	var item domain.ERPApprovalRequest
	err := r.pool.QueryRow(ctx, `
		SELECT
			request_id, request_no, tenant_id, entity_id, branch_id, outlet_id,
			doc_type, doc_id, doc_no, doc_title, doc_amount::float8, currency_code,
			current_step, total_steps, status, requested_by, requested_by_user_id,
			requested_at, completed_at, COALESCE(notes, ''), updated_at
		FROM public.t_erp_approval_request
		WHERE request_id = $1 AND tenant_id = $2
	`, requestID, tenantID).Scan(
		&item.RequestID, &item.RequestNo, &item.TenantID, &item.EntityID, &item.BranchID, &item.OutletID,
		&item.DocType, &item.DocID, &item.DocNo, &item.DocTitle, &item.DocAmount, &item.CurrencyCode,
		&item.CurrentStep, &item.TotalSteps, &item.Status, &item.RequestedBy, &item.RequestedByUserID,
		&item.RequestedAt, &item.CompletedAt, &item.Notes, &item.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT log_id, request_id, step_order, rule_id, approver_role_id,
		       actor_user_id, actor_username, action, COALESCE(comment, ''), acted_at
		FROM public.t_erp_approval_log
		WHERE request_id = $1
		ORDER BY acted_at ASC, log_id ASC
	`, requestID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var lg domain.ERPApprovalLog
		if err := rows.Scan(
			&lg.LogID, &lg.RequestID, &lg.StepOrder, &lg.RuleID, &lg.ApproverRoleID,
			&lg.ActorUserID, &lg.ActorUsername, &lg.Action, &lg.Comment, &lg.ActedAt,
		); err != nil {
			return nil, err
		}
		item.Logs = append(item.Logs, lg)
	}
	if item.Logs == nil {
		item.Logs = []domain.ERPApprovalLog{}
	}
	return &item, rows.Err()
}

func (r *ERPWorkflowRepository) ApplyApprovalAction(
	ctx context.Context,
	requestID int64,
	action string,
	comment string,
	actorUserID *int64,
	actorUsername string,
	ruleID *int64,
	approverRoleID *int64,
	nextStatus string,
	nextStep int,
	complete bool,
) (*domain.ERPApprovalRequest, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var curStatus string
		var curStep int
		if err := tx.QueryRow(ctx, `
			SELECT status, current_step
			FROM public.t_erp_approval_request
			WHERE request_id = $1 AND tenant_id = $2
			FOR UPDATE
		`, requestID, tenantID).Scan(&curStatus, &curStep); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if curStatus != domain.ERPApprovalPending {
			return fmt.Errorf("%w: permintaan approval sudah berstatus %s", domain.ErrInvalidInput, curStatus)
		}

		if complete {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_erp_approval_request
				SET status = $1, current_step = $2, completed_at = NOW(), updated_at = NOW()
				WHERE request_id = $3 AND tenant_id = $4
			`, nextStatus, nextStep, requestID, tenantID); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_erp_approval_request
				SET status = $1, current_step = $2, updated_at = NOW()
				WHERE request_id = $3 AND tenant_id = $4
			`, nextStatus, nextStep, requestID, tenantID); err != nil {
				return err
			}
		}

		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_erp_approval_log (
				request_id, step_order, rule_id, approver_role_id,
				actor_user_id, actor_username, action, comment
			) VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''))
		`, requestID, curStep, ruleID, approverRoleID, actorUserID, actorUsername, action, strings.TrimSpace(comment))
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetApprovalRequest(ctx, requestID)
}

func (r *ERPWorkflowRepository) CreateDocLink(ctx context.Context, in domain.ERPDocLinkCreateInput, actor string) (*domain.ERPDocLink, error) {
	tenantID := resolveERPTenantID(ctx)
	var item domain.ERPDocLink
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_erp_doc_link (
			tenant_id, entity_id,
			source_doc_type, source_doc_id, source_doc_no,
			target_doc_type, target_doc_id, target_doc_no,
			link_type, amount, notes, created_by
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULLIF($11,''),$12)
		ON CONFLICT (tenant_id, source_doc_type, source_doc_id, target_doc_type, target_doc_id, link_type)
		DO UPDATE SET
			source_doc_no = EXCLUDED.source_doc_no,
			target_doc_no = EXCLUDED.target_doc_no,
			amount = EXCLUDED.amount,
			notes = EXCLUDED.notes
		RETURNING link_id, tenant_id, entity_id,
			source_doc_type, source_doc_id, source_doc_no,
			target_doc_type, target_doc_id, target_doc_no,
			link_type, amount::float8, COALESCE(notes, ''), COALESCE(created_by, ''), created_at
	`,
		tenantID, in.EntityID,
		in.SourceDocType, in.SourceDocID, in.SourceDocNo,
		in.TargetDocType, in.TargetDocID, in.TargetDocNo,
		in.LinkType, in.Amount, strings.TrimSpace(in.Notes), actor,
	).Scan(
		&item.LinkID, &item.TenantID, &item.EntityID,
		&item.SourceDocType, &item.SourceDocID, &item.SourceDocNo,
		&item.TargetDocType, &item.TargetDocID, &item.TargetDocNo,
		&item.LinkType, &item.Amount, &item.Notes, &item.CreatedBy, &item.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &item, nil
}

func (r *ERPWorkflowRepository) DeleteDocLink(ctx context.Context, linkID int64) error {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM public.t_erp_doc_link WHERE link_id = $1 AND tenant_id = $2
	`, linkID, tenantID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *ERPWorkflowRepository) ListDocLinks(ctx context.Context, docType, docID string, limit int) ([]domain.ERPDocLink, error) {
	tenantID := resolveERPTenantID(ctx)
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	dt := strings.ToUpper(strings.TrimSpace(docType))
	id := strings.TrimSpace(docID)

	conds := []string{"tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if dt != "" && id != "" {
		conds = append(conds, fmt.Sprintf("((UPPER(source_doc_type) = $%d AND (source_doc_id = $%d OR UPPER(source_doc_no) = UPPER($%d))) OR (UPPER(target_doc_type) = $%d AND (target_doc_id = $%d OR UPPER(target_doc_no) = UPPER($%d))))", idx, idx+1, idx+1, idx, idx+1, idx+1))
		args = append(args, dt, id)
		idx += 2
	} else if dt != "" {
		conds = append(conds, fmt.Sprintf("(UPPER(source_doc_type) = $%d OR UPPER(target_doc_type) = $%d)", idx, idx))
		args = append(args, dt)
		idx++
	} else if id != "" {
		conds = append(conds, fmt.Sprintf("(source_doc_id = $%d OR source_doc_no ILIKE $%d OR target_doc_id = $%d OR target_doc_no ILIKE $%d)", idx, idx+1, idx, idx+1))
		args = append(args, id, "%"+id+"%")
		idx += 2
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT link_id, tenant_id, entity_id,
			source_doc_type, source_doc_id, source_doc_no,
			target_doc_type, target_doc_id, target_doc_no,
			link_type, amount::float8, COALESCE(notes, ''), COALESCE(created_by, ''), created_at
		FROM public.t_erp_doc_link
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY created_at DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.ERPDocLink
	for rows.Next() {
		var item domain.ERPDocLink
		if err := rows.Scan(
			&item.LinkID, &item.TenantID, &item.EntityID,
			&item.SourceDocType, &item.SourceDocID, &item.SourceDocNo,
			&item.TargetDocType, &item.TargetDocID, &item.TargetDocNo,
			&item.LinkType, &item.Amount, &item.Notes, &item.CreatedBy, &item.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	if out == nil {
		out = []domain.ERPDocLink{}
	}
	return out, rows.Err()
}

func (r *ERPWorkflowRepository) GetDocFlowGraph(ctx context.Context, docType, docID string) (*domain.ERPDocFlowGraph, error) {
	dt := strings.ToUpper(strings.TrimSpace(docType))
	id := strings.TrimSpace(docID)
	root := domain.ERPDocFlowNode{DocType: dt, DocID: id, DocNo: id, Depth: 0}
	graph := &domain.ERPDocFlowGraph{
		Root:       root,
		Upstream:   []domain.ERPDocFlowNode{},
		Downstream: []domain.ERPDocFlowNode{},
		Edges:      []domain.ERPDocLink{},
	}
	if dt == "" || id == "" {
		return graph, nil
	}

	edgeSeen := map[int64]bool{}
	walk := func(direction string) error {
		visited := map[string]bool{dt + ":" + id: true}
		type qItem struct {
			dt    string
			id    string
			depth int
		}
		queue := []qItem{{dt: dt, id: id, depth: 0}}
		for len(queue) > 0 {
			cur := queue[0]
			queue = queue[1:]
			if cur.depth >= 6 {
				continue
			}
			links, err := r.ListDocLinks(ctx, cur.dt, cur.id, 100)
			if err != nil {
				return err
			}
			for _, l := range links {
				if !edgeSeen[l.LinkID] {
					edgeSeen[l.LinkID] = true
					graph.Edges = append(graph.Edges, l)
				}
				if direction == "up" {
					if strings.EqualFold(l.TargetDocType, cur.dt) && (l.TargetDocID == cur.id || strings.EqualFold(l.TargetDocNo, cur.id)) {
						if cur.depth == 0 {
							graph.Root.DocNo = l.TargetDocNo
							graph.Root.DocID = l.TargetDocID
						}
						key := strings.ToUpper(l.SourceDocType) + ":" + l.SourceDocID
						if !visited[key] {
							visited[key] = true
							node := domain.ERPDocFlowNode{DocType: l.SourceDocType, DocID: l.SourceDocID, DocNo: l.SourceDocNo, Depth: cur.depth + 1}
							graph.Upstream = append(graph.Upstream, node)
							queue = append(queue, qItem{dt: l.SourceDocType, id: l.SourceDocID, depth: cur.depth + 1})
						}
					}
				} else {
					if strings.EqualFold(l.SourceDocType, cur.dt) && (l.SourceDocID == cur.id || strings.EqualFold(l.SourceDocNo, cur.id)) {
						if cur.depth == 0 {
							graph.Root.DocNo = l.SourceDocNo
							graph.Root.DocID = l.SourceDocID
						}
						key := strings.ToUpper(l.TargetDocType) + ":" + l.TargetDocID
						if !visited[key] {
							visited[key] = true
							node := domain.ERPDocFlowNode{DocType: l.TargetDocType, DocID: l.TargetDocID, DocNo: l.TargetDocNo, Depth: cur.depth + 1}
							graph.Downstream = append(graph.Downstream, node)
							queue = append(queue, qItem{dt: l.TargetDocType, id: l.TargetDocID, depth: cur.depth + 1})
						}
					}
				}
			}
		}
		return nil
	}

	if err := walk("up"); err != nil {
		return nil, err
	}
	if err := walk("down"); err != nil {
		return nil, err
	}
	return graph, nil
}
