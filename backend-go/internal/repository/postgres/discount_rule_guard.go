package postgres

import "strings"

// enforceEmployeeItemRuleDefaults memastikan aturan diskon level item khusus karyawan
// selalu memakai is_employee_only = true, priority = 1, dan is_stackable = false
// agar bertanding Best-Price dengan promo produk (tidak dijumlahkan).
func enforceEmployeeItemRuleDefaults(
	appliesTo string,
	custGroup string,
	isEmployeeOnly bool,
	priority int,
	isStackable bool,
) (bool, int, bool) {
	isEmp := isEmployeeOnly ||
		strings.EqualFold(strings.TrimSpace(custGroup), "employee") ||
		strings.EqualFold(strings.TrimSpace(custGroup), "karyawan")
	if !isEmp {
		return isEmployeeOnly, priority, isStackable
	}
	if !strings.EqualFold(strings.TrimSpace(appliesTo), "invoice") {
		return true, 1, false
	}
	return true, priority, isStackable
}
