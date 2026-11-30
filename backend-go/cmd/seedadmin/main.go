package main

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"time"

	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/config"
	"syspro-pos/backend/internal/database"
)

func main() {
	const (
		adminUser = "admin"
		adminPass = "admin123"
		adminPIN  = "123456"
	)

	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintf(os.Stderr, "config load error: %v\n", err)
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	pool, err := database.NewPostgresPool(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "db connect error: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	hashBytes, err := bcrypt.GenerateFromPassword([]byte(adminPass), bcrypt.DefaultCost)
	if err != nil {
		fmt.Fprintf(os.Stderr, "bcrypt error: %v\n", err)
		os.Exit(1)
	}
	hashStr := string(hashBytes)

	// 1. Ensure Super Admin / Developer role (role_id = 99) has full permissions (README §3).
	roleTag, err := pool.Exec(ctx, `
		UPDATE public.t_user_role
		SET role_name = 'Super Admin',
		    description = 'Super User / Developer full access (role_id = 99)',
		    can_cancel_transaction = true,
		    can_edit_transaction = true,
		    can_give_discount = true,
		    can_issue_refund = true,
		    can_manage_inventory = true,
		    can_manage_users = true,
		    can_view_reports = true,
		    can_override_price = true,
		    can_process_membership = true
		WHERE role_id = 99
	`)
	if err != nil {
		fmt.Fprintf(os.Stderr, "update t_user_role(99) error: %v\n", err)
		os.Exit(1)
	}
	if roleTag.RowsAffected() == 0 {
		_, err = pool.Exec(ctx, `
			INSERT INTO public.t_user_role (
				role_id, role_name, description,
				can_cancel_transaction, can_edit_transaction, can_give_discount,
				can_issue_refund, can_manage_inventory, can_manage_users,
				can_view_reports, can_override_price, can_process_membership
			)
			VALUES (99, 'Super Admin', 'Super User / Developer full access (role_id = 99)', true, true, true, true, true, true, true, true, true)
		`)
		if err != nil {
			fmt.Fprintf(os.Stderr, "insert t_user_role(99) error: %v\n", err)
			os.Exit(1)
		}
	}

	// Ensure baseline operational roles Administrator (1) and Kasir (2) exist if missing.
	var exists int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_user_role WHERE role_id = 1`).Scan(&exists); err == nil && exists == 0 {
		_, _ = pool.Exec(ctx, `
			INSERT INTO public.t_user_role (
				role_id, role_name, description,
				can_cancel_transaction, can_edit_transaction, can_give_discount,
				can_issue_refund, can_manage_inventory, can_manage_users,
				can_view_reports, can_override_price, can_process_membership
			)
			VALUES (1, 'Administrator', 'Administrator operasional non-developer (role_id = 1)', true, true, true, true, true, true, true, true, true)
		`)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_user_role WHERE role_id = 2`).Scan(&exists); err == nil && exists == 0 {
		_, _ = pool.Exec(ctx, `
			INSERT INTO public.t_user_role (
				role_id, role_name, description,
				can_cancel_transaction, can_edit_transaction, can_give_discount,
				can_issue_refund, can_manage_inventory, can_manage_users,
				can_view_reports, can_override_price, can_process_membership
			)
			VALUES (2, 'Kasir', 'Kasir transaksi POS & sesi kasir (role_id = 2)', false, false, false, false, false, false, false, false, true)
		`)
	}

	// Resolve primary tenant_id (if available) for NullMeansAll TENANT-level super user scope.
	var tenantID *int64
	var tid int64
	if err := pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1`).Scan(&tid); err == nil && tid > 0 {
		tenantID = &tid
	}

	// 2. Upsert 'admin' user as full Super User (role_id = 99, TENANT scope, NullMeansAll).
	tag, err := pool.Exec(ctx, `
		UPDATE public.t_user
		SET password = $2::varchar,
		    password_hash = $2::text,
		    active = 'Y',
		    role_id = 99,
		    pin_code = $3,
		    full_name = 'Super Admin',
		    name = 'Super Admin',
		    tenant_id = COALESCE($4, tenant_id),
		    entity_id = NULL,
		    branch_id = NULL,
		    outlet_id = NULL,
		    user_scope_level = 'TENANT',
		    updated_by = 'seedadmin',
		    updated_at = NOW()
		WHERE LOWER(user_name) = LOWER($1)
	`, adminUser, hashStr, adminPIN, tenantID)
	if err != nil {
		fmt.Fprintf(os.Stderr, "update admin error: %v\n", err)
		os.Exit(1)
	}

	if tag.RowsAffected() == 0 {
		_, err = pool.Exec(ctx, `
			INSERT INTO public.t_user (
				user_id, user_name, name, full_name, password, password_hash,
				active, role_id, pin_code, tenant_id, entity_id, branch_id, outlet_id,
				user_scope_level, is_login, created_by, created_at
			)
			VALUES ('1', $1, 'Super Admin', 'Super Admin', $2::varchar, $2::text, 'Y', 99, $3, $4, NULL, NULL, NULL, 'TENANT', false, 'seedadmin', NOW())
		`, adminUser, hashStr, adminPIN, tenantID)
		if err != nil {
			fmt.Fprintf(os.Stderr, "insert admin error: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("[CREATED] user 'admin' berhasil dibuat sebagai Super User.")
	} else {
		fmt.Printf("[UPDATED] user 'admin' berhasil diperbarui sebagai Super User (%d baris).\n", tag.RowsAffected())
	}

	// Load numeric user_id of admin to sync t_user_scope.
	var userIDStr string
	if err := pool.QueryRow(ctx, `SELECT BTRIM(user_id::text) FROM public.t_user WHERE LOWER(user_name) = LOWER($1) LIMIT 1`, adminUser).Scan(&userIDStr); err != nil {
		fmt.Fprintf(os.Stderr, "lookup admin user_id error: %v\n", err)
		os.Exit(1)
	}
	adminUID, _ := strconv.ParseInt(userIDStr, 10, 64)

	// 3. Ensure Tenant-level NullMeansAll scope exists in public.t_user_scope for admin.
	if tenantID != nil && adminUID > 0 {
		_, _ = pool.Exec(ctx, `DELETE FROM public.t_user_scope WHERE BTRIM(user_id::text) = $1`, userIDStr)
		if _, err := pool.Exec(ctx, `
			INSERT INTO public.t_user_scope (user_id, tenant_id, entity_id, branch_id, outlet_id, role_id, created_by, created_at)
			VALUES ($1, $2, NULL, NULL, NULL, 99, 'seedadmin', NOW())
		`, adminUID, *tenantID); err != nil {
			fmt.Fprintf(os.Stderr, "insert t_user_scope error: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("[OK] t_user_scope disinkronkan: user_id=%d tenant_id=%d (SEMUA ENTITY / BRANCH / OUTLET, role_id=99)\n", adminUID, *tenantID)
	}

	// 4. Grant full CRUD menu access for role_id = 99 across all active menus in t_menu.
	_, _ = pool.Exec(ctx, `DELETE FROM public.t_role_menu_access WHERE role_id = 99`)
	menuTag, err := pool.Exec(ctx, `
		INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
		SELECT 99, menu_id, true, true, true, true, 'seedadmin', NOW()
		FROM public.t_menu
		WHERE COALESCE(is_active, true) = true
	`)
	if err != nil {
		fmt.Fprintf(os.Stderr, "sync t_role_menu_access(99) error: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] t_role_menu_access(99) disinkronkan: %d menu aktif (View/Add/Edit/Delete = TRUE)\n", menuTag.RowsAffected())

	fmt.Println("\nKredensial Super User (Developer / Super Admin):")
	fmt.Printf("  User ID  : %s\n", userIDStr)
	fmt.Printf("  Username : %s\n", adminUser)
	fmt.Printf("  Password : %s\n", adminPass)
	fmt.Printf("  PIN 6-Dg : %s\n", adminPIN)
	fmt.Println("  Role     : Super Admin (role_id = 99)")
	fmt.Println("  Scope    : TENANT (NullMeansAll — Semua Entity, Branch, Outlet)")
}
