package service

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestEvaluatePMTrigger(t *testing.T) {
	if due, by := EvaluatePMTrigger(1500, 1000, 500, 10, 30); !due || by != "METER" {
		t.Fatalf("expected METER due, got due=%v by=%s", due, by)
	}
	if due, by := EvaluatePMTrigger(1100, 1000, 500, 35, 30); !due || by != "DAYS" {
		t.Fatalf("expected DAYS due, got due=%v by=%s", due, by)
	}
	if due, by := EvaluatePMTrigger(1600, 1000, 500, 40, 30); !due || by != "BOTH" {
		t.Fatalf("expected BOTH due, got due=%v by=%s", due, by)
	}
	if due, by := EvaluatePMTrigger(1100, 1000, 500, 10, 30); due || by != "OK" {
		t.Fatalf("expected OK, got due=%v by=%s", due, by)
	}
}

func TestComputeQMSInspectionResult(t *testing.T) {
	res, rate := ComputeQMSInspectionResult([]domain.QMSInspectionItemInput{{ParameterName: "Ukuran", IsPass: true}}, 10, 0)
	if res != "PASS" || rate != 0 {
		t.Fatalf("expected PASS/0, got %s/%.2f", res, rate)
	}
	res2, rate2 := ComputeQMSInspectionResult([]domain.QMSInspectionItemInput{{ParameterName: "Warna", IsPass: false}}, 10, 2)
	if res2 != "FAIL" || rate2 != 20 {
		t.Fatalf("expected FAIL/20, got %s/%.2f", res2, rate2)
	}
	res3, _ := ComputeQMSInspectionResult(nil, 0, 0)
	if res3 != "HOLD" {
		t.Fatalf("expected HOLD for sample=0, got %s", res3)
	}
}

func TestBuildDowntimePareto(t *testing.T) {
	in := []domain.DowntimeParetoRow{
		{Reason: "Listrik", TotalMinutes: 30},
		{Reason: "Mekanis", TotalMinutes: 70},
	}
	out := BuildDowntimePareto(in)
	if out[0].Reason != "Mekanis" || out[0].SharePct != 70 || out[1].CumulativePct != 100 {
		t.Fatalf("unexpected pareto: %+v", out)
	}
}
