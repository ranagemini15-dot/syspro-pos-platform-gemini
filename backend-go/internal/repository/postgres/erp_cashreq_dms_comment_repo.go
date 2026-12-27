package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// --- Cash Request + Budget Hard-Limit Gate ---

func (r *ERPPlanningDMSRepository) ListCashRequests(ctx context.Context, status string) ([]domain.FinCashRequest, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT crq_id, crq_no, entity_id, TO_CHAR(request_date,'YYYY-MM-DD'), requester_name, department, cost_center,
		       account_id, account_code, purpose, amount::float8, budget_id, budget_remaining_snapshot::float8,
		       budget_check_status, status, COALESCE(approved_by,''), COALESCE(disbursed_by,''), disbursed_at,
		       COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_cash_request WHERE `+strings.Join(where, " AND ")+` ORDER BY crq_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinCashRequest, 0)
	for rows.Next() {
		var d domain.FinCashRequest
		if err := rows.Scan(&d.CRQID, &d.CRQNo, &d.EntityID, &d.RequestDate, &d.RequesterName, &d.Department, &d.CostCenter,
			&d.AccountID, &d.AccountCode, &d.Purpose, &d.Amount, &d.BudgetID, &d.BudgetRemainingSnapshot,
			&d.BudgetCheckStatus, &d.Status, &d.ApprovedBy, &d.DisbursedBy, &d.DisbursedAt, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPlanningDMSRepository) CreateCashRequest(ctx context.Context, in domain.FinCashRequestCreateInput, actor string) (*domain.FinCashRequest, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityPln(ctx, tID, in.EntityID)
	var out domain.FinCashRequest
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		checkStatus := "NO_BUDGET"
		remaining := 0.0
		if in.BudgetID != nil && *in.BudgetID > 0 {
			var annual float64
			var hard bool
			if err := tx.QueryRow(ctx, `SELECT total_budget::float8, enforce_hard_limit FROM public.t_fin_budget WHERE budget_id=$1 AND tenant_id=$2`, *in.BudgetID, tID).Scan(&annual, &hard); err == nil {
				var used float64
				_ = tx.QueryRow(ctx, `SELECT COALESCE(SUM(amount),0)::float8 FROM public.t_fin_cash_request WHERE budget_id=$1 AND status IN ('APPROVED','DISBURSED')`, *in.BudgetID).Scan(&used)
				var errLim error
				remaining, checkStatus, errLim = service.CheckBudgetHardLimit(annual, used, in.Amount, hard)
				if errLim != nil {
					return errLim
				}
			}
		}
		accCode := ""
		if in.AccountID != nil && *in.AccountID > 0 {
			_ = tx.QueryRow(ctx, `SELECT account_code FROM public.t_acc_coa WHERE account_id=$1`, *in.AccountID).Scan(&accCode)
		}
		crqNo, err := nextERPDocNo(ctx, tx, tID, "CRQ", "CRQ")
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_cash_request (
				crq_no, tenant_id, entity_id, requester_name, department, cost_center,
				account_id, account_code, purpose, amount, budget_id, budget_remaining_snapshot, budget_check_status,
				status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'SUBMITTED',NULLIF($14,''),$15)
			RETURNING crq_id, crq_no, entity_id, TO_CHAR(request_date,'YYYY-MM-DD'), requester_name, department, cost_center,
			          account_id, account_code, purpose, amount::float8, budget_id, budget_remaining_snapshot::float8,
			          budget_check_status, status, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			crqNo, tID, entID, strings.TrimSpace(in.RequesterName), strings.TrimSpace(in.Department), strings.TrimSpace(in.CostCenter),
			in.AccountID, accCode, strings.TrimSpace(in.Purpose), in.Amount, in.BudgetID, remaining, checkStatus, in.Notes, actor,
		).Scan(&out.CRQID, &out.CRQNo, &out.EntityID, &out.RequestDate, &out.RequesterName, &out.Department, &out.CostCenter,
			&out.AccountID, &out.AccountCode, &out.Purpose, &out.Amount, &out.BudgetID, &out.BudgetRemainingSnapshot,
			&out.BudgetCheckStatus, &out.Status, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}

func (r *ERPPlanningDMSRepository) ApproveCashRequest(ctx context.Context, crqID int64, actor string) (*domain.FinCashRequest, error) {
	var d domain.FinCashRequest
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cash_request SET status='APPROVED', approved_by=$3, updated_at=NOW()
		WHERE crq_id=$1 AND tenant_id=$2 AND status IN ('DRAFT','SUBMITTED')
		RETURNING crq_id, crq_no, status, COALESCE(approved_by,'')`, crqID, dnaTenantWriteID(ctx), actor).Scan(&d.CRQID, &d.CRQNo, &d.Status, &d.ApprovedBy)
	if err != nil {
		return nil, fmt.Errorf("%w: CRQ tidak dapat disetujui", domain.ErrInvalidInput)
	}
	return &d, nil
}

func (r *ERPPlanningDMSRepository) DisburseCashRequest(ctx context.Context, crqID int64, actor string) (*domain.FinCashRequest, error) {
	var d domain.FinCashRequest
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cash_request SET status='DISBURSED', disbursed_by=$3, disbursed_at=NOW(), updated_at=NOW()
		WHERE crq_id=$1 AND tenant_id=$2 AND status='APPROVED'
		RETURNING crq_id, crq_no, status, COALESCE(disbursed_by,'')`, crqID, dnaTenantWriteID(ctx), actor).Scan(&d.CRQID, &d.CRQNo, &d.Status, &d.DisbursedBy)
	if err != nil {
		return nil, fmt.Errorf("%w: hanya CRQ APPROVED yang dapat dicairkan", domain.ErrInvalidInput)
	}
	return &d, nil
}

