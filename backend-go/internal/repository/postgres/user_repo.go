package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type UserRepository struct {
	pool *pgxpool.Pool
}

func NewUserRepository(pool *pgxpool.Pool) *UserRepository {
	return &UserRepository{pool: pool}
}

// sqlBoolExpr safely evaluates PostgreSQL BOOLEAN, CHAR(1) ('Y'/'N', 'T'/'F'), VARCHAR, or INTEGER (1/0) columns as boolean.
func sqlBoolExpr(col string) string {
	return fmt.Sprintf("(LOWER(BTRIM(COALESCE(%s::text, ''))) IN ('true', 't', 'y', '1', 'yes'))", col)
}

// sqlInt64Expr safely reads a column that may be INTEGER or numeric VARCHAR (e.g. t_user.user_id in live SYSPro DB) as bigint.
func sqlInt64Expr(col string) string {
	return fmt.Sprintf("(CASE WHEN BTRIM(COALESCE(%s::text, '')) ~ '^[0-9]+$' THEN BTRIM(%s::text)::bigint ELSE 0 END)", col, col)
}

var userSelectColumns = fmt.Sprintf(`
	%s,
	user_name,
	password,
	password_hash,
	%s,
	COALESCE(NULLIF(BTRIM(user_type), ''), 'EMPLOYEE'),
	employee_nik,
	valid_until,
	supervisor_nik,
	role_id,
	pameran_id,
	tenant_id,
	user_scope_level,
	entity_id,
	branch_id,
	outlet_id,
	default_outlet_id,
	pin_code,
	%s,
	last_login_terminal,
	supplier_code,
	COALESCE(NULLIF(BTRIM(supplier_sub_role), ''), 'OWNER')
`, sqlInt64Expr("user_id"), sqlBoolExpr("active"), sqlBoolExpr("is_login"))

func (r *UserRepository) FindByID(ctx context.Context, userID int64) (*domain.User, error) {
	query := `SELECT ` + userSelectColumns + `
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1`

	u, err := scanUser(r.pool.QueryRow(ctx, query, strconv.FormatInt(userID, 10)))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find user by id: %w", err)
	}
	return &u, nil
}

func (r *UserRepository) FindByUsername(ctx context.Context, username string) (*domain.User, error) {
	query := `SELECT ` + userSelectColumns + `
		FROM public.t_user
		WHERE deleted_at IS NULL
		  AND (LOWER(user_name) = LOWER($1)
		   OR LOWER(COALESCE(user_code, '')) = LOWER($1))
		LIMIT 1`

	u, err := scanUser(r.pool.QueryRow(ctx, query, strings.TrimSpace(username)))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find user by username: %w", err)
	}
	return &u, nil
}

// FindActiveUsersWithPIN loads active users that have a configured pin_code for quick 6-digit PIN login (frmLogin.vb).
func (r *UserRepository) FindActiveUsersWithPIN(ctx context.Context) ([]domain.User, error) {
	query := `SELECT ` + userSelectColumns + `
		FROM public.t_user
		WHERE deleted_at IS NULL
		  AND ` + sqlBoolExpr("active") + `
		  AND pin_code IS NOT NULL
		  AND BTRIM(pin_code) <> ''
		ORDER BY user_id ASC`

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("find active users with pin: %w", err)
	}
	defer rows.Close()

	users := make([]domain.User, 0)
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, fmt.Errorf("scan user with pin: %w", err)
		}
		users = append(users, u)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate users with pin: %w", err)
	}
	return users, nil
}

func scanUser(scanner interface{ Scan(dest ...any) error }) (domain.User, error) {
	var u domain.User
	err := scanner.Scan(
		&u.UserID,
		&u.UserName,
		&u.Password,
		&u.PasswordHash,
		&u.Active,
		&u.UserType,
		&u.EmployeeNIK,
		&u.ValidUntil,
		&u.SupervisorNIK,
		&u.RoleID,
		&u.PameranID,
		&u.TenantID,
		&u.UserScopeLevel,
		&u.EntityID,
		&u.BranchID,
		&u.OutletID,
		&u.DefaultOutletID,
		&u.PinCode,
		&u.IsLogin,
		&u.LastLoginTerminal,
		&u.SupplierCode,
		&u.SupplierSubRole,
	)
	if err != nil {
		return domain.User{}, err
	}
	return u, nil
}

