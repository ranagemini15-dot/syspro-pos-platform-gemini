package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ============================================================================
// CMMS PRO: PM TEMPLATE CHECKLIST, METER LOG & TRIGGERS
// ============================================================================

func (r *ERPMfgQualityRepository) ListCMMSPMTemplates(ctx context.Context) ([]domain.CMMSPMTemplate, error) {
	tID := dnaTenantWriteID(ctx)
	rows, err := r.db.Query(ctx, `
		SELECT tmpl_id, tmpl_no, tmpl_name, machine_category, interval_days, interval_meter_hours::float8, est_duration_min, need_machine_stop, is_active
		FROM public.t_cmms_pm_template WHERE tenant_id=$1 ORDER BY tmpl_id DESC`, tID)
	if err != nil { return nil, err }
	defer rows.Close()
	list := make([]domain.CMMSPMTemplate, 0)
	idx := map[int64]int{}
	for rows.Next() {
		var t domain.CMMSPMTemplate
		if err := rows.Scan(&t.TmplID, &t.TmplNo, &t.TmplName, &t.MachineCategory, &t.IntervalDays, &t.IntervalMeterHours, &t.EstDurationMin, &t.NeedMachineStop, &t.IsActive); err != nil { return nil, err }
		t.Tasks = make([]domain.CMMSPMTemplateTask, 0)
		idx[t.TmplID] = len(list)
		list = append(list, t)
	}
	if err := rows.Err(); err != nil { return nil, err }
	tRows, err := r.db.Query(ctx, `
		SELECT tk.task_id, tk.tmpl_id, tk.seq, tk.task_name, tk.pm_method, tk.pass_standard, tk.require_photo, tk.is_mandatory
		FROM public.t_cmms_pm_template_task tk
		JOIN public.t_cmms_pm_template tm ON tm.tmpl_id=tk.tmpl_id
		WHERE tm.tenant_id=$1 ORDER BY tk.seq`, tID)
	if err != nil { return nil, err }
	defer tRows.Close()
	for tRows.Next() {
		var tk domain.CMMSPMTemplateTask
		if err := tRows.Scan(&tk.TaskID, &tk.TmplID, &tk.Seq, &tk.TaskName, &tk.PMMethod, &tk.PassStandard, &tk.RequirePhoto, &tk.IsMandatory); err != nil { return nil, err }
		if pos, ok := idx[tk.TmplID]; ok {
			list[pos].Tasks = append(list[pos].Tasks, tk)
		}
	}
	return list, tRows.Err()
}

func (r *ERPMfgQualityRepository) CreateCMMSPMTemplate(ctx context.Context, in domain.CMMSPMTemplate, actor string) (*domain.CMMSPMTemplate, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.CMMSPMTemplate
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "PMT", "PMT")
		if err != nil { return err }
		if in.MachineCategory == "" { in.MachineCategory = "OFFSET" }
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_cmms_pm_template (tmpl_no, tenant_id, tmpl_name, machine_category, interval_days, interval_meter_hours, est_duration_min, need_machine_stop, is_active, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9)
			RETURNING tmpl_id, tmpl_no, tmpl_name, machine_category, interval_days, interval_meter_hours::float8, est_duration_min, need_machine_stop, is_active`,
			no, tID, in.TmplName, in.MachineCategory, in.IntervalDays, in.IntervalMeterHours, in.EstDurationMin, in.NeedMachineStop, actor,
		).Scan(&out.TmplID, &out.TmplNo, &out.TmplName, &out.MachineCategory, &out.IntervalDays, &out.IntervalMeterHours, &out.EstDurationMin, &out.NeedMachineStop, &out.IsActive); err != nil {
			return err
		}
		out.Tasks = make([]domain.CMMSPMTemplateTask, 0, len(in.Tasks))
		for i, tk := range in.Tasks {
			if strings.TrimSpace(tk.TaskName) == "" { continue }
			seq := tk.Seq
			if seq <= 0 { seq = (i + 1) * 10 }
			if tk.PMMethod == "" { tk.PMMethod = "INSPECT" }
			var saved domain.CMMSPMTemplateTask
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_cmms_pm_template_task (tmpl_id, seq, task_name, pm_method, pass_standard, require_photo, is_mandatory)
				VALUES ($1,$2,$3,$4,$5,$6,$7)
				RETURNING task_id, tmpl_id, seq, task_name, pm_method, pass_standard, require_photo, is_mandatory`,
				out.TmplID, seq, tk.TaskName, tk.PMMethod, tk.PassStandard, tk.RequirePhoto, tk.IsMandatory,
			).Scan(&saved.TaskID, &saved.TmplID, &saved.Seq, &saved.TaskName, &saved.PMMethod, &saved.PassStandard, &saved.RequirePhoto, &saved.IsMandatory); err != nil {
				return err
			}
			out.Tasks = append(out.Tasks, saved)
		}
		return nil
	})
	return &out, err
}

