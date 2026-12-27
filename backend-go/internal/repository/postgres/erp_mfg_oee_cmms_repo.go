package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// --- Shop-Floor OEE (LBRF) ---

func (r *ERPManufacturingRepository) ListShopFloorLogs(ctx context.Context, woID *int64) ([]domain.MfgShopFloorLog, error) {
	where := []string{"l.tenant_id = $1"}
	args := []any{dnaTenantWriteID(ctx)}
	if woID != nil && *woID > 0 {
		args = append(args, *woID)
		where = append(where, fmt.Sprintf("l.wo_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT l.log_id, l.wo_id, COALESCE(wo.wo_no,''), l.wo_op_id, l.work_center_id, COALESCE(wc.wc_code,''),
		       TO_CHAR(l.log_date,'YYYY-MM-DD'), l.shift_code, l.operator_name,
		       l.planned_minutes::float8, l.run_minutes::float8, l.downtime_minutes::float8, l.downtime_reason,
		       l.qty_good::float8, l.qty_defect::float8, l.defect_reason, l.ideal_rate_per_hour::float8,
		       l.oee_availability_pct::float8, l.oee_performance_pct::float8, l.oee_quality_pct::float8, l.oee_pct::float8,
		       l.labor_bop_cost::float8, l.created_at
		FROM public.t_mfg_shopfloor_log l
		LEFT JOIN public.t_mfg_work_order wo ON wo.wo_id=l.wo_id
		LEFT JOIN public.t_mfg_work_center wc ON wc.work_center_id=l.work_center_id
		WHERE `+strings.Join(where, " AND ")+` ORDER BY l.log_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MfgShopFloorLog, 0)
	for rows.Next() {
		var s domain.MfgShopFloorLog
		if err := rows.Scan(&s.LogID, &s.WOID, &s.WONo, &s.WOOpID, &s.WorkCenterID, &s.WCCode,
			&s.LogDate, &s.ShiftCode, &s.OperatorName,
			&s.PlannedMinutes, &s.RunMinutes, &s.DowntimeMinutes, &s.DowntimeReason,
			&s.QtyGood, &s.QtyDefect, &s.DefectReason, &s.IdealRatePerHour,
			&s.OEEAvailabilityPct, &s.OEEPerformancePct, &s.OEEQualityPct, &s.OEEPct,
			&s.LaborBOPCost, &s.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) RecordShopFloorLog(ctx context.Context, in domain.MfgShopFloorLogInput, actor string) (*domain.MfgShopFloorLog, error) {
	tID := dnaTenantWriteID(ctx)
	oee := service.ComputeOEE(in.PlannedMinutes, in.RunMinutes, in.DowntimeMinutes, in.QtyGood, in.QtyDefect, in.IdealRatePerHour)
	runMin := in.RunMinutes
	if runMin <= 0 {
		runMin = in.PlannedMinutes - in.DowntimeMinutes
		if runMin < 0 {
			runMin = 0
		}
	}
	var out domain.MfgShopFloorLog
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var laborRate, bopRate float64
		if in.WorkCenterID != nil && *in.WorkCenterID > 0 {
			_ = tx.QueryRow(ctx, `SELECT labor_rate_per_hour::float8, machine_bop_rate_per_hour::float8 FROM public.t_mfg_work_center WHERE work_center_id=$1`, *in.WorkCenterID).Scan(&laborRate, &bopRate)
		}
		cost := service.ComputeOperationCost(runMin, laborRate, bopRate)
		shift := strings.TrimSpace(in.ShiftCode)
		if shift == "" {
			shift = "SHIFT-1"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mfg_shopfloor_log (
				tenant_id, wo_id, wo_op_id, work_center_id, shift_code, operator_name,
				planned_minutes, run_minutes, downtime_minutes, downtime_reason,
				qty_good, qty_defect, defect_reason, ideal_rate_per_hour,
				oee_availability_pct, oee_performance_pct, oee_quality_pct, oee_pct, labor_bop_cost, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
			RETURNING log_id, wo_id, wo_op_id, work_center_id, TO_CHAR(log_date,'YYYY-MM-DD'), shift_code, operator_name,
			          planned_minutes::float8, run_minutes::float8, downtime_minutes::float8, downtime_reason,
			          qty_good::float8, qty_defect::float8, defect_reason, ideal_rate_per_hour::float8,
			          oee_availability_pct::float8, oee_performance_pct::float8, oee_quality_pct::float8, oee_pct::float8, labor_bop_cost::float8, created_at`,
			tID, in.WOID, in.WOOpID, in.WorkCenterID, shift, strings.TrimSpace(in.OperatorName),
			in.PlannedMinutes, runMin, in.DowntimeMinutes, strings.TrimSpace(in.DowntimeReason),
			in.QtyGood, in.QtyDefect, strings.TrimSpace(in.DefectReason), in.IdealRatePerHour,
			oee.AvailabilityPct, oee.PerformancePct, oee.QualityPct, oee.OEEPct, cost, actor,
		).Scan(&out.LogID, &out.WOID, &out.WOOpID, &out.WorkCenterID, &out.LogDate, &out.ShiftCode, &out.OperatorName,
			&out.PlannedMinutes, &out.RunMinutes, &out.DowntimeMinutes, &out.DowntimeReason,
			&out.QtyGood, &out.QtyDefect, &out.DefectReason, &out.IdealRatePerHour,
			&out.OEEAvailabilityPct, &out.OEEPerformancePct, &out.OEEQualityPct, &out.OEEPct, &out.LaborBOPCost, &out.CreatedAt); err != nil {
			return err
		}
		if in.WOOpID != nil && *in.WOOpID > 0 {
			_, _ = tx.Exec(ctx, `UPDATE public.t_mfg_wo_operation SET actual_minutes=actual_minutes+$2, downtime_minutes=downtime_minutes+$3, qty_good=qty_good+$4, qty_defect=qty_defect+$5, status='RUNNING' WHERE wo_op_id=$1`,
				*in.WOOpID, runMin, in.DowntimeMinutes, in.QtyGood, in.QtyDefect)
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_mfg_work_order SET actual_labor_bop_cost=actual_labor_bop_cost+$2, status=CASE WHEN status='RELEASED' THEN 'IN_PROGRESS' ELSE status END, updated_at=NOW() WHERE wo_id=$1`, in.WOID, cost)
		return err
	})
	return &out, err
}

// --- CMMS ---

func (r *ERPManufacturingRepository) ListMachines(ctx context.Context) ([]domain.CMMSMachine, error) {
	rows, err := r.db.Query(ctx, `
		SELECT m.machine_id, m.entity_id, m.machine_code, m.machine_name, m.work_center_id, COALESCE(wc.wc_code,''),
		       m.serial_no, m.meter_hours::float8, m.status, COALESCE(TO_CHAR(m.last_service_date,'YYYY-MM-DD'),''), COALESCE(m.notes,'')
		FROM public.t_cmms_machine m LEFT JOIN public.t_mfg_work_center wc ON wc.work_center_id=m.work_center_id
		WHERE m.tenant_id=$1 ORDER BY m.machine_code ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.CMMSMachine, 0)
	for rows.Next() {
		var m domain.CMMSMachine
		if err := rows.Scan(&m.MachineID, &m.EntityID, &m.MachineCode, &m.MachineName, &m.WorkCenterID, &m.WCCode,
			&m.SerialNo, &m.MeterHours, &m.Status, &m.LastServiceDate, &m.Notes); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) UpsertMachine(ctx context.Context, in domain.CMMSMachineUpsertInput, _ string) (*domain.CMMSMachine, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMfg(ctx, tID, in.EntityID)
	var m domain.CMMSMachine
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_cmms_machine (tenant_id, entity_id, machine_code, machine_name, work_center_id, serial_no, meter_hours, status, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''))
		ON CONFLICT (tenant_id, machine_code) DO UPDATE
		SET machine_name=EXCLUDED.machine_name, work_center_id=EXCLUDED.work_center_id, serial_no=EXCLUDED.serial_no,
		    meter_hours=EXCLUDED.meter_hours, status=EXCLUDED.status, notes=EXCLUDED.notes, updated_at=NOW()
		RETURNING machine_id, entity_id, machine_code, machine_name, work_center_id, serial_no, meter_hours::float8, status, COALESCE(TO_CHAR(last_service_date,'YYYY-MM-DD'),''), COALESCE(notes,'')`,
		tID, entID, in.MachineCode, in.MachineName, in.WorkCenterID, in.SerialNo, in.MeterHours, strings.ToUpper(in.Status), in.Notes,
	).Scan(&m.MachineID, &m.EntityID, &m.MachineCode, &m.MachineName, &m.WorkCenterID, &m.SerialNo, &m.MeterHours, &m.Status, &m.LastServiceDate, &m.Notes)
	return &m, err
}

func (r *ERPManufacturingRepository) ListPMSchedules(ctx context.Context) ([]domain.CMMSPMSchedule, error) {
	rows, err := r.db.Query(ctx, `
		SELECT p.pm_id, p.machine_id, COALESCE(m.machine_code,''), COALESCE(m.machine_name,''), p.pm_title,
		       p.interval_days, COALESCE(TO_CHAR(p.last_done_date,'YYYY-MM-DD'),''), TO_CHAR(p.next_due_date,'YYYY-MM-DD'),
		       COALESCE(p.checklist,''), p.is_active
		FROM public.t_cmms_pm_schedule p JOIN public.t_cmms_machine m ON m.machine_id=p.machine_id
		WHERE p.tenant_id=$1 ORDER BY p.next_due_date ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.CMMSPMSchedule, 0)
	for rows.Next() {
		var p domain.CMMSPMSchedule
		if err := rows.Scan(&p.PMID, &p.MachineID, &p.MachineCode, &p.MachineName, &p.PMTitle,
			&p.IntervalDays, &p.LastDoneDate, &p.NextDueDate, &p.Checklist, &p.IsActive); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) CreatePMSchedule(ctx context.Context, in domain.CMMSPMScheduleInput, _ string) (*domain.CMMSPMSchedule, error) {
	var p domain.CMMSPMSchedule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_cmms_pm_schedule (tenant_id, machine_id, pm_title, interval_days, next_due_date, checklist)
		VALUES ($1,$2,$3,$4,$5::date,NULLIF($6,''))
		RETURNING pm_id, machine_id, pm_title, interval_days, TO_CHAR(next_due_date,'YYYY-MM-DD'), COALESCE(checklist,''), is_active`,
		dnaTenantWriteID(ctx), in.MachineID, strings.TrimSpace(in.PMTitle), in.IntervalDays, in.NextDueDate, in.Checklist,
	).Scan(&p.PMID, &p.MachineID, &p.PMTitle, &p.IntervalDays, &p.NextDueDate, &p.Checklist, &p.IsActive)
	return &p, err
}

func (r *ERPManufacturingRepository) ListMaintWOs(ctx context.Context, status string) ([]domain.CMMSMaintWO, error) {
	where := []string{"w.tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("w.status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT w.mwo_id, w.mwo_no, w.machine_id, COALESCE(m.machine_code,''), COALESCE(m.machine_name,''),
		       w.pm_id, w.maint_type, w.priority, TO_CHAR(w.reported_date,'YYYY-MM-DD'), COALESCE(TO_CHAR(w.completed_date,'YYYY-MM-DD'),''),
		       w.technician_name, w.downtime_hours::float8, w.parts_cost::float8, w.labor_cost::float8,
		       w.status, w.issue_summary, COALESCE(w.resolution_note,''), COALESCE(w.created_by,'')
		FROM public.t_cmms_maint_wo w JOIN public.t_cmms_machine m ON m.machine_id=w.machine_id
		WHERE `+strings.Join(where, " AND ")+` ORDER BY w.mwo_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.CMMSMaintWO, 0)
	for rows.Next() {
		var d domain.CMMSMaintWO
		if err := rows.Scan(&d.MWOID, &d.MWONo, &d.MachineID, &d.MachineCode, &d.MachineName,
			&d.PMID, &d.MaintType, &d.Priority, &d.ReportedDate, &d.CompletedDate,
			&d.TechnicianName, &d.DowntimeHours, &d.PartsCost, &d.LaborCost,
			&d.Status, &d.IssueSummary, &d.ResolutionNote, &d.CreatedBy); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) CreateMaintWO(ctx context.Context, in domain.CMMSMaintWOCreateInput, actor string) (*domain.CMMSMaintWO, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.CMMSMaintWO
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		if err := tx.QueryRow(ctx, `SELECT entity_id FROM public.t_cmms_machine WHERE machine_id=$1 AND tenant_id=$2`, in.MachineID, tID).Scan(&entID); err != nil {
			return domain.ErrNotFound
		}
		mNo, err := nextERPDocNo(ctx, tx, tID, "MWO", "MWO")
		if err != nil {
			return err
		}
		mType := strings.ToUpper(in.MaintType)
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_cmms_maint_wo (mwo_no, tenant_id, entity_id, machine_id, pm_id, maint_type, priority, technician_name, status, issue_summary, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPEN',$9,$10)
			RETURNING mwo_id, mwo_no, machine_id, pm_id, maint_type, priority, TO_CHAR(reported_date,'YYYY-MM-DD'), technician_name, status, issue_summary, COALESCE(created_by,'')`,
			mNo, tID, entID, in.MachineID, in.PMID, mType, strings.ToUpper(in.Priority), strings.TrimSpace(in.TechnicianName), strings.TrimSpace(in.IssueSummary), actor,
		).Scan(&out.MWOID, &out.MWONo, &out.MachineID, &out.PMID, &out.MaintType, &out.Priority, &out.ReportedDate, &out.TechnicianName, &out.Status, &out.IssueSummary, &out.CreatedBy); err != nil {
			return err
		}
		mStatus := "MAINTENANCE"
		if mType == "CORRECTIVE" {
			mStatus = "BREAKDOWN"
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_cmms_machine SET status=$2, updated_at=NOW() WHERE machine_id=$1`, in.MachineID, mStatus)
		return nil
	})
	return &out, err
}

func (r *ERPManufacturingRepository) CompleteMaintWO(ctx context.Context, mwoID int64, in domain.CMMSMaintWOCompleteInput, _ string) (*domain.CMMSMaintWO, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.CMMSMaintWO
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var machineID int64
		var pmID *int64
		var status string
		if err := tx.QueryRow(ctx, `SELECT machine_id, pm_id, status FROM public.t_cmms_maint_wo WHERE mwo_id=$1 AND tenant_id=$2 FOR UPDATE`, mwoID, tID).Scan(&machineID, &pmID, &status); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status == "COMPLETED" || status == "CANCELLED" {
			return fmt.Errorf("%w: MWO sudah %s", domain.ErrInvalidInput, status)
		}
		if err := tx.QueryRow(ctx, `
			UPDATE public.t_cmms_maint_wo
			SET status='COMPLETED', completed_date=CURRENT_DATE, downtime_hours=$2, parts_cost=$3, labor_cost=$4, resolution_note=NULLIF($5,''), updated_at=NOW()
			WHERE mwo_id=$1
			RETURNING mwo_id, mwo_no, machine_id, pm_id, maint_type, priority, TO_CHAR(reported_date,'YYYY-MM-DD'), TO_CHAR(completed_date,'YYYY-MM-DD'),
			          technician_name, downtime_hours::float8, parts_cost::float8, labor_cost::float8, status, issue_summary, COALESCE(resolution_note,'')`,
			mwoID, in.DowntimeHours, in.PartsCost, in.LaborCost, in.ResolutionNote,
		).Scan(&out.MWOID, &out.MWONo, &out.MachineID, &out.PMID, &out.MaintType, &out.Priority, &out.ReportedDate, &out.CompletedDate,
			&out.TechnicianName, &out.DowntimeHours, &out.PartsCost, &out.LaborCost, &out.Status, &out.IssueSummary, &out.ResolutionNote); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_cmms_machine SET status='RUNNING', last_service_date=CURRENT_DATE, updated_at=NOW() WHERE machine_id=$1`, machineID)
		if pmID != nil && *pmID > 0 {
			nextDue := time.Now().Format("2006-01-02")
			_ = nextDue
			_, _ = tx.Exec(ctx, `UPDATE public.t_cmms_pm_schedule SET last_done_date=CURRENT_DATE, next_due_date=CURRENT_DATE + interval_days WHERE pm_id=$1`, *pmID)
		}
		return nil
	})
	return &out, err
}