func (r *UserRepository) FindRoleByID(ctx context.Context, roleID int64) (*domain.UserRole, error) {
	query := fmt.Sprintf(`
		SELECT
			role_id,
			COALESCE(role_name, ''),
			COALESCE(description, ''),
			COALESCE(access_mode, 'BOTH'),
			COALESCE(default_landing, 'POS'),
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s
		FROM public.t_user_role
		WHERE role_id = $1
		LIMIT 1
	`,
		sqlBoolExpr("can_cancel_transaction"),
		sqlBoolExpr("can_edit_transaction"),
		sqlBoolExpr("can_give_discount"),
		sqlBoolExpr("can_issue_refund"),
		sqlBoolExpr("can_manage_inventory"),
		sqlBoolExpr("can_manage_users"),
		sqlBoolExpr("can_view_reports"),
		sqlBoolExpr("can_override_price"),
		sqlBoolExpr("can_process_membership"),
	)

	var role domain.UserRole
	err := r.pool.QueryRow(ctx, query, roleID).Scan(
		&role.RoleID,
		&role.RoleName,
		&role.Description,
		&role.AccessMode,
		&role.DefaultLanding,
		&role.CanCancelTransaction,
		&role.CanEditTransaction,
		&role.CanGiveDiscount,
		&role.CanIssueRefund,
		&role.CanManageInventory,
		&role.CanManageUsers,
		&role.CanViewReports,
		&role.CanOverridePrice,
		&role.CanProcessMembership,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find role by id: %w", err)
	}
	role.AccessMode, role.DefaultLanding = domain.NormalizeRolePortalMode(role.RoleID, role.AccessMode, role.DefaultLanding)
	return &role, nil
}