func (r *ERPMfgQualityRepository) ListCMMSMeterLogs(ctx context.Context, machineID int64) ([]domain.CMMSMeterLog, error) {
	where := []string{"ml.tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if machineID > 0 {
		args = append(args, machineID)
		where = append(where, fmt.Sprintf("ml.machine_id=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT ml.meter_id, ml.machine_id, COALESCE(m.machine_code,''), COALESCE(m.machine_name,''),
		       TO_CHAR(ml.log_date,'YYYY-MM-DD'), ml.meter_reading::float8, ml.delta_hours::float8,
		       COALESCE(ml.recorded_by,''), COALESCE(ml.notes,''), ml.created_at
		FROM public.t_cmms_meter_log ml
		JOIN public.t_cmms_machine m ON m.machine_id=ml.machine_id
		WHERE `+strings.Join(where, " AND ")+` ORDER BY ml.meter_id DESC LIMIT 120`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.CMMSMeterLog, 0)
	for rows.Next() {
		var d domain.CMMSMeterLog
		if err := rows.Scan(&d.MeterID, &d.MachineID, &d.MachineCode, &d.MachineName, &d.LogDate, &d.MeterReading, &d.DeltaHours, &d.RecordedBy, &d.Notes, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) RecordCMMSMeterLog(ctx context.Context, in domain.CMMSMeterLog, actor string) (*domain.CMMSMeterLog, error) {
	tID := dnaTenantWriteID(ctx)
	lDate := strings.TrimSpace(in.LogDate)
	if lDate == "" { lDate = time.Now().Format("2006-01-02") }
	var out domain.CMMSMeterLog
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var cur float64
		if err := tx.QueryRow(ctx, `SELECT meter_hours::float8 FROM public.t_cmms_machine WHERE machine_id=$1 AND tenant_id=$2 FOR UPDATE`, in.MachineID, tID).Scan(&cur); err != nil {
			return domain.ErrNotFound
		}
		delta := in.MeterReading - cur
		if delta < 0 { delta = 0 }
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_cmms_meter_log (tenant_id, machine_id, log_date, meter_reading, delta_hours, recorded_by, notes)
			VALUES ($1,$2,$3::date,$4,$5,$6,NULLIF($7,''))
			RETURNING meter_id, machine_id, TO_CHAR(log_date,'YYYY-MM-DD'), meter_reading::float8, delta_hours::float8, COALESCE(recorded_by,''), COALESCE(notes,''), created_at`,
			tID, in.MachineID, lDate, in.MeterReading, delta, actor, in.Notes,
		).Scan(&out.MeterID, &out.MachineID, &out.LogDate, &out.MeterReading, &out.DeltaHours, &out.RecordedBy, &out.Notes, &out.CreatedAt); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_cmms_machine SET meter_hours=GREATEST(meter_hours,$2) WHERE machine_id=$1`, in.MachineID, in.MeterReading)
		return err
	})
	return &out, err
}

func (r *ERPMfgQualityRepository) CheckCMMSPMTriggers(ctx context.Context) ([]domain.CMMSPMTriggerStatus, error) {
	rows, err := r.db.Query(ctx, `
		SELECT m.machine_id, m.machine_code, m.machine_name, pm.pm_title,
		       TO_CHAR(pm.next_due_date,'YYYY-MM-DD'), m.meter_hours::float8,
		       (pm.next_due_date - CURRENT_DATE)::int, pm.interval_days
		FROM public.t_cmms_pm_schedule pm
		JOIN public.t_cmms_machine m ON m.machine_id=pm.machine_id
		WHERE m.tenant_id=$1 ORDER BY pm.next_due_date ASC`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.CMMSPMTriggerStatus, 0)
	for rows.Next() {
		var d domain.CMMSPMTriggerStatus
		var intDays int
		if err := rows.Scan(&d.MachineID, &d.MachineCode, &d.MachineName, &d.PMTitle, &d.NextDueDate, &d.CurrentMeter, &d.DaysUntilDue, &intDays); err != nil { return nil, err }
		daysSince := intDays - d.DaysUntilDue
		d.IsDue, d.TriggerReason = service.EvaluatePMTrigger(d.CurrentMeter, 0, 0, daysSince, intDays)
		out = append(out, d)
	}
	return out, rows.Err()
}

// ============================================================================
// QMS: INSPECTIONS (IQC / IPQC / FQC) & NCR / CAPA
// ============================================================================

func (r *ERPMfgQualityRepository) ListQMSInspections(ctx context.Context, inspType string) ([]domain.QMSInspection, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if it := strings.ToUpper(strings.TrimSpace(inspType)); it != "" {
		args = append(args, it)
		where = append(where, fmt.Sprintf("insp_type=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT insp_id, insp_no, entity_id, insp_type, ref_doc_type, ref_doc_no, kode_produk, nama_produk, batch_no,
		       qty_sample::float8, qty_passed::float8, qty_failed::float8, result, inspector_name, evidence_media_uuid,
		       COALESCE(notes,''), inspected_at
		FROM public.t_qms_inspection WHERE `+strings.Join(where, " AND ")+` ORDER BY insp_id DESC LIMIT 150`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.QMSInspection, 0)
	for rows.Next() {
		var d domain.QMSInspection
		if err := rows.Scan(&d.InspID, &d.InspNo, &d.EntityID, &d.InspType, &d.RefDocType, &d.RefDocNo, &d.KodeProduk, &d.NamaProduk, &d.BatchNo,
			&d.QtySample, &d.QtyPassed, &d.QtyFailed, &d.Result, &d.InspectorName, &d.EvidenceMediaUUID, &d.Notes, &d.InspectedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) GetQMSInspection(ctx context.Context, inspID int64) (*domain.QMSInspection, error) {
	var d domain.QMSInspection
	if err := r.db.QueryRow(ctx, `
		SELECT insp_id, insp_no, entity_id, insp_type, ref_doc_type, ref_doc_no, kode_produk, nama_produk, batch_no,
		       qty_sample::float8, qty_passed::float8, qty_failed::float8, result, inspector_name, evidence_media_uuid,
		       COALESCE(notes,''), inspected_at
		FROM public.t_qms_inspection WHERE insp_id=$1 AND tenant_id=$2`, inspID, dnaTenantWriteID(ctx)).Scan(
		&d.InspID, &d.InspNo, &d.EntityID, &d.InspType, &d.RefDocType, &d.RefDocNo, &d.KodeProduk, &d.NamaProduk, &d.BatchNo,
		&d.QtySample, &d.QtyPassed, &d.QtyFailed, &d.Result, &d.InspectorName, &d.EvidenceMediaUUID, &d.Notes, &d.InspectedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `SELECT item_id, insp_id, seq, parameter_name, spec_target, actual_value, is_pass FROM public.t_qms_inspection_item WHERE insp_id=$1 ORDER BY seq`, inspID)
	if err != nil { return nil, err }
	defer rows.Close()
	d.Items = make([]domain.QMSInspectionItem, 0)
	for rows.Next() {
		var it domain.QMSInspectionItem
		if err := rows.Scan(&it.ItemID, &it.InspID, &it.Seq, &it.ParameterName, &it.SpecTarget, &it.ActualValue, &it.IsPass); err != nil { return nil, err }
		d.Items = append(d.Items, it)
	}
	return &d, rows.Err()
}

func (r *ERPMfgQualityRepository) CreateQMSInspection(ctx context.Context, in domain.QMSInspectionCreateInput, result string, actor string) (*domain.QMSInspection, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMq(ctx, tID, in.EntityID)
	var inspID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "QCI", "QCI")
		if err != nil { return err }
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_qms_inspection (insp_no, tenant_id, entity_id, insp_type, ref_doc_type, ref_doc_no, kode_produk, nama_produk, batch_no, qty_sample, qty_passed, qty_failed, result, inspector_name, evidence_media_uuid, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NULLIF($16,''),$17) RETURNING insp_id`,
			no, tID, entID, in.InspType, in.RefDocType, in.RefDocNo, in.KodeProduk, in.NamaProduk, in.BatchNo,
			in.QtySample, in.QtyPassed, in.QtyFailed, result, in.InspectorName, in.EvidenceMediaUUID, in.Notes, actor,
		).Scan(&inspID); err != nil {
			return err
		}
		for i, it := range in.Items {
			if strings.TrimSpace(it.ParameterName) == "" { continue }
			if _, err := tx.Exec(ctx, `INSERT INTO public.t_qms_inspection_item (insp_id, seq, parameter_name, spec_target, actual_value, is_pass) VALUES ($1,$2,$3,$4,$5,$6)`,
				inspID, i+1, it.ParameterName, it.SpecTarget, it.ActualValue, it.IsPass); err != nil {
				return err
			}
		}
		if result == "FAIL" && in.AutoCreateNCR {
			ncrNo, err := nextERPDocNo(ctx, tx, tID, "NCR", "NCR")
			if err == nil {
				_, _ = tx.Exec(ctx, `
					INSERT INTO public.t_qms_ncr (ncr_no, tenant_id, entity_id, insp_id, kode_produk, severity, issue_description, disposition, status, pic_name, created_by)
					VALUES ($1,$2,$3,$4,$5,'MAJOR',$6,'PENDING','OPEN',$7,$8)`,
					ncrNo, tID, entID, inspID, in.KodeProduk, fmt.Sprintf("Auto-NCR dari %s %s (%s)", in.InspType, no, in.Notes), in.InspectorName, actor)
			}
		}
		return nil
	})
	if err != nil { return nil, err }
	return r.GetQMSInspection(ctx, inspID)
}

func (r *ERPMfgQualityRepository) ListQMSNCRs(ctx context.Context, status string) ([]domain.QMSNCR, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT ncr_id, ncr_no, entity_id, insp_id, kode_produk, severity, issue_description, root_cause, corrective_action, preventive_action,
		       disposition, status, pic_name, COALESCE(closed_by,''), closed_at, COALESCE(created_by,''), created_at
		FROM public.t_qms_ncr WHERE `+strings.Join(where, " AND ")+` ORDER BY ncr_id DESC LIMIT 150`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.QMSNCR, 0)
	for rows.Next() {
		var d domain.QMSNCR
		if err := rows.Scan(&d.NCRID, &d.NCRNo, &d.EntityID, &d.InspID, &d.KodeProduk, &d.Severity, &d.IssueDescription, &d.RootCause, &d.CorrectiveAction, &d.PreventiveAction,
			&d.Disposition, &d.Status, &d.PICName, &d.ClosedBy, &d.ClosedAt, &d.CreatedBy, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) CreateQMSNCR(ctx context.Context, in domain.QMSNCRCreateInput, actor string) (*domain.QMSNCR, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMq(ctx, tID, in.EntityID)
	var d domain.QMSNCR
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "NCR", "NCR")
		if err != nil { return err }
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_qms_ncr (ncr_no, tenant_id, entity_id, insp_id, kode_produk, severity, issue_description, disposition, status, pic_name, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPEN',$9,$10)
			RETURNING ncr_id, ncr_no, entity_id, insp_id, kode_produk, severity, issue_description, root_cause, corrective_action, preventive_action, disposition, status, pic_name, COALESCE(created_by,''), created_at`,
			no, tID, entID, in.InspID, in.KodeProduk, in.Severity, in.IssueDescription, in.Disposition, in.PICName, actor,
		).Scan(&d.NCRID, &d.NCRNo, &d.EntityID, &d.InspID, &d.KodeProduk, &d.Severity, &d.IssueDescription, &d.RootCause, &d.CorrectiveAction, &d.PreventiveAction, &d.Disposition, &d.Status, &d.PICName, &d.CreatedBy, &d.CreatedAt)
	})
	return &d, err
}

func (r *ERPMfgQualityRepository) UpdateQMSNCRCAPA(ctx context.Context, ncrID int64, in domain.QMSNCRCAPAInput) (*domain.QMSNCR, error) {
	var d domain.QMSNCR
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_qms_ncr
		SET root_cause=$3, corrective_action=$4, preventive_action=$5, disposition=COALESCE(NULLIF($6,''),disposition), pic_name=COALESCE(NULLIF($7,''),pic_name), status='CAPA_APPLIED', updated_at=NOW()
		WHERE ncr_id=$1 AND tenant_id=$2 AND status <> 'CLOSED'
		RETURNING ncr_id, ncr_no, status, root_cause, corrective_action, preventive_action, disposition, pic_name`,
		ncrID, dnaTenantWriteID(ctx), in.RootCause, in.CorrectiveAction, in.PreventiveAction, in.Disposition, in.PICName,
	).Scan(&d.NCRID, &d.NCRNo, &d.Status, &d.RootCause, &d.CorrectiveAction, &d.PreventiveAction, &d.Disposition, &d.PICName)
	if err != nil { return nil, domain.ErrNotFound }
	return &d, nil
}

func (r *ERPMfgQualityRepository) CloseQMSNCR(ctx context.Context, ncrID int64, actor string) (*domain.QMSNCR, error) {
	var d domain.QMSNCR
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_qms_ncr SET status='CLOSED', closed_by=$3, closed_at=NOW(), updated_at=NOW()
		WHERE ncr_id=$1 AND tenant_id=$2 AND status <> 'CLOSED'
		RETURNING ncr_id, ncr_no, status, COALESCE(closed_by,'')`,
		ncrID, dnaTenantWriteID(ctx), actor).Scan(&d.NCRID, &d.NCRNo, &d.Status, &d.ClosedBy)
	if err != nil { return nil, domain.ErrNotFound }
	return &d, nil
}