func (r *ERPPlanningDMSRepository) RejectCashRequest(ctx context.Context, crqID int64, notes, actor string) (*domain.FinCashRequest, error) {
	var d domain.FinCashRequest
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cash_request SET status='REJECTED', notes=COALESCE(NULLIF($3,''),notes), approved_by=$4, updated_at=NOW()
		WHERE crq_id=$1 AND tenant_id=$2 AND status IN ('DRAFT','SUBMITTED')
		RETURNING crq_id, crq_no, status`, crqID, dnaTenantWriteID(ctx), notes, actor).Scan(&d.CRQID, &d.CRQNo, &d.Status)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	return &d, nil
}

// --- DMS Document Revision Control ---

func (r *ERPPlanningDMSRepository) ListDMSDocuments(ctx context.Context, category string) ([]domain.DMSDocument, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if c := strings.ToUpper(strings.TrimSpace(category)); c != "" {
		args = append(args, c)
		where = append(where, fmt.Sprintf("doc_category=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT doc_id, doc_no, entity_id, doc_category, title, linked_doc_type, linked_doc_no, current_rev_no, status, owner_name, COALESCE(created_by,''), created_at
		FROM public.t_dms_document WHERE `+strings.Join(where, " AND ")+` ORDER BY doc_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.DMSDocument, 0)
	for rows.Next() {
		var d domain.DMSDocument
		if err := rows.Scan(&d.DocID, &d.DocNo, &d.EntityID, &d.DocCategory, &d.Title, &d.LinkedDocType, &d.LinkedDocNo, &d.CurrentRevNo, &d.Status, &d.OwnerName, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPlanningDMSRepository) GetDMSDocument(ctx context.Context, docID int64) (*domain.DMSDocument, error) {
	var d domain.DMSDocument
	if err := r.db.QueryRow(ctx, `
		SELECT doc_id, doc_no, entity_id, doc_category, title, linked_doc_type, linked_doc_no, current_rev_no, status, owner_name, COALESCE(created_by,''), created_at
		FROM public.t_dms_document WHERE doc_id=$1 AND tenant_id=$2`, docID, dnaTenantWriteID(ctx)).Scan(
		&d.DocID, &d.DocNo, &d.EntityID, &d.DocCategory, &d.Title, &d.LinkedDocType, &d.LinkedDocNo, &d.CurrentRevNo, &d.Status, &d.OwnerName, &d.CreatedBy, &d.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT rev_id, doc_id, rev_no, change_summary, media_uuid, file_name, mime_type, COALESCE(approved_by,''), TO_CHAR(effective_date,'YYYY-MM-DD'), COALESCE(created_by,''), created_at
		FROM public.t_dms_document_rev WHERE doc_id=$1 ORDER BY rev_no DESC`, docID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Revisions = make([]domain.DMSDocumentRev, 0)
	for rows.Next() {
		var rev domain.DMSDocumentRev
		if err := rows.Scan(&rev.RevID, &rev.DocID, &rev.RevNo, &rev.ChangeSummary, &rev.MediaUUID, &rev.FileName, &rev.MimeType, &rev.ApprovedBy, &rev.EffectiveDate, &rev.CreatedBy, &rev.CreatedAt); err != nil {
			return nil, err
		}
		d.Revisions = append(d.Revisions, rev)
	}
	return &d, rows.Err()
}

