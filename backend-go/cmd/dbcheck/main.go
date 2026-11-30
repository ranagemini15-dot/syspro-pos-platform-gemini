package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"syspro-pos/backend/internal/config"
	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/repository/postgres"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintf(os.Stderr, "config load error: %v\n", err)
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	pool, err := database.NewPostgresPool(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "db connect error: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	userRepo := postgres.NewUserRepository(pool)
	outletRepo := postgres.NewOutletRepository(pool)
	pameranRepo := postgres.NewPameranRepository(pool)
	prodRepo := postgres.NewProductRepository(pool)
	promoRepo := postgres.NewPromoRepository(pool)
	salesRepo := postgres.NewSalesRepository(pool)
	boRepo := postgres.NewBackofficeRepository(pool, salesRepo)

	u, err := userRepo.FindByUsername(ctx, "admin")
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindByUsername(admin) failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindByUsername: user_id=%d user_name=%s active=%v role_id=%v\n", u.UserID, u.UserName, u.Active, u.RoleID)

	if u.RoleID != nil {
		fmt.Printf("     role_id=%d is_super_admin=%v\n", *u.RoleID, u.IsSuperAdmin())
		r, err := userRepo.FindRoleByID(ctx, *u.RoleID)
		if err != nil {
			fmt.Printf("[INFO] FindRoleByID(%d): %v (handled gracefully by auth_service)\n", *u.RoleID, err)
		} else {
			fmt.Printf("[OK] FindRoleByID: role_id=%d role_name=%s\n", r.RoleID, r.RoleName)
		}

		menus, err := userRepo.FindMenuAccessByRoleID(ctx, *u.RoleID)
		if err != nil {
			fmt.Fprintf(os.Stderr, "FindMenuAccessByRoleID failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("[OK] FindMenuAccessByRoleID: %d menus\n", len(menus))
	}

	scopes, err := userRepo.FindScopesByUserID(ctx, u.UserID)
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindScopesByUserID failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindScopesByUserID: %d scopes\n", len(scopes))

	outlets, err := outletRepo.FindAccessibleOutlets(ctx, u, scopes)
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindAccessibleOutlets failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindAccessibleOutlets: %d outlets\n", len(outlets))

	pameran, err := pameranRepo.FindAccessiblePameran(ctx, u, scopes)
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindAccessiblePameran failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindAccessiblePameran: %d pameran\n", len(pameran))

	prods, err := prodRepo.SearchProducts(ctx, "", "", "", 5, 0)
	if err != nil {
		fmt.Fprintf(os.Stderr, "SearchProducts failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] SearchProducts: %d sample products\n", len(prods))

	custs, err := prodRepo.SearchCustomers(ctx, "", 5)
	if err != nil {
		fmt.Fprintf(os.Stderr, "SearchCustomers failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] SearchCustomers: %d sample customers\n", len(custs))

	rules, err := promoRepo.FindActiveDiscountRules(ctx, time.Now(), "", "", "")
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindActiveDiscountRules failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindActiveDiscountRules: %d active rules\n", len(rules))

	benefits, err := promoRepo.FindActivePromotionBenefits(ctx, time.Now(), "", "")
	if err != nil {
		fmt.Fprintf(os.Stderr, "FindActivePromotionBenefits failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] FindActivePromotionBenefits: %d active benefits\n", len(benefits))

	hier, err := boRepo.GetOrgHierarchy(ctx)
	if err != nil {
		fmt.Fprintf(os.Stderr, "GetOrgHierarchy failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] GetOrgHierarchy: tenants=%d entities=%d branches=%d outlets=%d\n",
		len(hier.Tenants), len(hier.Entities), len(hier.Branches), len(hier.Outlets))

	boUsers, err := boRepo.ListUsers(ctx)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListUsers failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] Backoffice.ListUsers: %d users\n", len(boUsers))

	boScopes, err := boRepo.ListUserScopes(ctx, u.UserID)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListUserScopes failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] Backoffice.ListUserScopes(%d): %d scopes\n", u.UserID, len(boScopes))

	boRoles, err := boRepo.ListRoles(ctx)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListRoles failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] Backoffice.ListRoles: %d roles\n", len(boRoles))

	navMenus, err := boRepo.ListNavigationMenus(ctx, 99, true)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListNavigationMenus(99) failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] Backoffice.ListNavigationMenus(99): %d active menus\n", len(navMenus))

	allMenus, err := boRepo.ListAllMenus(ctx)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListAllMenus failed: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("[OK] Backoffice.ListAllMenus: %d menus\n", len(allMenus))

	if matrix, mErr := boRepo.GetRoleMenuAccessMatrix(ctx, 99); mErr != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.GetRoleMenuAccessMatrix failed: %v\n", mErr)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.GetRoleMenuAccessMatrix(99): %d rows\n", len(matrix))
	}

	if custList, cErr := boRepo.ListCustomers(ctx, "", 50); cErr != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListCustomers failed: %v\n", cErr)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListCustomers: %d sample customers\n", len(custList))
	}

	if cats, err := boRepo.ListCategories(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListCategories failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListCategories: %d rows\n", len(cats))
	}

	if sups, err := boRepo.ListSuppliers(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListSuppliers failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListSuppliers: %d rows\n", len(sups))
	}

	if banks, err := boRepo.ListBanks(ctx, false); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListBanks failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListBanks: %d rows\n", len(banks))
	}

	if pays, err := boRepo.ListPaymentMethods(ctx, false); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListPaymentMethods failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListPaymentMethods: %d rows\n", len(pays))
	}

	if posCfg, err := boRepo.GetPOSPaymentConfig(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.GetPOSPaymentConfig failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.GetPOSPaymentConfig: %d active methods, %d active banks, %d bank codes\n",
			len(posCfg.PaymentMethods), len(posCfg.Banks), len(posCfg.BankCodes))
	}

	if salesCtx, err := boRepo.GetPOSSalesContext(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.GetPOSSalesContext failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.GetPOSSalesContext: %d sales types, %d events, %d PICs, %d promos\n",
			len(salesCtx.SalesTypes), len(salesCtx.Events), len(salesCtx.PICs), len(salesCtx.ActivePromos))
	}

	if progItems, progTypes, err := boRepo.ListPromotionPrograms(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListPromotionPrograms failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListPromotionPrograms: %d programs, %d promotion types\n", len(progItems), len(progTypes))
	}

	if terms, err := boRepo.ListTerminals(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListTerminals failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListTerminals: %d rows\n", len(terms))
	}

	if stks, err := boRepo.ListStockLocations(ctx, ""); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListStockLocations failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListStockLocations: %d rows\n", len(stks))
	}

	if hist, err := boRepo.ListStockHistory(ctx, ""); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListStockHistory failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListStockHistory: %d rows\n", len(hist))
	}

	if purch, err := boRepo.ListPurchases(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListPurchases failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListPurchases: %d rows\n", len(purch))
	}

	if rets, err := boRepo.ListReturns(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListReturns failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListReturns: %d rows\n", len(rets))
	}

	if logs, err := boRepo.ListSystemLogs(ctx); err != nil {
		fmt.Fprintf(os.Stderr, "Backoffice.ListSystemLogs failed: %v\n", err)
		os.Exit(1)
	} else {
		fmt.Printf("[OK] Backoffice.ListSystemLogs: %d rows\n", len(logs))
	}

	// Check raw table counts & status_aktif distribution
	for _, tbl := range []string{"t_user_role", "t_org_outlet", "t_pameran", "t_produk", "t_customer"} {
		var cnt int64
		if err := pool.QueryRow(ctx, "SELECT COUNT(*) FROM public."+tbl).Scan(&cnt); err == nil {
			fmt.Printf("[COUNT] public.%-16s = %d\n", tbl, cnt)
		}
	}
	rows, err := pool.Query(ctx, `SELECT COALESCE(BTRIM(status_aktif::text), '<NULL>'), COUNT(*) FROM public.t_produk GROUP BY 1`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var v string
			var c int64
			if rows.Scan(&v, &c) == nil {
				fmt.Printf("[t_produk.status_aktif] %q -> %d rows\n", v, c)
			}
		}
	}
}