func (r *UserRepository) FindScopesByUserID(ctx context.Context, userID int64) ([]domain.UserScope, error) {
	query := fmt.Sprintf(`
		SELECT
			scope_id,
			%s,
			tenant_id,
			entity_id,
			branch_id,
			outlet_id,
			role_id
		FROM public.t_user_scope
		WHERE BTRIM(user_id::text) = $1
		ORDER BY scope_id ASC
	`, sqlInt64Expr("user_id"))

	rows, err := r.pool.Query(ctx, query, strconv.FormatInt(userID, 10))
	if err != nil {
		return nil, fmt.Errorf("find scopes by user_id: %w", err)
	}
	defer rows.Close()

	scopes := make([]domain.UserScope, 0)
	for rows.Next() {
		var s domain.UserScope
		if err := rows.Scan(
			&s.ScopeID,
			&s.UserID,
			&s.TenantID,
			&s.EntityID,
			&s.BranchID,
			&s.OutletID,
			&s.RoleID,
		); err != nil {
			return nil, fmt.Errorf("scan user scope: %w", err)
		}
		scopes = append(scopes, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate user scopes: %w", err)
	}
	return scopes, nil
}

// FindMenuAccessByRoleID reads active module permissions from public.t_role_menu_access joined with public.t_menu.
func (r *UserRepository) FindMenuAccessByRoleID(ctx context.Context, roleID int64) ([]domain.MenuAccess, error) {
	query := fmt.Sprintf(`
		SELECT
			m.menu_id,
			m.parent_id,
			m.menu_name,
			m.menu_caption,
			m.menu_icon,
			m.menu_url,
			m.form_name,
			m.web_route,
			COALESCE(m.is_web_enabled, true),
			m.menu_order,
			%s,
			%s,
			%s,
			%s
		FROM public.t_role_menu_access rma
		INNER JOIN public.t_menu m ON m.menu_id = rma.menu_id
		WHERE rma.role_id = $1
		  AND (m.is_active IS NULL OR %s)
		ORDER BY COALESCE(m.menu_order, 0) ASC, m.menu_id ASC
	`,
		sqlBoolExpr("rma.can_view"),
		sqlBoolExpr("rma.can_add"),
		sqlBoolExpr("rma.can_edit"),
		sqlBoolExpr("rma.can_delete"),
		sqlBoolExpr("m.is_active"),
	)

	rows, err := r.pool.Query(ctx, query, roleID)
	if err != nil {
		return nil, fmt.Errorf("find menu access by role_id: %w", err)
	}
	defer rows.Close()

	items := make([]domain.MenuAccess, 0)
	for rows.Next() {
		var m domain.MenuAccess
		if err := rows.Scan(
			&m.MenuID,
			&m.ParentID,
			&m.MenuName,
			&m.MenuCaption,
			&m.MenuIcon,
			&m.MenuURL,
			&m.FormName,
			&m.WebRoute,
			&m.IsWebEnabled,
			&m.MenuOrder,
			&m.CanView,
			&m.CanAdd,
			&m.CanEdit,
			&m.CanDelete,
		); err != nil {
			return nil, fmt.Errorf("scan menu access: %w", err)
		}
		items = append(items, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate menu access: %w", err)
	}
	return items, nil
}

// FindActiveSupervisorsWithPIN loads active users that have a non-empty pin_code along with their role flags.
func (r *UserRepository) FindActiveSupervisorsWithPIN(ctx context.Context, supervisorUsername string) ([]domain.UserWithRole, error) {
	baseQuery := fmt.Sprintf(`
		SELECT
			%s,
			u.user_name,
			u.password,
			u.password_hash,
			%s,
			u.role_id,
			u.pameran_id,
			u.tenant_id,
			u.user_scope_level,
			u.entity_id,
			u.branch_id,
			u.outlet_id,
			u.default_outlet_id,
			u.pin_code,
			%s,
			u.last_login_terminal,
			r.role_id,
			COALESCE(r.role_name, ''),
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s,
			%s
		FROM public.t_user u
		INNER JOIN public.t_user_role r ON r.role_id = u.role_id
		WHERE %s
		  AND u.pin_code IS NOT NULL
		  AND BTRIM(u.pin_code) <> ''
	`,
		sqlInt64Expr("u.user_id"),
		sqlBoolExpr("u.active"),
		sqlBoolExpr("u.is_login"),
		sqlBoolExpr("r.can_cancel_transaction"),
		sqlBoolExpr("r.can_edit_transaction"),
		sqlBoolExpr("r.can_give_discount"),
		sqlBoolExpr("r.can_issue_refund"),
		sqlBoolExpr("r.can_manage_inventory"),
		sqlBoolExpr("r.can_manage_users"),
		sqlBoolExpr("r.can_view_reports"),
		sqlBoolExpr("r.can_override_price"),
		sqlBoolExpr("r.can_process_membership"),
		sqlBoolExpr("u.active"),
	)

	var (
		rows pgx.Rows
		err  error
	)

	trimmed := strings.TrimSpace(supervisorUsername)
	if trimmed != "" {
		rows, err = r.pool.Query(ctx, baseQuery+` AND LOWER(u.user_name) = LOWER($1) ORDER BY u.user_id ASC`, trimmed)
	} else {
		rows, err = r.pool.Query(ctx, baseQuery+` ORDER BY u.user_id ASC`)
	}
	if err != nil {
		return nil, fmt.Errorf("find active supervisors with pin: %w", err)
	}
	defer rows.Close()

	results := make([]domain.UserWithRole, 0)
	for rows.Next() {
		var item domain.UserWithRole
		var role domain.UserRole
		if err := rows.Scan(
			&item.User.UserID,
			&item.User.UserName,
			&item.User.Password,
			&item.User.PasswordHash,
			&item.User.Active,
			&item.User.RoleID,
			&item.User.PameranID,
			&item.User.TenantID,
			&item.User.UserScopeLevel,
			&item.User.EntityID,
			&item.User.BranchID,
			&item.User.OutletID,
			&item.User.DefaultOutletID,
			&item.User.PinCode,
			&item.User.IsLogin,
			&item.User.LastLoginTerminal,
			&role.RoleID,
			&role.RoleName,
			&role.CanCancelTransaction,
			&role.CanEditTransaction,
			&role.CanGiveDiscount,
			&role.CanIssueRefund,
			&role.CanManageInventory,
			&role.CanManageUsers,
			&role.CanViewReports,
			&role.CanOverridePrice,
			&role.CanProcessMembership,
		); err != nil {
			return nil, fmt.Errorf("scan supervisor with role: %w", err)
		}
		item.Role = &role
		results = append(results, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate supervisors with pin: %w", err)
	}
	return results, nil
}

func (r *UserRepository) UpdateLoginState(ctx context.Context, userID int64, isLogin bool, terminal string) error {
	uidStr := strconv.FormatInt(userID, 10)
	const boolQuery = `
		UPDATE public.t_user
		SET is_login = $2,
		    last_login_terminal = COALESCE(NULLIF($3, ''), last_login_terminal)
		WHERE BTRIM(user_id::text) = $1
	`
	if _, err := r.pool.Exec(ctx, boolQuery, uidStr, isLogin, strings.TrimSpace(terminal)); err != nil {
		flagChar := "N"
		if isLogin {
			flagChar = "Y"
		}
		if _, charErr := r.pool.Exec(ctx, `
			UPDATE public.t_user
			SET is_login = $2,
			    last_login_terminal = COALESCE(NULLIF($3, ''), last_login_terminal)
			WHERE BTRIM(user_id::text) = $1
		`, uidStr, flagChar, strings.TrimSpace(terminal)); charErr != nil {
			return fmt.Errorf("update user login state: %w", err)
		}
	}
	return nil
}