func (r *ERPPlanningDMSRepository) CreateDMSDocument(ctx context.Context, in domain.DMSDocumentCreateInput, actor string) (*domain.DMSDocument, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityPln(ctx, tID, in.EntityID)
	var docID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		docNo, err := nextERPDocNo(ctx, tx, tID, "DMS", "DMS")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_dms_document (doc_no, tenant_id, entity_id, doc_category, title, linked_doc_type, linked_doc_no, current_rev_no, status, owner_name, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,1,'EFFECTIVE',$8,$9) RETURNING doc_id`,
			docNo, tID, entID, strings.ToUpper(in.DocCategory), strings.TrimSpace(in.Title), strings.ToUpper(strings.TrimSpace(in.LinkedDocType)),
			strings.TrimSpace(in.LinkedDocNo), strings.TrimSpace(in.OwnerName), actor).Scan(&docID); err != nil {
			return err
		}
		cs := strings.TrimSpace(in.ChangeSummary)
		if cs == "" {
			cs = "Rilis awal dokumen (Rev 1)"
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO public.t_dms_document_rev (doc_id, rev_no, change_summary, media_uuid, file_name, mime_type, created_by)
			VALUES ($1,1,$2,$3,$4,$5,$6)`, docID, cs, strings.TrimSpace(in.MediaUUID), strings.TrimSpace(in.FileName), strings.TrimSpace(in.MimeType), actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetDMSDocument(ctx, docID)
}

func (r *ERPPlanningDMSRepository) AddDMSRevision(ctx context.Context, docID int64, in domain.DMSRevisionAddInput, actor string) (*domain.DMSDocument, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var cur int
		if err := tx.QueryRow(ctx, `SELECT current_rev_no FROM public.t_dms_document WHERE doc_id=$1 AND tenant_id=$2 FOR UPDATE`, docID, tID).Scan(&cur); err != nil {
			return domain.ErrNotFound
		}
		next := cur + 1
		if _, err := tx.Exec(ctx, `INSERT INTO public.t_dms_document_rev (doc_id, rev_no, change_summary, media_uuid, file_name, mime_type, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
			docID, next, strings.TrimSpace(in.ChangeSummary), strings.TrimSpace(in.MediaUUID), strings.TrimSpace(in.FileName), strings.TrimSpace(in.MimeType), actor); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_dms_document SET current_rev_no=$2, updated_at=NOW() WHERE doc_id=$1`, docID, next)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetDMSDocument(ctx, docID)
}

// --- Universal Document Comment Thread (cmt_mstr) ---

func (r *ERPPlanningDMSRepository) ListDocComments(ctx context.Context, docType, docID string) ([]domain.ERPDocComment, error) {
	rows, err := r.db.Query(ctx, `
		SELECT comment_id, doc_type, doc_id, doc_no, author_name, body, is_internal, created_at
		FROM public.t_erp_doc_comment
		WHERE tenant_id=$1 AND doc_type=$2 AND doc_id=$3
		ORDER BY created_at ASC, comment_id ASC`, dnaTenantWriteID(ctx), docType, docID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ERPDocComment, 0)
	for rows.Next() {
		var c domain.ERPDocComment
		if err := rows.Scan(&c.CommentID, &c.DocType, &c.DocID, &c.DocNo, &c.AuthorName, &c.Body, &c.IsInternal, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPPlanningDMSRepository) AddDocComment(ctx context.Context, in domain.ERPDocCommentInput, author string) (*domain.ERPDocComment, error) {
	isInt := true
	if in.IsInternal != nil {
		isInt = *in.IsInternal
	}
	var c domain.ERPDocComment
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_erp_doc_comment (tenant_id, doc_type, doc_id, doc_no, author_name, body, is_internal)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		RETURNING comment_id, doc_type, doc_id, doc_no, author_name, body, is_internal, created_at`,
		dnaTenantWriteID(ctx), in.DocType, in.DocID, strings.TrimSpace(in.DocNo), author, in.Body, isInt,
	).Scan(&c.CommentID, &c.DocType, &c.DocID, &c.DocNo, &c.AuthorName, &c.Body, &c.IsInternal, &c.CreatedAt)
	return &c, err
}
