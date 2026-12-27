package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"syspro-pos/backend/internal/config"
	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/handler"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/repository/postgres"
	"syspro-pos/backend/internal/service"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	cfg, err := config.Load()
	if err != nil {
		logger.Error("failed to load configuration", "error", err)
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	pool, err := database.NewPostgresPool(ctx, cfg)
	if err != nil {
		logger.Error("failed to connect to PostgreSQL", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	logger.Info("connected to PostgreSQL", "host", cfg.DBHost, "port", cfg.DBPort, "database", cfg.DBName)

	// Wire repositories
	healthChecker := postgres.NewHealthChecker(pool)
	userRepo := postgres.NewUserRepository(pool)
	userSessionRepo := postgres.NewUserSessionRepository(pool)
	outletRepo := postgres.NewOutletRepository(pool)
	pameranRepo := postgres.NewPameranRepository(pool)
	sessionRepo := postgres.NewSessionRepository(pool)
	productRepo := postgres.NewProductRepository(pool)
	promoRepo := postgres.NewPromoRepository(pool)
	salesRepo := postgres.NewSalesRepository(pool)
	backofficeRepo := postgres.NewBackofficeRepository(pool, salesRepo)
	integrationRepo := postgres.NewIntegrationRepository(pool)

	// Wire asynchronous DB system logger (public.t_system_log -> frmSystemLog)
	sysLogger := middleware.NewAsyncSystemLogger(backofficeRepo, logger)
	defer sysLogger.Close()
	sysLogger.Log(domain.SystemLogInsertInput{
		EventCategory: "SYSTEM",
		Username:      "system",
		ModuleName:    "SYSPro API Server",
		Description:   fmt.Sprintf("Server API aktif di port %s (DB: %s@%s:%s, env: %s)", cfg.AppPort, cfg.DBName, cfg.DBHost, cfg.DBPort, cfg.AppEnv),
	})

	// Wire WebSocket Customer Display hub
	displayHub := handler.NewDisplayHub(logger)
	displayWSHandler := handler.NewDisplayWSHandler(displayHub, cfg.CORSAllowedOrigins, logger)

	// Wire services
	jwtManager := service.NewJWTManager(cfg.JWTSecret, cfg.JWTExpiry(), cfg.JWTRefreshExpiry())
	authService := service.NewAuthService(userRepo, outletRepo, pameranRepo, jwtManager, logger)
	authService.SetUserSessionRepository(userSessionRepo)
	sessionService := service.NewSessionService(sessionRepo, outletRepo)
	productService := service.NewProductService(productRepo)
	repricingEngine := service.NewRepricingEngine(productRepo, promoRepo, outletRepo, pameranRepo, displayHub)
	qrisService := service.NewQRISService(displayHub)
	salesService := service.NewSalesService(salesRepo, outletRepo, pameranRepo, repricingEngine, displayHub)
	salesService.SetWebhookDispatcher(integrationRepo)

	hrisConnector := service.NewHRISConnectorService(integrationRepo, cfg.JWTSecret, logger)
	schedCtx, schedCancel := context.WithCancel(context.Background())
	defer schedCancel()
	go hrisConnector.StartScheduler(schedCtx)
	// Background worker: auto-cancel WAITING_PAYMENT bookings > 24h (when not paused) & release soft-booked stock
	go func(ctx context.Context) {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if cnt, err := backofficeRepo.ExpireOverdueEventBookings(ctx); err != nil {
					logger.Warn("event auto-expire check failed", "error", err)
				} else if cnt > 0 {
					logger.Info("auto-expired overdue event bookings & released stock", "count", cnt)
				}
			}
		}
	}(schedCtx)

	// Wire HTTP handlers & router
	handler.SetUploadBaseDir(cfg.UploadDir)
	logger.Info("configured upload directory", "upload_dir", handler.UploadBaseDir())
	pgRepo := postgres.NewPaymentGatewayRepository(pool)
	pgService := service.NewPaymentGatewayService(pgRepo, nil, cfg.JWTSecret, logger)
	pgHandler := handler.NewPaymentGatewayHandler(pgService)
	taRepo := postgres.NewTerminalAllowlistRepository(pool)
	taService := service.NewTerminalAllowlistService(taRepo, authService, logger)
	authService.SetTerminalAllowlistService(taService)
	taHandler := handler.NewTerminalAllowlistHandler(taService)
	giRepo := postgres.NewGoodsIssueRepository(pool)
	giService := service.NewGoodsIssueService(giRepo, authService)
	giHandler := handler.NewGoodsIssueHandler(giService)
	repricingEngine.SetBundleProvider(backofficeRepo)
	accRepo := postgres.NewAccountingRepository(pool)
	salesService.SetPOSAutoPoster(accRepo)
	accService := service.NewAccountingService(accRepo)
	accHandler := handler.NewAccountingHandler(accService)
	mediaRepo := postgres.NewMediaStorageRepository(pool)
	mediaService := service.NewMediaStorageService(mediaRepo, cfg.JWTSecret, handler.UploadBaseDir(), logger)
	mediaHandler := handler.NewMediaStorageHandler(mediaService, jwtManager)
	erpWorkflowRepo := postgres.NewERPWorkflowRepository(pool)
	erpWorkflowService := service.NewERPWorkflowService(erpWorkflowRepo)
	erpWorkflowHandler := handler.NewERPWorkflowHandler(erpWorkflowService)
	salesO2CRepo := postgres.NewSalesO2CRepository(pool, erpWorkflowRepo, accRepo)
	salesO2CService := service.NewSalesO2CService(salesO2CRepo)
	salesO2CHandler := handler.NewSalesO2CHandler(salesO2CService)
	procERPRepo := postgres.NewProcurementERPRepository(pool)
	procERPService := service.NewProcurementERPService(procERPRepo)
	procERPHandler := handler.NewProcurementERPHandler(procERPService)
	wmsEntRepo := postgres.NewWMSEnterpriseRepository(pool)
	wmsEntService := service.NewWMSEnterpriseService(wmsEntRepo)
	wmsEntHandler := handler.NewWMSEnterpriseHandler(wmsEntService)
	finCtrlRepo := postgres.NewFinanceControllingRepository(pool)
	finCtrlService := service.NewFinanceControllingService(finCtrlRepo)
	finCtrlHandler := handler.NewFinanceControllingHandler(finCtrlService)
	execBIRepo := postgres.NewExecutiveBIRepository(pool)
	execBIService := service.NewExecutiveBIService(execBIRepo)
	execBIHandler := handler.NewExecutiveBIHandler(execBIService)
	erpCoreDNARepo := postgres.NewERPCoreDNARepository(pool)
	erpCoreDNAService := service.NewERPCoreDNAService(erpCoreDNARepo)
	erpCoreDNAHandler := handler.NewERPCoreDNAHandler(erpCoreDNAService)
	erpCommercialRepo := postgres.NewERPCommercialRepository(pool)
	erpCommercialService := service.NewERPCommercialService(erpCommercialRepo)
	erpCommercialHandler := handler.NewERPCommercialHandler(erpCommercialService)
	erpPrintingOpsRepo := postgres.NewERPPrintingOpsRepository(pool)
	erpPrintingOpsService := service.NewERPPrintingOpsService(erpPrintingOpsRepo)
	erpPrintingOpsHandler := handler.NewERPPrintingOpsHandler(erpPrintingOpsService)
	erpMfgRepo := postgres.NewERPManufacturingRepository(pool)
	erpMfgService := service.NewERPManufacturingService(erpMfgRepo)
	erpMfgHandler := handler.NewERPManufacturingHandler(erpMfgService)
	erpPlanningDMSRepo := postgres.NewERPPlanningDMSRepository(pool)
	erpPlanningDMSService := service.NewERPPlanningDMSService(erpPlanningDMSRepo)
	erpPlanningDMSHandler := handler.NewERPPlanningDMSHandler(erpPlanningDMSService)
	erpFinEntRepo := postgres.NewERPFinanceEnterpriseRepository(pool)
	erpFinEntService := service.NewERPFinanceEnterpriseService(erpFinEntRepo)
	erpFinEntHandler := handler.NewERPFinanceEnterpriseHandler(erpFinEntService)
	erpMfgQualityRepo := postgres.NewERPMfgQualityRepository(pool)
	erpMfgQualityService := service.NewERPMfgQualityService(erpMfgQualityRepo)
	erpMfgQualityHandler := handler.NewERPMfgQualityHandler(erpMfgQualityService)
	erpComGrowthRepo := postgres.NewERPCommercialGrowthRepository(pool)
	erpComGrowthService := service.NewERPCommercialGrowthService(erpComGrowthRepo)
	erpComGrowthHandler := handler.NewERPCommercialGrowthHandler(erpComGrowthService)
	menuEval := middleware.NewLiveMenuAccessEvaluator(backofficeRepo, 30*time.Second)
	backofficeHandler := handler.NewBackofficeHandler(backofficeRepo)
	backofficeHandler.SetMenuAccessEvaluator(menuEval)

	router := handler.NewRouter(handler.RouterDeps{
		AppEnv:                   cfg.AppEnv,
		CORSAllowedOrigins:       cfg.CORSAllowedOrigins,
		Logger:                   logger,
		SystemLogger:             sysLogger,
		JWTManager:               jwtManager,
		UserSessionRepo:          userSessionRepo,
		MenuAccessEvaluator:      menuEval,
		IdempotencyStore:         middleware.NewMemoryIdempotencyStore(24 * time.Hour),
		HealthHandler:            handler.NewHealthHandlerWithRuntime(healthChecker, cfg.AppEnv, cfg.DBHost, cfg.DBPort, cfg.DBName),
		AuthHandler:              handler.NewAuthHandler(authService),
		SessionHandler:           handler.NewSessionHandler(sessionService),
		POSHandler:               handler.NewPOSHandler(productService, repricingEngine, qrisService),
		SalesHandler:             handler.NewSalesHandler(salesService, authService),
		BackofficeHandler:        backofficeHandler,
		IntegrationHandler:       handler.NewIntegrationHandler(integrationRepo, hrisConnector),
		PaymentGatewayHandler:    pgHandler,
		TerminalAllowlistHandler: taHandler,
		GoodsIssueHandler:        giHandler,
		AccountingHandler:        accHandler,
		MediaStorageHandler:      mediaHandler,
		ERPWorkflowHandler:       erpWorkflowHandler,
		SalesO2CHandler:          salesO2CHandler,
		ProcurementERPHandler:    procERPHandler,
		WMSEnterpriseHandler:     wmsEntHandler,
		FinanceControllingHandler: finCtrlHandler,
		ExecutiveBIHandler:        execBIHandler,
		ERPCoreDNAHandler:         erpCoreDNAHandler,
		ERPCommercialHandler:      erpCommercialHandler,
		ERPPrintingOpsHandler:     erpPrintingOpsHandler,
		ERPManufacturingHandler:   erpMfgHandler,
		ERPPlanningDMSHandler:     erpPlanningDMSHandler,
		ERPFinanceEnterpriseHandler: erpFinEntHandler,
		ERPMfgQualityHandler:        erpMfgQualityHandler,
		ERPCommercialGrowthHandler:  erpComGrowthHandler,
		DisplayWSHandler:            displayWSHandler,
	})

	srv := &http.Server{
		Addr:              fmt.Sprintf(":%s", cfg.AppPort),
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("starting SYSPro POS API server", "port", cfg.AppPort, "env", cfg.AppEnv)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-quit:
		logger.Info("shutdown signal received", "signal", sig.String())
	case err := <-errCh:
		logger.Error("server exited unexpectedly", "error", err)
		os.Exit(1)
	}

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
		os.Exit(1)
	}

	logger.Info("server stopped cleanly")
}
