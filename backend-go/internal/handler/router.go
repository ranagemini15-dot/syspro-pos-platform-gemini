package handler

import (
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type RouterDeps struct {
	AppEnv                   string
	CORSAllowedOrigins       []string
	Logger                   *slog.Logger
	SystemLogger             *middleware.AsyncSystemLogger
	JWTManager               *service.JWTManager
	UserSessionRepo          domain.UserSessionRepository
	IdempotencyStore         middleware.IdempotencyStore
	HealthHandler            *HealthHandler
	AuthHandler              *AuthHandler
	SessionHandler           *SessionHandler
	POSHandler               *POSHandler
	SalesHandler             *SalesHandler
	BackofficeHandler        *BackofficeHandler
	IntegrationHandler       *IntegrationHandler
	PaymentGatewayHandler    *PaymentGatewayHandler
	TerminalAllowlistHandler *TerminalAllowlistHandler
	GoodsIssueHandler        *GoodsIssueHandler
	AccountingHandler        *AccountingHandler
	MediaStorageHandler      *MediaStorageHandler
	ERPWorkflowHandler       *ERPWorkflowHandler
	SalesO2CHandler          *SalesO2CHandler
	ProcurementERPHandler    *ProcurementERPHandler
	WMSEnterpriseHandler     *WMSEnterpriseHandler
	FinanceControllingHandler *FinanceControllingHandler
	ExecutiveBIHandler        *ExecutiveBIHandler
	ERPCoreDNAHandler         *ERPCoreDNAHandler
	ERPCommercialHandler      *ERPCommercialHandler
	ERPPrintingOpsHandler     *ERPPrintingOpsHandler
	ERPManufacturingHandler   *ERPManufacturingHandler
	ERPPlanningDMSHandler     *ERPPlanningDMSHandler
	ERPFinanceEnterpriseHandler *ERPFinanceEnterpriseHandler
	ERPMfgQualityHandler        *ERPMfgQualityHandler
	ERPCommercialGrowthHandler  *ERPCommercialGrowthHandler
	DisplayWSHandler            *DisplayWSHandler
}

// NewRouter initializes the Gin engine, middleware chain, Stage 1 & Stage 2 /api/v1 routes,
// and real-time Customer Display WebSocket endpoint (/ws/display/:terminal_id).
func NewRouter(deps RouterDeps) *gin.Engine {
	if deps.AppEnv == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	idempStore := deps.IdempotencyStore
	if idempStore == nil {
		idempStore = middleware.NewMemoryIdempotencyStore(24 * time.Hour)
	}

	r := gin.New()
	if deps.SystemLogger != nil {
		r.Use(deps.SystemLogger.RecoveryMiddleware())
	} else {
		r.Use(gin.Recovery())
	}
	r.Use(middleware.CORS(deps.CORSAllowedOrigins))
	r.Use(middleware.RequestLogger(deps.Logger))
	if deps.SystemLogger != nil {
		r.Use(deps.SystemLogger.OperationAuditMiddleware())
	}
	if deps.MediaStorageHandler != nil {
		r.GET("/uploads/*filepath", deps.MediaStorageHandler.ServeLegacyUpload)
	} else {
		r.Static("/uploads", EnsureUploadBaseDir())
	}

	if deps.DisplayWSHandler != nil {
		r.GET("/ws/display/:terminal_id", deps.DisplayWSHandler.ServeWS)
	}

	v1 := r.Group("/api/v1")
	{
		// Public endpoints
		v1.GET("/health", deps.HealthHandler.Check)
		v1.POST("/auth/login", deps.AuthHandler.Login)
		v1.POST("/auth/login-pin", deps.AuthHandler.LoginPIN)
		v1.POST("/auth/refresh", deps.AuthHandler.Refresh)
		if deps.TerminalAllowlistHandler != nil {
			v1.GET("/auth/device/status", deps.TerminalAllowlistHandler.CheckDevice)
			v1.POST("/auth/device/enroll-pin", deps.TerminalAllowlistHandler.EnrollByPIN)
			v1.POST("/auth/device/enroll-code", deps.TerminalAllowlistHandler.EnrollByCode)
		}
		if deps.PaymentGatewayHandler != nil {
			v1.POST("/webhooks/payment/:provider", deps.PaymentGatewayHandler.HandleWebhook)
		}
		if deps.BackofficeHandler != nil {
			v1.GET("/branding", deps.BackofficeHandler.GetPublicBranding)
			v1.GET("/pos/cfd-signage", deps.BackofficeHandler.GetPublicCFDSignage)
			v1.GET("/pos/cfd-receipt/:kode", deps.BackofficeHandler.GetPublicReceipt)
			v1.POST("/pos/cfd-feedback", deps.BackofficeHandler.SubmitCFDFeedback)

			// Public Wisata Quran Landing Page & Kalender Reservasi (tanpa login)
			v1.GET("/public/wisata-quran/cms", deps.BackofficeHandler.GetPublicWisataQuranCMS)
			v1.GET("/public/wisata-quran/promotions", deps.BackofficeHandler.GetPublicWisataQuranPromos)
			v1.GET("/public/wisata-quran/calendar", deps.BackofficeHandler.GetPublicWisataQuranCalendar)
			v1.GET("/public/wisata-quran/visitor-categories", deps.BackofficeHandler.GetPublicVisitorCategories)
			v1.GET("/public/wisata-quran/visitor-categories/:id/visits", deps.BackofficeHandler.GetPublicVisitsByCategory)
			v1.POST("/public/wisata-quran/bookings", deps.BackofficeHandler.SubmitPublicWisataQuranBooking)
			v1.GET("/public/wisata-quran/bookings/:code", deps.BackofficeHandler.GetPublicBookingStatus)
			v1.POST("/public/wisata-quran/bookings/:code/reschedule-request", deps.BackofficeHandler.RequestPublicWisataQuranReschedule)
			v1.POST("/public/wisata-quran/bookings/:code/payment-proof", deps.BackofficeHandler.UploadPublicEventPaymentProof)
			v1.POST("/public/wisata-quran/bookings/:code/payment-confirmations", deps.BackofficeHandler.SubmitPublicEventPaymentConfirmation)

			// Public Contextual WhatsApp Support Contacts (Supervisor Outlet + Helpdesk IT)
			v1.GET("/public/support-contacts", deps.BackofficeHandler.GetPublicSupportContacts)
		}

		// Public/token-authenticated unified media serving endpoint (/api/v1/media/:uuid)
		if deps.MediaStorageHandler != nil {
			v1.GET("/media/:uuid", deps.MediaStorageHandler.ServeMedia)
		}

		// Open Integration Gateway (Multi-Tenant X-API-Key, docs/02-api-integrations/open-integration-hub-hris.md)
		if deps.IntegrationHandler != nil {
			integrations := v1.Group("/integrations")
			{
				integrations.POST(
					"/hris/employees/sync",
					middleware.APIKeyAuth(deps.IntegrationHandler.ClientFinder(), "hris:write"),
					deps.IntegrationHandler.SyncHRISEmployees,
				)
			}
		}

		// Protected endpoints (JWT required)
		protected := v1.Group("")
		if deps.UserSessionRepo != nil {
			protected.Use(middleware.JWTAuth(deps.JWTManager, deps.UserSessionRepo))
		} else {
			protected.Use(middleware.JWTAuth(deps.JWTManager))
		}
		{
			protected.GET("/auth/me", deps.AuthHandler.Me)
			protected.POST("/auth/verify-pin", deps.AuthHandler.VerifyPIN)
			protected.POST("/auth/logout", deps.AuthHandler.Logout)
			protected.POST("/auth/heartbeat", deps.AuthHandler.Heartbeat)
			protected.GET("/backoffice/device-sessions", middleware.RequireAdminOrDeveloper(), deps.AuthHandler.ListDeviceSessions)
			protected.POST("/backoffice/device-sessions/:sid/revoke", middleware.RequireAdminOrDeveloper(), deps.AuthHandler.RevokeDeviceSession)

			// Dynamic Multi-Provider Media & Hardcopy Document Storage (Admin/Dev settings + universal ERP attachments)
			if deps.MediaStorageHandler != nil {
				msAdmin := protected.Group("/backoffice/media-storage")
				msAdmin.Use(middleware.RequireAdminOrDeveloper())
				{
					msAdmin.GET("/profiles", deps.MediaStorageHandler.ListProfiles)
					msAdmin.POST("/profiles", deps.MediaStorageHandler.SaveProfile)
					msAdmin.POST("/profiles/:id/activate", deps.MediaStorageHandler.ActivateProfile)
					msAdmin.DELETE("/profiles/:id", deps.MediaStorageHandler.DeleteProfile)
					msAdmin.POST("/profiles/:id/test", deps.MediaStorageHandler.TestProfile)
					msAdmin.POST("/test-draft", deps.MediaStorageHandler.TestDraft)
					msAdmin.POST("/migrate", deps.MediaStorageHandler.Migrate)
				}

				erpAtt := protected.Group("/erp/attachments")
				{
					erpAtt.GET("", deps.MediaStorageHandler.ListAttachments)
					erpAtt.POST("", deps.MediaStorageHandler.UploadAttachment)
					erpAtt.DELETE("/:uuid", middleware.RequireAdminOrDeveloper(), deps.MediaStorageHandler.DeleteAttachment)
				}
			}

			// ERP Phase 1: Approval Matrix & Inbox, Document Flow Graph, Customer/Supplier Credit & Tax Master
			if deps.ERPWorkflowHandler != nil {
				wf := protected.Group("/erp/workflow")
				wf.Use(middleware.RequireBackofficeAccess())
				{
					wf.GET("/matrix", deps.ERPWorkflowHandler.ListMatrix)
					wf.POST("/matrix", middleware.RequireAdminOrDeveloper(), deps.ERPWorkflowHandler.SaveMatrix)
					wf.DELETE("/matrix/:id", middleware.RequireAdminOrDeveloper(), deps.ERPWorkflowHandler.DeleteMatrix)
					wf.POST("/matrix/simulate", deps.ERPWorkflowHandler.SimulateMatrix)

					wf.GET("/approvals", deps.ERPWorkflowHandler.ListApprovals)
					wf.GET("/approvals/:id", deps.ERPWorkflowHandler.GetApprovalDetail)
					wf.POST("/approvals", deps.ERPWorkflowHandler.SubmitApproval)
					wf.POST("/approvals/:id/action", deps.ERPWorkflowHandler.ActOnApproval)

					wf.GET("/doc-links", deps.ERPWorkflowHandler.ListDocLinks)
					wf.POST("/doc-links", deps.ERPWorkflowHandler.CreateDocLink)
					wf.DELETE("/doc-links/:id", middleware.RequireAdminOrDeveloper(), deps.ERPWorkflowHandler.DeleteDocLink)
					wf.GET("/doc-flow", deps.ERPWorkflowHandler.GetDocFlowGraph)

					wf.GET("/partners/customers", deps.ERPWorkflowHandler.ListCustomerCredits)
					wf.PUT("/partners/customers/:id/credit", middleware.RequireAdminOrDeveloper(), deps.ERPWorkflowHandler.UpdateCustomerCredit)
					wf.POST("/partners/customers/credit-check", deps.ERPWorkflowHandler.CheckCustomerCredit)
					wf.GET("/partners/suppliers", deps.ERPWorkflowHandler.ListSupplierTaxProfiles)
					wf.PUT("/partners/suppliers/:code/tax-bank", middleware.RequireAdminOrDeveloper(), deps.ERPWorkflowHandler.UpdateSupplierTaxProfile)
				}
			}

			// ERP Phase 2: Order-to-Cash (O2C) B2B — SQ -> SO -> DO -> AR Invoice & Sales Return / CN
			if deps.SalesO2CHandler != nil {
				o2c := protected.Group("/erp/o2c")
				o2c.Use(middleware.RequireBackofficeAccess())
				{
					o2c.GET("/quotations", deps.SalesO2CHandler.ListQuotations)
					o2c.GET("/quotations/:id", deps.SalesO2CHandler.GetQuotation)
					o2c.POST("/quotations", deps.SalesO2CHandler.CreateQuotation)
					o2c.PATCH("/quotations/:id/status", deps.SalesO2CHandler.UpdateQuotationStatus)
					o2c.POST("/quotations/:id/convert-to-so", deps.SalesO2CHandler.ConvertQuotationToSO)

					o2c.GET("/orders", deps.SalesO2CHandler.ListSalesOrders)
					o2c.GET("/orders/:id", deps.SalesO2CHandler.GetSalesOrder)
					o2c.POST("/orders", deps.SalesO2CHandler.CreateSalesOrder)
					o2c.POST("/orders/:id/confirm", deps.SalesO2CHandler.ConfirmSalesOrder)
					o2c.POST("/orders/:id/cancel", deps.SalesO2CHandler.CancelSalesOrder)

					o2c.GET("/delivery-orders", deps.SalesO2CHandler.ListDeliveryOrders)
					o2c.GET("/delivery-orders/:id", deps.SalesO2CHandler.GetDeliveryOrder)
					o2c.POST("/delivery-orders", deps.SalesO2CHandler.CreateDeliveryOrder)
					o2c.POST("/delivery-orders/:id/ship", deps.SalesO2CHandler.ShipDeliveryOrder)
					o2c.POST("/delivery-orders/:id/deliver", deps.SalesO2CHandler.MarkDeliveryOrderDelivered)
					o2c.POST("/delivery-orders/:id/create-invoice", deps.SalesO2CHandler.ConvertDOToARInvoice)

					o2c.GET("/returns", deps.SalesO2CHandler.ListSalesReturnCNs)
					o2c.GET("/returns/:id", deps.SalesO2CHandler.GetSalesReturnCN)
					o2c.POST("/returns", deps.SalesO2CHandler.CreateSalesReturnCN)
					o2c.POST("/returns/:id/post", deps.SalesO2CHandler.PostSalesReturnCN)
				}
			}

			// ERP Phase 3: Procure-to-Pay (P2P) — PR -> RFQ -> PO -> RTV/DN & Landed Cost
			if deps.ProcurementERPHandler != nil {
				p2p := protected.Group("/erp/p2p")
				p2p.Use(middleware.RequireBackofficeAccess())
				{
					p2p.GET("/prs", deps.ProcurementERPHandler.ListPRs)
					p2p.GET("/prs/:id", deps.ProcurementERPHandler.GetPR)
					p2p.POST("/prs", deps.ProcurementERPHandler.CreatePR)
					p2p.POST("/prs/:id/approve", deps.ProcurementERPHandler.ApprovePR)
					p2p.POST("/prs/:id/cancel", deps.ProcurementERPHandler.CancelPR)
					p2p.POST("/prs/:id/convert-to-po", deps.ProcurementERPHandler.ConvertPRToPO)
					p2p.POST("/prs/:id/convert-to-rfq", deps.ProcurementERPHandler.ConvertPRToRFQ)

					p2p.GET("/rfqs", deps.ProcurementERPHandler.ListRFQs)
					p2p.GET("/rfqs/:id", deps.ProcurementERPHandler.GetRFQ)
					p2p.POST("/rfqs", deps.ProcurementERPHandler.CreateRFQ)
					p2p.POST("/rfqs/:id/quotes", deps.ProcurementERPHandler.AddRFQQuote)
					p2p.POST("/rfqs/:id/award", deps.ProcurementERPHandler.AwardRFQ)

					p2p.GET("/returns", deps.ProcurementERPHandler.ListReturns)
					p2p.GET("/returns/:id", deps.ProcurementERPHandler.GetReturn)
					p2p.POST("/returns", deps.ProcurementERPHandler.CreateReturn)
					p2p.POST("/returns/:id/post", deps.ProcurementERPHandler.PostReturn)

					p2p.GET("/landed-costs", deps.ProcurementERPHandler.ListLandedCosts)
					p2p.GET("/landed-costs/:id", deps.ProcurementERPHandler.GetLandedCost)
					p2p.POST("/landed-costs", deps.ProcurementERPHandler.CreateLandedCost)
					p2p.POST("/landed-costs/:id/post", deps.ProcurementERPHandler.PostLandedCost)
				}
			}

			// ERP Phase 4: WMS Enterprise — Lot/Batch FEFO, ATP/Reservation, Putaway/QC, Bin Move, Wave Pick/Pack & Replenishment
			if deps.WMSEnterpriseHandler != nil {
				wms := protected.Group("/erp/wms")
				wms.Use(middleware.RequireBackofficeAccess())
				{
					wms.GET("/lots", deps.WMSEnterpriseHandler.ListLots)
					wms.POST("/lots", deps.WMSEnterpriseHandler.UpsertLot)
					wms.PATCH("/lots/:id/qc", deps.WMSEnterpriseHandler.UpdateLotQC)

					wms.GET("/atp", deps.WMSEnterpriseHandler.ListATPSummary)
					wms.GET("/reservations", deps.WMSEnterpriseHandler.ListReservations)
					wms.POST("/reservations", deps.WMSEnterpriseHandler.CreateReservation)
					wms.POST("/reservations/:id/release", deps.WMSEnterpriseHandler.ReleaseReservation)

					wms.GET("/putaway", deps.WMSEnterpriseHandler.ListPutawayTasks)
					wms.POST("/putaway", deps.WMSEnterpriseHandler.CreatePutawayTask)
					wms.POST("/putaway/:id/complete", deps.WMSEnterpriseHandler.CompletePutawayTask)

					wms.GET("/bin-moves", deps.WMSEnterpriseHandler.ListBinMoves)
					wms.POST("/bin-moves", deps.WMSEnterpriseHandler.CreateBinMove)

					wms.GET("/waves", deps.WMSEnterpriseHandler.ListPickWaves)
					wms.GET("/waves/:id", deps.WMSEnterpriseHandler.GetPickWave)
					wms.POST("/waves", deps.WMSEnterpriseHandler.CreatePickWave)
					wms.POST("/waves/:id/confirm", deps.WMSEnterpriseHandler.ConfirmPickWave)

					wms.GET("/replenishment/rules", deps.WMSEnterpriseHandler.ListReplenishmentRules)
					wms.POST("/replenishment/rules", deps.WMSEnterpriseHandler.UpsertReplenishmentRule)
					wms.DELETE("/replenishment/rules/:id", deps.WMSEnterpriseHandler.DeleteReplenishmentRule)
					wms.GET("/replenishment/suggestions", deps.WMSEnterpriseHandler.ScanReplenishmentSuggestions)
					wms.POST("/replenishment/generate-pr", deps.WMSEnterpriseHandler.GeneratePRFromReplenishment)
				}
			}

			// ERP Phase 5: Finance & Controlling — Budget/Variance, Bank Statement Auto-Reconcile, Inter-Company/Consolidation & Tax Center
			if deps.FinanceControllingHandler != nil {
				fc := protected.Group("/erp/controlling")
				fc.Use(middleware.RequireBackofficeAccess())
				{
					fc.GET("/budgets", deps.FinanceControllingHandler.ListBudgets)
					fc.GET("/budgets/:id", deps.FinanceControllingHandler.GetBudget)
					fc.POST("/budgets", deps.FinanceControllingHandler.CreateBudget)
					fc.PATCH("/budgets/:id/status", deps.FinanceControllingHandler.UpdateBudgetStatus)
					fc.GET("/budgets/:id/variance", deps.FinanceControllingHandler.GetBudgetVarianceReport)

					fc.GET("/bank-statements", deps.FinanceControllingHandler.ListBankStatements)
					fc.GET("/bank-statements/:id", deps.FinanceControllingHandler.GetBankStatement)
					fc.POST("/bank-statements/import", deps.FinanceControllingHandler.ImportBankStatement)
					fc.POST("/bank-statements/:id/auto-reconcile", deps.FinanceControllingHandler.AutoReconcileBankStatement)
					fc.POST("/bank-statements/lines/:line_id/match", deps.FinanceControllingHandler.ManualMatchStatementLine)

					fc.GET("/intercompany", deps.FinanceControllingHandler.ListInterCompanyTxs)
					fc.POST("/intercompany", deps.FinanceControllingHandler.CreateInterCompanyTx)
					fc.POST("/intercompany/:id/settle", deps.FinanceControllingHandler.SettleInterCompanyTx)

					fc.GET("/consolidation", deps.FinanceControllingHandler.GetConsolidationReport)

					fc.GET("/tax-center", deps.FinanceControllingHandler.GetTaxCenterSummary)
					fc.GET("/tax-center/export-csv", deps.FinanceControllingHandler.ExportTaxCenterCSV)
				}
			}

			// ERP Phase 6: POS <-> ERP ATP Sync (Cashier-safe /pos/atp) & Executive BI Command Center (/erp/bi)
			if deps.ExecutiveBIHandler != nil {
				posATP := protected.Group("/pos/atp")
				{
					posATP.GET("/check", deps.ExecutiveBIHandler.CheckPOSATP)
					posATP.POST("/check-batch", deps.ExecutiveBIHandler.CheckPOSATPBatch)
				}

				bi := protected.Group("/erp/bi")
				bi.Use(middleware.RequireBackofficeAccess())
				{
					bi.GET("/overview", deps.ExecutiveBIHandler.GetExecutiveOverview)
					bi.GET("/snapshots", deps.ExecutiveBIHandler.ListKPISnapshots)
					bi.POST("/snapshots", deps.ExecutiveBIHandler.CaptureKPISnapshot)
					bi.GET("/atp-sync/drift", deps.ExecutiveBIHandler.ListPOSATPDrift)
					bi.POST("/atp-sync/run", deps.ExecutiveBIHandler.RunPOSATPSync)
					bi.GET("/atp-sync/logs", deps.ExecutiveBIHandler.ListPOSATPSyncLogs)
				}
			}

			// ERP Phase 7A: Core DNA Enterprise Upgrade (44-Key Matrix, Sub-Account, Pricelist, WH Gov/Assembly, Std Cost)
			if deps.ERPCoreDNAHandler != nil {
				dna := protected.Group("/erp/core-dna")
				dna.Use(middleware.RequireBackofficeAccess())
				{
					dna.GET("/sub-accounts", deps.ERPCoreDNAHandler.ListSubAccounts)
					dna.POST("/sub-accounts", middleware.RequireAdminOrDeveloper(), deps.ERPCoreDNAHandler.UpsertSubAccount)

					dna.GET("/posting-keys", deps.ERPCoreDNAHandler.ListPostingKeyCatalog)
					dna.GET("/product-line-postings", deps.ERPCoreDNAHandler.ListProductLinePostings)
					dna.PUT("/product-line-postings", middleware.RequireAdminOrDeveloper(), deps.ERPCoreDNAHandler.BatchUpsertProductLinePostings)

					dna.GET("/pricelists", deps.ERPCoreDNAHandler.ListPriceLists)
					dna.GET("/pricelists/:id", deps.ERPCoreDNAHandler.GetPriceList)
					dna.POST("/pricelists", middleware.RequirePermission("can_manage_inventory"), deps.ERPCoreDNAHandler.UpsertPriceList)
					dna.POST("/pricelists/:id/items", middleware.RequirePermission("can_manage_inventory"), deps.ERPCoreDNAHandler.UpsertPriceListItem)
					dna.DELETE("/pricelists/:id/items/:itemId", middleware.RequirePermission("can_manage_inventory"), deps.ERPCoreDNAHandler.DeletePriceListItem)
					dna.POST("/pricelists/evaluate", deps.ERPCoreDNAHandler.EvaluatePricelist)

					dna.GET("/warehouse-governance", deps.ERPCoreDNAHandler.ListWarehouseGovernance)
					dna.PATCH("/warehouse-governance/:id", middleware.RequirePermission("can_manage_inventory"), deps.ERPCoreDNAHandler.UpdateWarehouseGovernance)

					dna.GET("/assemblies", deps.ERPCoreDNAHandler.ListWMSAssemblies)
					dna.GET("/assemblies/:id", deps.ERPCoreDNAHandler.GetWMSAssembly)
					dna.POST("/assemblies", middleware.RequirePermission("can_manage_inventory"), deps.ERPCoreDNAHandler.CreateWMSAssembly)
					dna.POST("/assemblies/:id/post", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPCoreDNAHandler.PostWMSAssembly)

					dna.GET("/std-cost-runs", deps.ERPCoreDNAHandler.ListStdCostRuns)
					dna.GET("/std-cost-runs/:id", deps.ERPCoreDNAHandler.GetStdCostRun)
					dna.POST("/std-cost-runs/generate", middleware.RequireAdminOrDeveloper(), deps.ERPCoreDNAHandler.GenerateStdCostRun)
					dna.PATCH("/std-cost-runs/:id/items/:itemId", middleware.RequireAdminOrDeveloper(), deps.ERPCoreDNAHandler.UpdateStdCostItemDecision)
					dna.POST("/std-cost-runs/:id/post", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCoreDNAHandler.PostStdCostRun)
				}
			}

			// ERP Phase 7B: Commercial O2C/P2P, Marketplace Settlement, Giro/Cek Mundur & CoreTax
			if deps.ERPCommercialHandler != nil {
				com := protected.Group("/erp/commercial")
				com.Use(middleware.RequireBackofficeAccess())
				{
					com.GET("/so-schedules", deps.ERPCommercialHandler.ListSOSchedules)
					com.POST("/so-schedules", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialHandler.CreateSOSchedule)
					com.GET("/po-schedules", deps.ERPCommercialHandler.ListPOSchedules)
					com.POST("/po-schedules", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialHandler.CreatePOSchedule)

					com.GET("/unbilled-dos", deps.ERPCommercialHandler.ListUnbilledDOs)
					com.POST("/consolidate-ar", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialHandler.ConsolidateDOsToARInvoice)
					com.GET("/unbilled-grns", deps.ERPCommercialHandler.ListUnbilledGRNs)
					com.POST("/consolidate-ap", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialHandler.ConsolidateGRNsToAPBill)

					com.GET("/marketplace/batches", deps.ERPCommercialHandler.ListMktBatches)
					com.GET("/marketplace/batches/:id", deps.ERPCommercialHandler.GetMktBatch)
					com.POST("/marketplace/batches", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.CreateMktBatch)
					com.POST("/marketplace/batches/import-csv", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.ImportMktBatchCSV)
					com.POST("/marketplace/batches/:id/post", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialHandler.PostMktBatch)

					com.GET("/giros", deps.ERPCommercialHandler.ListGiros)
					com.GET("/giros/:id", deps.ERPCommercialHandler.GetGiro)
					com.POST("/giros", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.CreateGiro)
					com.POST("/giros/:id/deposit", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.DepositGiro)
					com.POST("/giros/:id/clear", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialHandler.ClearGiro)
					com.POST("/giros/:id/bounce", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.BounceGiro)

					com.GET("/tax-series", deps.ERPCommercialHandler.ListTaxSeries)
					com.POST("/tax-series", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.CreateTaxSeries)
					com.GET("/tax-invoices", deps.ERPCommercialHandler.ListTaxInvoices)
					com.POST("/tax-invoices/issue", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialHandler.IssueTaxInvoice)
					com.POST("/tax-invoices/:id/replace", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.ReplaceTaxInvoice)
					com.POST("/tax-invoices/:id/cancel", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialHandler.CancelTaxInvoice)
					com.GET("/tax-invoices/export-coretax-xml", deps.ERPCommercialHandler.ExportCoreTaxXML)
				}
			}

			// ERP Phase 7C: Printing Cost Estimator, Internal Material Request (PB) & Unplanned Receipt/Issue (RIU)
			if deps.ERPPrintingOpsHandler != nil {
				pop := protected.Group("/erp/printing-ops")
				pop.Use(middleware.RequireBackofficeAccess())
				{
					pop.POST("/estimates/preview", deps.ERPPrintingOpsHandler.PreviewEstimate)
					pop.GET("/estimates", deps.ERPPrintingOpsHandler.ListPrintEstimates)
					pop.GET("/estimates/:id", deps.ERPPrintingOpsHandler.GetPrintEstimate)
					pop.POST("/estimates", middleware.RequirePermission("can_manage_inventory"), deps.ERPPrintingOpsHandler.CreatePrintEstimate)
					pop.POST("/estimates/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPPrintingOpsHandler.ApprovePrintEstimate)
					pop.POST("/estimates/:id/convert-sq", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPPrintingOpsHandler.ConvertPrintEstimateToSQ)

					pop.GET("/pb", deps.ERPPrintingOpsHandler.ListPBs)
					pop.GET("/pb/:id", deps.ERPPrintingOpsHandler.GetPB)
					pop.POST("/pb", middleware.RequirePermission("can_manage_inventory"), deps.ERPPrintingOpsHandler.CreatePB)
					pop.POST("/pb/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPPrintingOpsHandler.ApprovePB)
					pop.POST("/pb/:id/pack", middleware.RequirePermission("can_manage_inventory"), deps.ERPPrintingOpsHandler.PackPB)
					pop.POST("/pb/:id/issue", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPPrintingOpsHandler.IssuePB)

					pop.GET("/riu", deps.ERPPrintingOpsHandler.ListRIUs)
					pop.GET("/riu/:id", deps.ERPPrintingOpsHandler.GetRIU)
					pop.POST("/riu", middleware.RequirePermission("can_manage_inventory"), deps.ERPPrintingOpsHandler.CreateRIU)
					pop.POST("/riu/:id/post", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPPrintingOpsHandler.PostRIU)
				}
			}

			// ERP Phase 7D: Manufacturing Core (BOM, Routing, WO/WOCI/WOR), Shop-Floor OEE & CMMS
			if deps.ERPManufacturingHandler != nil {
				mfg := protected.Group("/erp/manufacturing")
				mfg.Use(middleware.RequireBackofficeAccess())
				{
					mfg.GET("/boms", deps.ERPManufacturingHandler.ListBOMs)
					mfg.GET("/boms/:id", deps.ERPManufacturingHandler.GetBOM)
					mfg.POST("/boms", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.CreateBOM)

					mfg.GET("/work-centers", deps.ERPManufacturingHandler.ListWorkCenters)
					mfg.POST("/work-centers", middleware.RequireAdminOrDeveloper(), deps.ERPManufacturingHandler.UpsertWorkCenter)

					mfg.GET("/routings", deps.ERPManufacturingHandler.ListRoutings)
					mfg.POST("/routings", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.CreateRouting)

					mfg.GET("/work-orders", deps.ERPManufacturingHandler.ListWorkOrders)
					mfg.GET("/work-orders/:id", deps.ERPManufacturingHandler.GetWorkOrder)
					mfg.POST("/work-orders", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.CreateWorkOrder)
					mfg.POST("/work-orders/:id/release", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.ReleaseWorkOrder)
					mfg.POST("/work-orders/:id/issue-materials", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPManufacturingHandler.IssueWOMaterials)
					mfg.POST("/work-orders/:id/receive-output", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPManufacturingHandler.ReceiveWOOutput)

					mfg.GET("/shopfloor-logs", deps.ERPManufacturingHandler.ListShopFloorLogs)
					mfg.POST("/shopfloor-logs", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.RecordShopFloorLog)

					mfg.GET("/cmms/machines", deps.ERPManufacturingHandler.ListMachines)
					mfg.POST("/cmms/machines", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.UpsertMachine)
					mfg.GET("/cmms/pm-schedules", deps.ERPManufacturingHandler.ListPMSchedules)
					mfg.POST("/cmms/pm-schedules", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.CreatePMSchedule)
					mfg.GET("/cmms/maint-wos", deps.ERPManufacturingHandler.ListMaintWOs)
					mfg.POST("/cmms/maint-wos", middleware.RequirePermission("can_manage_inventory"), deps.ERPManufacturingHandler.CreateMaintWO)
					mfg.POST("/cmms/maint-wos/:id/complete", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPManufacturingHandler.CompleteMaintWO)
				}
			}

			// ERP Phase 7E: Closed-Loop MRP, CRP Heatmap, Cash Request + Budget Hard-Limit, DMS Revisions & Universal Comments
			if deps.ERPPlanningDMSHandler != nil {
				pln := protected.Group("/erp/planning-dms")
				pln.Use(middleware.RequireBackofficeAccess())
				{
					pln.GET("/mrp/policies", deps.ERPPlanningDMSHandler.ListMRPPolicies)
					pln.POST("/mrp/policies", middleware.RequirePermission("can_manage_inventory"), deps.ERPPlanningDMSHandler.UpsertMRPPolicy)
					pln.GET("/mrp/runs", deps.ERPPlanningDMSHandler.ListMRPRuns)
					pln.GET("/mrp/runs/:id", deps.ERPPlanningDMSHandler.GetMRPRun)
					pln.POST("/mrp/runs/execute", middleware.RequirePermission("can_manage_inventory"), deps.ERPPlanningDMSHandler.ExecuteMRPRun)
					pln.POST("/mrp/planned-orders/:id/release", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPPlanningDMSHandler.ReleaseMRPPlannedOrder)
					pln.GET("/crp/heatmap", deps.ERPPlanningDMSHandler.GetCRPCapacityHeatmap)

					pln.GET("/cash-requests", deps.ERPPlanningDMSHandler.ListCashRequests)
					pln.POST("/cash-requests", deps.ERPPlanningDMSHandler.CreateCashRequest)
					pln.POST("/cash-requests/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPPlanningDMSHandler.ApproveCashRequest)
					pln.POST("/cash-requests/:id/disburse", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPPlanningDMSHandler.DisburseCashRequest)
					pln.POST("/cash-requests/:id/reject", middleware.RequireAdminOrDeveloper(), deps.ERPPlanningDMSHandler.RejectCashRequest)

					pln.GET("/dms/documents", deps.ERPPlanningDMSHandler.ListDMSDocuments)
					pln.GET("/dms/documents/:id", deps.ERPPlanningDMSHandler.GetDMSDocument)
					pln.POST("/dms/documents", middleware.RequirePermission("can_manage_inventory"), deps.ERPPlanningDMSHandler.CreateDMSDocument)
					pln.POST("/dms/documents/:id/revisions", middleware.RequirePermission("can_manage_inventory"), deps.ERPPlanningDMSHandler.AddDMSRevision)

					pln.GET("/comments", deps.ERPPlanningDMSHandler.ListDocComments)
					pln.POST("/comments", deps.ERPPlanningDMSHandler.AddDocComment)
				}
			}

			// ERP Phase 8A: Finance Enterprise (Fixed Assets, Multi-Currency/Forex, Cash Advance, Cross-Budget, Cash Flow & Rosetta)
			if deps.ERPFinanceEnterpriseHandler != nil {
				fe := protected.Group("/erp/finance-enterprise")
				fe.Use(middleware.RequireBackofficeAccess())
				{
					fe.GET("/assets", deps.ERPFinanceEnterpriseHandler.ListFAAssets)
					fe.GET("/assets/:id", deps.ERPFinanceEnterpriseHandler.GetFAAsset)
					fe.POST("/assets", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.CreateFAAsset)
					fe.POST("/assets/:id/move", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.MoveFAAsset)
					fe.POST("/assets/:id/dispose", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.DisposeFAAsset)
					fe.GET("/depreciation-runs", deps.ERPFinanceEnterpriseHandler.ListFADepreciationRuns)
					fe.POST("/depreciation-runs/execute", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.RunMonthlyDepreciation)

					fe.GET("/currencies", deps.ERPFinanceEnterpriseHandler.ListCurrencies)
					fe.POST("/currencies", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.UpsertCurrency)
					fe.GET("/exchange-rates", deps.ERPFinanceEnterpriseHandler.ListExchangeRates)
					fe.POST("/exchange-rates", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.UpsertExchangeRate)
					fe.GET("/exchange-rates/resolve", deps.ERPFinanceEnterpriseHandler.ResolveExchangeRate)
					fe.GET("/forex-revals", deps.ERPFinanceEnterpriseHandler.ListForexRevals)
					fe.POST("/forex-revals/execute", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.RunForexRevaluation)

					fe.GET("/cash-advances", deps.ERPFinanceEnterpriseHandler.ListCashAdvances)
					fe.POST("/cash-advances", deps.ERPFinanceEnterpriseHandler.CreateCashAdvance)
					fe.POST("/cash-advances/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.ApproveCashAdvance)
					fe.POST("/cash-advances/:id/disburse", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.DisburseCashAdvance)
					fe.POST("/cash-advances/:id/settle", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.SettleCashAdvance)
					fe.POST("/cash-advances/:id/reject", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.RejectCashAdvance)

					fe.GET("/cross-budgets", deps.ERPFinanceEnterpriseHandler.ListCrossBudgets)
					fe.POST("/cross-budgets", deps.ERPFinanceEnterpriseHandler.CreateCrossBudget)
					fe.POST("/cross-budgets/:id/approve", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPFinanceEnterpriseHandler.ApproveCrossBudget)
					fe.POST("/cross-budgets/:id/reject", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.RejectCrossBudget)

					fe.GET("/cf-rules", deps.ERPFinanceEnterpriseHandler.ListCFRules)
					fe.POST("/cf-rules", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.UpsertCFRule)
					fe.DELETE("/cf-rules/:id", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.DeleteCFRule)
					fe.GET("/cashflow-report", deps.ERPFinanceEnterpriseHandler.GenerateCashFlowReport)

					fe.GET("/rosetta/groups", deps.ERPFinanceEnterpriseHandler.ListRosettaGroups)
					fe.POST("/rosetta/groups", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.UpsertRosettaGroup)
					fe.POST("/rosetta/rules", middleware.RequireAdminOrDeveloper(), deps.ERPFinanceEnterpriseHandler.AddRosettaRule)
					fe.GET("/rosetta/report", deps.ERPFinanceEnterpriseHandler.GenerateRosettaReport)
				}
			}

			// ERP Phase 8B: Printing Rate Masters, BOM Advanced/Pareto, CMMS Pro & QMS (IQC/IPQC/FQC/NCR)
			if deps.ERPMfgQualityHandler != nil {
				mq := protected.Group("/erp/mfg-quality")
				mq.Use(middleware.RequireBackofficeAccess())
				{
					mq.GET("/prn-rates/papers", deps.ERPMfgQualityHandler.ListPrnPapers)
					mq.POST("/prn-rates/papers", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnPaper)
					mq.GET("/prn-rates/plates", deps.ERPMfgQualityHandler.ListPrnPlates)
					mq.POST("/prn-rates/plates", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnPlate)
					mq.GET("/prn-rates/impositions", deps.ERPMfgQualityHandler.ListPrnImpositions)
					mq.POST("/prn-rates/impositions", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnImposition)
					mq.GET("/prn-rates/finishings", deps.ERPMfgQualityHandler.ListPrnFinishings)
					mq.POST("/prn-rates/finishings", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnFinishing)
					mq.GET("/prn-rates/bop-btkl", deps.ERPMfgQualityHandler.ListPrnBOPBTKL)
					mq.POST("/prn-rates/bop-btkl", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnBOPBTKL)
					mq.GET("/prn-rates/moq-tiers", deps.ERPMfgQualityHandler.ListPrnMOQTiers)
					mq.POST("/prn-rates/moq-tiers", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertPrnMOQTier)

					mq.GET("/bom-substitutes", deps.ERPMfgQualityHandler.ListBOMSubstitutes)
					mq.POST("/bom-substitutes", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertBOMSubstitute)
					mq.GET("/bom-where-used", deps.ERPMfgQualityHandler.GetBOMWhereUsed)
					mq.POST("/bom-simulate-pick", deps.ERPMfgQualityHandler.SimulateBOMPickList)
					mq.GET("/tools", deps.ERPMfgQualityHandler.ListMfgTools)
					mq.POST("/tools", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertMfgTool)
					mq.GET("/reason-codes", deps.ERPMfgQualityHandler.ListMfgReasonCodes)
					mq.POST("/reason-codes", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpsertMfgReasonCode)
					mq.GET("/downtime-pareto", deps.ERPMfgQualityHandler.GetDowntimePareto)

					mq.GET("/cmms/pm-templates", deps.ERPMfgQualityHandler.ListCMMSPMTemplates)
					mq.POST("/cmms/pm-templates", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.CreateCMMSPMTemplate)
					mq.GET("/cmms/meter-logs", deps.ERPMfgQualityHandler.ListCMMSMeterLogs)
					mq.POST("/cmms/meter-logs", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.RecordCMMSMeterLog)
					mq.GET("/cmms/pm-triggers", deps.ERPMfgQualityHandler.CheckCMMSPMTriggers)

					mq.GET("/qms/inspections", deps.ERPMfgQualityHandler.ListQMSInspections)
					mq.GET("/qms/inspections/:id", deps.ERPMfgQualityHandler.GetQMSInspection)
					mq.POST("/qms/inspections", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.CreateQMSInspection)
					mq.GET("/qms/ncrs", deps.ERPMfgQualityHandler.ListQMSNCRs)
					mq.POST("/qms/ncrs", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.CreateQMSNCR)
					mq.PATCH("/qms/ncrs/:id/capa", middleware.RequirePermission("can_manage_inventory"), deps.ERPMfgQualityHandler.UpdateQMSNCRCAPA)
					mq.POST("/qms/ncrs/:id/close", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPMfgQualityHandler.CloseQMSNCR)
				}
			}

			// ERP Phase 8C: Project/BOQ->PR, Sales Plan/Funnel, Royalty/Incentive & Smart Logistics (QR/RFID)
			if deps.ERPCommercialGrowthHandler != nil {
				cg := protected.Group("/erp/commercial-growth")
				cg.Use(middleware.RequireBackofficeAccess())
				{
					cg.GET("/projects", deps.ERPCommercialGrowthHandler.ListProjects)
					cg.POST("/projects", deps.ERPCommercialGrowthHandler.CreateProject)
					cg.GET("/boqs", deps.ERPCommercialGrowthHandler.ListBOQs)
					cg.GET("/boqs/:id", deps.ERPCommercialGrowthHandler.GetBOQ)
					cg.POST("/boqs", deps.ERPCommercialGrowthHandler.CreateBOQ)
					cg.POST("/boqs/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialGrowthHandler.ApproveBOQ)
					cg.POST("/boqs/:id/generate-pr", middleware.RequirePermission("can_manage_inventory"), middleware.Idempotency(idempStore, false), deps.ERPCommercialGrowthHandler.GeneratePRFromBOQ)
					cg.GET("/marketing-orders", deps.ERPCommercialGrowthHandler.ListMarketingOrders)
					cg.POST("/marketing-orders", deps.ERPCommercialGrowthHandler.CreateMarketingOrder)

					cg.GET("/sales-plans", deps.ERPCommercialGrowthHandler.ListSalesPlans)
					cg.GET("/sales-plans/:id", deps.ERPCommercialGrowthHandler.GetSalesPlan)
					cg.POST("/sales-plans", deps.ERPCommercialGrowthHandler.CreateSalesPlan)
					cg.POST("/sales-plans/:id/import-csv", deps.ERPCommercialGrowthHandler.ImportSalesPlanCSV)
					cg.GET("/funnel-leads", deps.ERPCommercialGrowthHandler.ListFunnelLeads)
					cg.POST("/funnel-leads", deps.ERPCommercialGrowthHandler.CreateFunnelLead)
					cg.PATCH("/funnel-leads/:id/stage", deps.ERPCommercialGrowthHandler.UpdateFunnelStage)

					cg.GET("/royalty-rules", deps.ERPCommercialGrowthHandler.ListRoyaltyRules)
					cg.POST("/royalty-rules", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialGrowthHandler.UpsertRoyaltyRule)
					cg.GET("/royalty-runs", deps.ERPCommercialGrowthHandler.ListRoyaltyRuns)
					cg.GET("/royalty-runs/:id", deps.ERPCommercialGrowthHandler.GetRoyaltyRun)
					cg.POST("/royalty-runs/generate", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialGrowthHandler.GenerateRoyaltyRun)
					cg.POST("/royalty-runs/:id/approve", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialGrowthHandler.ApproveRoyaltyRun)
					cg.GET("/incentive-rules", deps.ERPCommercialGrowthHandler.ListIncentiveRules)
					cg.POST("/incentive-rules", middleware.RequireAdminOrDeveloper(), deps.ERPCommercialGrowthHandler.UpsertIncentiveRule)
					cg.GET("/incentive-runs", deps.ERPCommercialGrowthHandler.ListIncentiveRuns)
					cg.POST("/incentive-runs/generate", middleware.RequireAdminOrDeveloper(), middleware.Idempotency(idempStore, false), deps.ERPCommercialGrowthHandler.GenerateIncentiveRun)

					cg.GET("/sub-locations", deps.ERPCommercialGrowthHandler.ListSubLocations)
					cg.POST("/sub-locations", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialGrowthHandler.UpsertSubLocation)
					cg.GET("/qr-labels/batch", deps.ERPCommercialGrowthHandler.ListQRLabels)
					cg.POST("/qr-labels/batch", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialGrowthHandler.GenerateQRLabelsBatch)
					cg.POST("/qr-labels/mark-printed", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialGrowthHandler.MarkQRLabelsPrinted)
					cg.GET("/scan-audits", deps.ERPCommercialGrowthHandler.ListScanAuditLogs)
					cg.POST("/scan-audits", middleware.RequirePermission("can_manage_inventory"), deps.ERPCommercialGrowthHandler.RecordScanAuditLog)
				}
			}

			posDeviceGuard := func(c *gin.Context) { c.Next() }
			if deps.TerminalAllowlistHandler != nil {
				posDeviceGuard = deps.TerminalAllowlistHandler.RequireRegisteredPOSDevice()
			}

			// Stage 1 session routes
			sessions := protected.Group("/sessions")
			{
				sessions.GET("/active", deps.SessionHandler.GetActive)
				sessions.POST("/open", posDeviceGuard, deps.SessionHandler.Open)
				sessions.POST("/:id/close", deps.SessionHandler.Close)
			}

			// Blueprint §5 POS endpoints (/api/v1/pos/*)
			pos := protected.Group("/pos")
			{
				posSessions := pos.Group("/session")
				{
					posSessions.GET("/current", deps.SessionHandler.GetActive)
					posSessions.GET("/summary", deps.SessionHandler.Summary)
					posSessions.POST("/cash-flow", deps.SessionHandler.RecordCashFlow)
					posSessions.POST("/open", posDeviceGuard, deps.SessionHandler.Open)
					posSessions.POST("/close", deps.SessionHandler.CloseCurrent)
					posSessions.POST("/:id/close", deps.SessionHandler.Close)
				}

				if deps.DisplayWSHandler != nil {
					pos.POST("/display/:terminal_id/command", deps.DisplayWSHandler.SendCommand)
				}

				if deps.POSHandler != nil {
					pos.GET("/products/scan", deps.POSHandler.ScanProduct)
					pos.GET("/products/search", deps.POSHandler.SearchProducts)
					pos.GET("/products/promo", deps.POSHandler.ListPromoProducts)
					pos.GET("/customers/search", deps.POSHandler.SearchCustomers)
					pos.POST("/cart/reprice", enforceManualDiscountPolicy(deps.BackofficeHandler, false), deps.POSHandler.RepriceCart)
					pos.GET("/whatsapp/config", deps.BackofficeHandler.GetPOSWhatsAppConfig)
					pos.POST("/whatsapp/send-receipt", deps.BackofficeHandler.SendPOSWhatsAppReceipt)
					pos.POST("/qris/generate", deps.POSHandler.GenerateQRIS)
				}

				if deps.BackofficeHandler != nil {
					pos.GET("/branding", deps.BackofficeHandler.GetSessionBranding)
					pos.GET("/payment-config", deps.BackofficeHandler.GetPOSPaymentConfig)
					if deps.PaymentGatewayHandler != nil {
						pos.GET("/payment-gateway/routing", deps.PaymentGatewayHandler.GetPOSRouting)
						pos.POST("/payment-gateway/intents", deps.PaymentGatewayHandler.CreateIntent)
						pos.GET("/payment-gateway/intents/:ref/status", deps.PaymentGatewayHandler.CheckIntentStatus)
						pos.POST("/payment-gateway/intents/:ref/cancel", deps.PaymentGatewayHandler.CancelIntent)
						pos.POST("/payment-gateway/intents/:ref/simulate-paid", deps.PaymentGatewayHandler.SimulatePaid)
						pos.POST("/payment-gateway/intents/:ref/link-sale", deps.PaymentGatewayHandler.LinkIntentToSale)
					}
					pos.GET("/sales-context", deps.BackofficeHandler.GetPOSSalesContext)
					pos.POST("/events/check-session", deps.BackofficeHandler.CheckEventSessions)
					pos.POST("/customers/quick-add", deps.BackofficeHandler.QuickAddMember)
					pos.GET("/paket", deps.BackofficeHandler.ListPaketBundling)
					pos.GET("/transactions/shift-history", deps.BackofficeHandler.GetCashierShiftHistory)
					pos.GET("/settings", deps.BackofficeHandler.GetPOSSettings)
					pos.GET("/hardware-setting", deps.BackofficeHandler.GetHardwareSetting)
					pos.GET("/search/wildcard", deps.BackofficeHandler.GlobalWildcardSearch)
					pos.POST("/client-log", deps.BackofficeHandler.RecordClientLog)
				}

				if deps.SalesHandler != nil {
					txGroup := pos.Group("/transactions")
					{
						txGroup.POST("", enforceCashierCheckoutPolicies(deps.BackofficeHandler), enforceManualDiscountPolicy(deps.BackofficeHandler, true), posDeviceGuard, middleware.Idempotency(idempStore, true), deps.SalesHandler.CreateTransaction)
						txGroup.POST("/hold", posDeviceGuard, deps.SalesHandler.HoldTransaction)
						txGroup.GET("/hold", deps.SalesHandler.ListHeldTransactions)
						txGroup.POST("/:id/void", deps.SalesHandler.VoidTransaction)
						txGroup.GET("/:id/receipt", deps.SalesHandler.GetReceipt)
						txGroup.POST("/:id/reprint", deps.SalesHandler.ReprintReceipt)
						txGroup.POST("/:id/receipt-pdf", deps.SalesHandler.UploadReceiptPDF)
					}
				}
			}

			// Stage 5 Backoffice & frmPenjualanPameran endpoints (/api/v1/backoffice/*)
			if deps.BackofficeHandler != nil {
				bo := protected.Group("/backoffice")
				{
					bo.GET("/dashboard", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.Dashboard)
					bo.GET("/penjualan-pameran", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPenjualanPameran)
					if deps.PaymentGatewayHandler != nil {
						bo.GET("/payment-gateway/config", middleware.RequireAdminOrDeveloper(), deps.PaymentGatewayHandler.GetAdminConfig)
						bo.POST("/payment-gateway/config", middleware.RequireAdminOrDeveloper(), deps.PaymentGatewayHandler.SaveAdminConfig)
						bo.POST("/payment-gateway/test", middleware.RequireAdminOrDeveloper(), deps.PaymentGatewayHandler.TestConnection)
						bo.GET("/payment-gateway/transactions", middleware.RequireAdminOrDeveloper(), deps.PaymentGatewayHandler.ListTransactions)
					}
					bo.GET("/penjualan-pameran/:id/details", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetPenjualanDetails)

					bo.GET("/products", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListProducts)
					bo.GET("/products/next-barcode", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.NextProductBarcode)
					bo.GET("/products/fsn/config", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetFSNConfig)
					bo.PUT("/products/fsn/config", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SaveFSNConfig)
					bo.POST("/products/fsn/recalculate", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.RecalculateFSN)
					bo.POST("/products", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertProduct)
					bo.POST("/products/:code/image", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UploadProductImage)
					bo.PATCH("/products/:code/status", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SetProductStatus)

					bo.GET("/pameran", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPameran)
					bo.POST("/pameran", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertPameran)
					bo.GET("/outlets", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListOutlets)
					bo.POST("/outlets", middleware.RequirePermission("can_manage_users"), deps.BackofficeHandler.UpsertOutlet)
					bo.POST("/outlets/:id/logo", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadOutletLogo)

					// Multi-Warehouse & Rack/Bin Management (public.t_inv_warehouse & public.t_inv_location)
					bo.GET("/warehouses", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListWarehouses)
					bo.POST("/warehouses", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertWarehouse)
					bo.PATCH("/warehouses/:id/status", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SetWarehouseStatus)
					bo.GET("/warehouses/:id/locations", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListWarehouseLocations)
					bo.POST("/warehouses/:id/locations", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertWarehouseLocation)
					bo.PATCH("/warehouse-locations/:id/status", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SetWarehouseLocationStatus)
					bo.DELETE("/warehouse-locations/:id", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.DeleteWarehouseLocation)

					// Supply Chain Management (PO -> GRN -> Multi-Warehouse & Inter-Company Transfer + Supplier Stock/Sales Report)
					bo.GET("/scm/purchase-orders", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPurchaseOrders)
					bo.GET("/scm/purchase-orders/:id", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetPurchaseOrder)
					bo.POST("/scm/purchase-orders", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreatePurchaseOrder)
					bo.PATCH("/scm/purchase-orders/:id/status", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpdatePurchaseOrderStatus)
					bo.GET("/scm/inventory-requests", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListInventoryRequests)
					bo.GET("/scm/inventory-requests/:id", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetInventoryRequest)
					bo.POST("/scm/inventory-requests", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreateInventoryRequest)
					bo.PATCH("/scm/inventory-requests/:id/status", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpdateInventoryRequestStatus)
					bo.GET("/scm/goods-receipts", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListGoodsReceipts)
					bo.GET("/scm/goods-receipts/:id", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetGoodsReceipt)
					bo.POST("/scm/goods-receipts", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreateGoodsReceipt)
					bo.GET("/scm/transfers", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListStockTransfers)
					bo.GET("/scm/transfers/:id", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetStockTransfer)
					bo.POST("/scm/transfers", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreateStockTransfer)
					bo.POST("/scm/transfers/:id/ship", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.ShipStockTransfer)
					bo.POST("/scm/transfers/:id/receive", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.ReceiveStockTransfer)
					bo.GET("/scm/supplier-stock-sales", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ListSupplierStockSalesReport)
					bo.GET("/scm/supplier-stock-sales/export-items", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ExportSupplierStockSalesItems)
					bo.GET("/scm/supplier-stock-sales/:kode_suplier/details", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.GetSupplierStockSalesDetails)
					// Paperless B2B ASN / e-Surat Jalan Scan-to-Receive & GRN Discrepancy Photo
					bo.GET("/scm/asns", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListBackofficeASNs)
					bo.GET("/scm/asns/lookup", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.LookupBackofficeASN)
					bo.POST("/scm/grn/discrepancy-photo", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UploadGRNDiscrepancyPhoto)
					// Supplier Sales Closing & Anti-Double Reporting Settlement
					bo.GET("/scm/settlements/preview", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.PreviewSupplierSettlement)
					bo.GET("/scm/settlements", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ListBackofficeSupplierSettlements)
					bo.GET("/scm/settlements/:id", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.GetBackofficeSupplierSettlement)
					bo.POST("/scm/settlements", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.CreateSupplierSettlement)
					bo.POST("/scm/settlements/:id/pay", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.MarkSupplierSettlementPaid)
					bo.POST("/scm/settlements/:id/void", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.VoidSupplierSettlement)
					bo.POST("/scm/settlements/payment-proof", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadSettlementPaymentProof)
					// Daily Stock Position (As-Of Date / Time-Travel) & Enterprise SCM Stock Opname
					bo.GET("/scm/daily-stock", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetSCMDailyStock)
					bo.GET("/scm/daily-stock/ledger", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetSCMDailyStockLedger)
					bo.POST("/scm/daily-stock/snapshot", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.FreezeSCMDailyStockSnapshot)
					bo.GET("/scm/opnames", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListSCMOpnames)
					bo.GET("/scm/opnames/:id", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetSCMOpname)
					bo.POST("/scm/opnames", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreateSCMOpname)
					bo.PUT("/scm/opnames/:id/counts", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SaveSCMOpnameCounts)
					bo.POST("/scm/opnames/:id/submit", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.SubmitSCMOpname)
					bo.POST("/scm/opnames/:id/post", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.PostSCMOpname)
					bo.POST("/scm/opnames/:id/cancel", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CancelSCMOpname)

					// Central Release Control (t_org_scope_target) & Outlet Payment/QRIS Channel Control (t_payment_channel_config)
					bo.GET("/release-scope/catalog", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListReleaseCatalog)
					bo.GET("/release-scope", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetReleaseScopeConfig)
					bo.PUT("/release-scope", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SaveReleaseScopeConfig)
					bo.GET("/payment-channels", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPaymentChannelConfigs)
					bo.POST("/payment-channels", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertPaymentChannelConfig)
					bo.DELETE("/payment-channels/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeletePaymentChannelConfig)

					bo.GET("/promos", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListDiscountRules)
					bo.POST("/promos", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.CreateDiscountRule)
					bo.PATCH("/promos/:id/status", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.ToggleDiscountRule)
					if deps.POSHandler != nil {
						bo.POST("/promos/simulate", middleware.RequireBackofficeAccess(), deps.POSHandler.SimulatePromoCart)
					}
					bo.GET("/promos/analytics", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetPromoEventAnalytics)
					bo.GET("/promos/vouchers", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPromoVouchers)
					bo.POST("/promos/vouchers/batch", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.GeneratePromoVoucherBatch)
					bo.PATCH("/promos/vouchers/:id/revoke", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.RevokePromoVoucher)

					bo.GET("/promotion-programs", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPromotionPrograms)
					bo.POST("/promotion-programs", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.UpsertPromotionProgram)
					bo.PATCH("/promotion-programs/:id/status", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.SetPromotionProgramStatus)

					bo.GET("/events", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEvents)
					bo.POST("/events", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.CreateEvent)
					bo.PATCH("/events/:id/status", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.SetEventStatus)
					bo.PATCH("/events/:id/payment", middleware.RequireAnyPermission("can_give_discount", "can_view_reports"), deps.BackofficeHandler.UpdateEventPaymentStatus)

					// Kalender Event SPV Acara / Event (Wisata Quran, Kunjungan, Bazaar) & Persetujuan PIC/SPV + WA + CMS LP + Kalender Promosi
					bo.GET("/event-calendar", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventCalendar)
					bo.POST("/event-calendar", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertEventCalendarItem)
					bo.POST("/event-calendar/:id/decision", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.DecideEventBooking)
					bo.POST("/event-calendar/:id/reschedule", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.RescheduleEventCalendar)
					bo.POST("/event-calendar/:id/check-in", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.CheckInEventCalendar)
					bo.POST("/event-calendar/:id/reminder-wa", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.SendReminderEventCalendar)
					bo.GET("/event-calendar/:id/stock-reservations", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventStockReservations)
					bo.POST("/event-calendar/expire-overdue", middleware.RequireRoleIDs(1, 6, 7, 99), deps.BackofficeHandler.ExpireOverdueEventBookings)
					bo.GET("/event-payments", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventPaymentConfirmations)
					bo.POST("/event-payments/:id/verify", middleware.RequireRoleIDs(1, 6, 99), deps.BackofficeHandler.VerifyEventPaymentConfirmation)
					bo.GET("/event-calendar/slots", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventSlotTemplates)
					bo.POST("/event-calendar/slots", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertEventSlotTemplate)
					bo.GET("/event-calendar/packages", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventPackages)
					bo.POST("/event-calendar/packages", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertEventPackage)
					bo.GET("/event-calendar/visitor-categories", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListVisitorGroupCategories)
					bo.POST("/event-calendar/visitor-categories", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertVisitorGroupCategory)
					bo.GET("/event-calendar/blackouts", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListEventBlackoutDates)
					bo.POST("/event-calendar/blackouts", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertEventBlackoutDate)
					bo.DELETE("/event-calendar/blackouts/:id", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.DeleteEventBlackoutDate)
					bo.GET("/event-calendar/promotions", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPromoCalendarItems)
					bo.GET("/event-calendar/cms", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetBackofficeLPCMS)
					bo.POST("/event-calendar/cms", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UpsertBackofficeLPCMS)
					bo.POST("/event-calendar/cms/upload-media", middleware.RequireAnyPermission("can_give_discount", "can_manage_users"), deps.BackofficeHandler.UploadLPCMSMedia)

					// Master PIC Event & Pembawa Rombongan (public.t_sales: KARYAWAN / MITRA_EKSTERNAL / TOUR_LEADER / OUTSOURCE_EO)
					bo.GET("/pics", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPICs)
					bo.POST("/pics", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.UpsertPIC)
					bo.PATCH("/pics/:id/status", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.SetPICStatus)

					bo.GET("/org-hierarchy", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.OrgHierarchy)
					bo.GET("/org/addresses", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListOrgAddresses)
					bo.POST("/org/addresses", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertOrgAddress)
					bo.DELETE("/org/addresses/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteOrgAddress)
					bo.POST("/org/tenants", middleware.RequireDeveloper(), deps.BackofficeHandler.UpsertTenant)
					bo.PUT("/org/tenants/:id/branding", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpdateTenantBranding)
					bo.POST("/org/tenants/:id/logo", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadTenantLogo)
					bo.POST("/org/entities", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertEntity)
					bo.POST("/org/entities/:id/logo", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadEntityLogo)
					bo.POST("/org/branches", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertBranch)
					bo.POST("/org/branches/:id/logo", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadBranchLogo)

					// Enterprise Document Designer (Custom Print Templates per Tenant + Revert to Factory Default)
					bo.GET("/document-templates", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListDocumentTemplates)
					bo.PUT("/document-templates/:docType", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertDocumentTemplate)
					bo.DELETE("/document-templates/:docType", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ResetDocumentTemplate)

					// Dynamic t_menu navigation, frmMasterMenu & frmSettingAkses (Role Isolation README §3)
					bo.GET("/menus/navigation", deps.BackofficeHandler.NavigationMenus)
					bo.GET("/menus", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListAllMenus)
					bo.POST("/menus", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertMenu)
					bo.POST("/menus/standardize", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.StandardizeMenus)
					bo.DELETE("/menus/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteMenu)

					bo.GET("/users", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListUsers)
					bo.GET("/users/:id/scopes", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListUserScopes)
					bo.POST("/users", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertUser)
					bo.PATCH("/users/:id/status", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetUserStatus)
					bo.POST("/users/:id/reset-credentials", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ResetUserCredentials)
					bo.DELETE("/users/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteUser)
					bo.GET("/roles", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListRoles)
					bo.POST("/roles", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertRole)
					bo.DELETE("/roles/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteRole)
					bo.GET("/roles/:id/menus", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.GetRoleMenuAccess)
					bo.PUT("/roles/:id/menus", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SaveRoleMenuAccess)

					// Migrated t_menu master data, inventory, & settings/tools endpoints
					bo.GET("/customers", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListCustomers)
					bo.POST("/customers", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertCustomer)
					bo.GET("/memberships", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListMemberships)
					bo.POST("/memberships", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.UpsertMembership)
					bo.PATCH("/memberships/:id/status", middleware.RequirePermission("can_give_discount"), deps.BackofficeHandler.SetMembershipStatus)
					bo.GET("/categories", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListCategories)
					bo.POST("/categories", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertCategory)
					bo.GET("/suppliers", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListSuppliers)
					bo.POST("/suppliers", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertSupplier)
					bo.GET("/suppliers/:kode/accounts", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListSupplierPortalAccounts)
					bo.POST("/suppliers/:kode/accounts", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertSupplierPortalAccount)
					bo.PATCH("/suppliers/accounts/:id/status", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetSupplierPortalAccountStatus)
					bo.POST("/suppliers/accounts/:id/reset-password", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ResetSupplierPortalPassword)
					bo.GET("/banks", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListBanks)
					bo.GET("/bank-codes", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListBankCodes)
					bo.POST("/banks", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertBank)
					bo.PATCH("/banks/:id/status", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetBankStatus)
					bo.GET("/payment-methods", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPaymentMethods)
					bo.POST("/payment-methods", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertPaymentMethod)
					bo.PATCH("/payment-methods/:id/status", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetPaymentMethodStatus)
					bo.GET("/terminals", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListTerminals)
					if deps.TerminalAllowlistHandler != nil {
						bo.GET("/device-allowlist/policy", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.GetPolicy)
						bo.PUT("/device-allowlist/policy", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.UpdatePolicy)
						bo.GET("/device-allowlist/devices", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.ListDevices)
						bo.POST("/device-allowlist/devices/:id/revoke", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.RevokeDevice)
						bo.POST("/device-allowlist/devices/:id/reactivate", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.ReactivateDevice)
						bo.DELETE("/device-allowlist/devices/revoked", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.PurgeRevokedDevices)
						bo.DELETE("/device-allowlist/devices/:id", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.DeleteDevice)
						bo.GET("/device-allowlist/pairing-codes", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.ListPairingCodes)
						bo.POST("/device-allowlist/pairing-codes", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.CreatePairingCode)
						bo.POST("/device-allowlist/import-sessions", middleware.RequireAdminOrDeveloper(), deps.TerminalAllowlistHandler.ImportFromSessions)
					}
					bo.POST("/terminals", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertTerminal)
					bo.PATCH("/terminals/:id/status", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetTerminalStatus)
					bo.GET("/hardware-settings", deps.BackofficeHandler.ListHardwareSettings)
					bo.POST("/hardware-settings", deps.BackofficeHandler.SaveHardwareSetting)
					bo.POST("/hardware-settings/logo", deps.BackofficeHandler.UploadReceiptLogo)
					bo.GET("/hardware-settings/printers", deps.BackofficeHandler.ListSystemPrinters)
					bo.POST("/hardware-settings/direct-print", deps.BackofficeHandler.DirectPrintReceipt)
					bo.POST("/hardware-settings/direct-raw", deps.BackofficeHandler.DirectPrintRaw)
					bo.GET("/communication-settings", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.GetCommunicationSettings)
					bo.POST("/communication-settings", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SaveCommunicationSettings)
					bo.POST("/communication-settings/test-email", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.TestCommunicationEmail)
					bo.POST("/communication-settings/test-whatsapp", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.TestCommunicationWhatsApp)
					bo.GET("/stock-report", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListStockLocations)
					bo.POST("/stock-opname", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.RecordStockOpname)
					bo.GET("/stock-history", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListStockHistory)
					bo.GET("/purchases", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPurchases)
					bo.POST("/purchases", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.CreatePurchase)
					bo.GET("/returns", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListReturns)
					bo.POST("/returns", middleware.RequirePermission("can_issue_refund"), deps.BackofficeHandler.CreateReturn)
					bo.GET("/returns/:nomor/details", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.GetReturnDetails)
					bo.GET("/paket", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListPaketBundling)
					bo.POST("/paket", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.UpsertPaketBundling)
					bo.DELETE("/paket/:code", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.DeletePaketBundling)
					bo.GET("/paket/assemblies", deps.BackofficeHandler.ListPaketAssemblies)
					bo.POST("/paket/:code/assembly-preview", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.PreviewPaketAssembly)
					bo.POST("/paket/:code/assembly", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.ExecutePaketAssembly)
					bo.GET("/cfd", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ManageCFDSignage)
					bo.POST("/cfd/media", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UploadCFDMedia)
					bo.POST("/cfd/ads", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertCFDAd)
					bo.PUT("/cfd/ads/reorder", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ReorderCFDAds)
					bo.DELETE("/cfd/ads/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteCFDAd)
					bo.PUT("/cfd/prefs", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SaveCFDPrefs)
					bo.GET("/cfd/feedback", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListCFDFeedback)
					bo.GET("/cfd/templates", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListCFDTemplates)
					bo.POST("/cfd/templates", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertCFDTemplate)
					bo.PUT("/cfd/templates/:id/default", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SetDefaultCFDTemplate)
					bo.DELETE("/cfd/templates/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteCFDTemplate)
					bo.GET("/cfd/schedules", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListCFDTemplateSchedules)
					bo.POST("/cfd/schedules", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertCFDTemplateSchedule)
					bo.DELETE("/cfd/schedules/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteCFDTemplateSchedule)
					bo.POST("/cfd/tickers", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertCFDTicker)
					bo.DELETE("/cfd/tickers/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteCFDTicker)
					bo.POST("/broadcasts", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertBroadcastMsg)
					bo.DELETE("/broadcasts/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteBroadcastMsg)
					bo.GET("/audit-logs", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ListAuditLogs)
					bo.GET("/pos-settings", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.GetPOSSettings)
					bo.POST("/pos-settings", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SavePOSSettings)
					bo.GET("/system-logs", middleware.RequireDeveloper(), deps.BackofficeHandler.ListSystemLogs)
					bo.DELETE("/system-logs", middleware.RequireDeveloper(), deps.BackofficeHandler.PurgeSystemLogs)
					bo.POST("/system-logs/test", middleware.RequireDeveloper(), deps.BackofficeHandler.TestSystemLog)
					if deps.HealthHandler != nil {
						bo.GET("/dev/runtime-info", middleware.RequireDeveloper(), deps.HealthHandler.DeveloperRuntimeInfo)
					}
					bo.GET("/dev/app-versions", middleware.RequireDeveloper(), deps.BackofficeHandler.ListAppVersions)
					bo.POST("/dev/app-versions", middleware.RequireDeveloper(), deps.BackofficeHandler.CreateAppVersion)
					bo.PATCH("/dev/app-versions/:id", middleware.RequireDeveloper(), deps.BackofficeHandler.UpdateAppVersionFlags)
					bo.POST("/dev/query-console", middleware.RequireDeveloper(), deps.BackofficeHandler.ExecuteQueryConsole)
					bo.GET("/dev/reset-transactions/preview", middleware.RequireDeveloper(), deps.BackofficeHandler.PreviewResetTransactions)
					bo.POST("/dev/reset-transactions", middleware.RequireDeveloper(), deps.BackofficeHandler.ResetTransactions)
					bo.POST("/change-password", deps.BackofficeHandler.ChangeOwnPassword)
					bo.POST("/change-pin", deps.BackofficeHandler.ChangeOwnPIN)

					if deps.SessionHandler != nil {
						bo.GET("/shifts", middleware.RequirePermission("can_view_reports"), deps.SessionHandler.ListShiftMonitor)
						bo.POST("/shifts/:id/force-close", middleware.RequireAdminOrDeveloper(), deps.SessionHandler.ForceCloseShift)
						bo.GET("/shifts/eod/preview", middleware.RequirePermission("can_view_reports"), deps.SessionHandler.GetStoreEODPreview)
						bo.POST("/shifts/eod/finalize", middleware.RequireAdminOrDeveloper(), deps.SessionHandler.FinalizeStoreEOD)
						bo.GET("/shifts/eod/history", middleware.RequirePermission("can_view_reports"), deps.SessionHandler.ListStoreEODHistory)
					}

					bo.GET("/reports/sales", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.SalesReport)
					bo.GET("/reports/sales-detail-grid", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.SalesDetailGridReport)
					bo.GET("/reports/deduksi", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ListDeduksiReport)
					bo.POST("/reports/deduksi/lock", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.LockDeduksiPayrollBatch)
					bo.GET("/reports/commissions", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ListEventCommissions)
					bo.GET("/reports/event-commissions", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.ListEventCommissions)
					bo.POST("/reports/commissions/settle", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.SettleEventCommission)
					bo.GET("/reports/stock-intelligence", middleware.RequirePermission("can_manage_inventory"), deps.BackofficeHandler.StockIntelligence)
					bo.GET("/reports/fraud-alerts", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.FraudAlerts)

					bo.GET("/reports/supplier-sales", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.SupplierSalesReport)
					bo.GET("/reports/supplier-sales/:kode_suplier/details", middleware.RequirePermission("can_view_reports"), deps.BackofficeHandler.SupplierSalesDetails)

					if deps.AccountingHandler != nil {
						acc := bo.Group("/accounting")
						{
							acc.GET("/coa", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListCOA)
							acc.POST("/coa", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpsertCOA)
							acc.PATCH("/coa/:id/deactivate", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.DeactivateCOA)

							acc.GET("/mappings", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListMappings)
							acc.POST("/mappings", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpsertMapping)

							acc.GET("/periods", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListPeriods)
							acc.POST("/periods/ensure-year", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.EnsureYearPeriods)
							acc.PATCH("/periods/:id/status", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpdatePeriodStatus)
							acc.GET("/periods/:id/readiness", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetPeriodCloseReadiness)
							acc.POST("/periods/:id/close", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.ExecutePeriodClose)

							acc.GET("/journals", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListJournals)
							acc.POST("/journals", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateManualJournal)
							acc.GET("/journals/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetJournalByID)
							acc.POST("/journals/:id/post", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.PostDraftJournal)
							acc.POST("/journals/:id/reverse", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.ReverseJournal)

							acc.POST("/auto-post/batch", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.AutoPostPendingBatch)
							acc.GET("/unposted", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListUnpostedQueue)
							acc.POST("/unposted/preview", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.PreviewUnpostedItem)
							acc.POST("/unposted/post-selected", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.PostSelectedUnposted)
							// Finance Phase 1: Multi-Currency & Cash/Bank (BKM/BKK/Transfer/Kasbon)
							acc.GET("/finance/currencies", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListCurrencies)
							acc.POST("/finance/currencies", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpsertCurrency)
							acc.GET("/finance/exchange-rates", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListExchangeRates)
							acc.POST("/finance/exchange-rates", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpsertExchangeRate)
							acc.GET("/finance/exchange-rates/resolve", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ResolveExchangeRate)
							acc.GET("/finance/cash-positions", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetCashBankPositions)
							acc.GET("/finance/vouchers", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListCashVouchers)
							acc.GET("/finance/vouchers/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetCashVoucherByID)
							acc.POST("/finance/vouchers", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateCashVoucher)
							acc.POST("/finance/vouchers/:id/post", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.PostCashVoucher)
							acc.POST("/finance/vouchers/:id/void", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.VoidCashVoucher)

							acc.GET("/reconciliations", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListReconciliations)
							acc.POST("/reconciliations", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateReconciliation)

							acc.GET("/open-items", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListOpenItems)
							acc.GET("/reports/trial-balance", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetTrialBalance)
							acc.GET("/reports/general-ledger", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetGeneralLedger)
							acc.GET("/reports/profit-loss", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetProfitLoss)
							acc.GET("/reports/balance-sheet", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetBalanceSheet)
							acc.GET("/reports/cash-flow", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetCashFlowSummary)
							acc.GET("/reports/tax-summary", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetTaxSummary)
							acc.GET("/reports/pending-cutoff", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetPendingCutOffSummary)
							// Org Scope 4-Level & Lazy Drill-Down (Holding -> Entity -> Branch -> Outlet)
							acc.GET("/org-scope", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetScopedOrgHierarchy)
							acc.GET("/reports/scope-drilldown", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetFinancialScopeDrilldown)
							// Finance Phase 2: AR Invoice B2B, AP Vendor Bill (3-Way Match), Partial Allocation & HRIS 1202.01
							acc.GET("/finance/ar-invoices/event-candidates", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListEventBillingCandidates)
							acc.GET("/finance/ar-invoices", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListARInvoices)
							acc.GET("/finance/ar-invoices/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetARInvoiceByID)
							acc.POST("/finance/ar-invoices", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateARInvoice)
							acc.POST("/finance/ar-invoices/:id/post", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.PostARInvoice)
							acc.POST("/finance/ar-invoices/:id/void", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.VoidARInvoice)

							acc.GET("/finance/ap-bills/receipt-candidates", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListAPReceiptCandidates)
							acc.GET("/finance/ap-bills/3way-preview", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.PreviewAPBillThreeWayMatch)
							acc.GET("/finance/ap-bills", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListAPBills)
							acc.GET("/finance/ap-bills/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetAPBillByID)
							acc.POST("/finance/ap-bills", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateAPBill)
							acc.POST("/finance/ap-bills/:id/post", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.PostAPBill)
							acc.POST("/finance/ap-bills/:id/void", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.VoidAPBill)

							acc.GET("/finance/allocations", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListPaymentAllocations)
							acc.GET("/finance/allocations/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetPaymentAllocationByID)
							acc.POST("/finance/allocations", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreatePaymentAllocation)
							acc.POST("/finance/allocations/:id/void", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.VoidPaymentAllocation)

							acc.GET("/finance/hris-deductions/batches", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListHRISDeductionBatches)
							acc.POST("/finance/hris-deductions/settle", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.SettleHRISDeductionBatch)

							// Finance Phase 3: Fixed Assets (PSAK 216) & Month-End FX Revaluation (PSAK 221)
							acc.GET("/finance/fixed-assets", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListFixedAssets)
							acc.GET("/finance/fixed-assets/:id", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.GetFixedAssetByID)
							acc.POST("/finance/fixed-assets", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.CreateFixedAsset)
							acc.GET("/finance/fixed-assets/depreciation/preview", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.PreviewMonthlyDepreciation)
							acc.POST("/finance/fixed-assets/depreciation/run", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.RunMonthlyDepreciation)
							acc.GET("/finance/fixed-assets/depreciation/history", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListDepreciationHistory)
							acc.POST("/finance/fixed-assets/:id/dispose", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.DisposeFixedAsset)

							acc.GET("/finance/fx-revaluation/preview", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.PreviewFXRevaluation)
							acc.POST("/finance/fx-revaluation/execute", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.ExecuteFXRevaluation)
							acc.GET("/finance/fx-revaluation", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListFXRevaluations)
							acc.POST("/finance/fx-revaluation/:id/void", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.VoidFXRevaluation)

							// Product Line Maintenance (Config-Driven Consignment vs Outright Accounting)
							acc.GET("/product-lines", middleware.RequirePermission("can_view_reports"), deps.AccountingHandler.ListProductLines)
							acc.POST("/product-lines", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.UpsertProductLine)
							acc.POST("/product-lines/bulk-assign", middleware.RequireAdminOrDeveloper(), deps.AccountingHandler.BulkAssignProductLine)
						}
					}

					bo.GET("/lookups/categories", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListLookupCategories)
					bo.GET("/lookups", middleware.RequireBackofficeAccess(), deps.BackofficeHandler.ListBackofficeLookups)
					bo.POST("/lookups", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.UpsertBackofficeLookup)
					bo.PATCH("/lookups/:id/toggle", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.ToggleBackofficeLookup)
					bo.DELETE("/lookups/:id", middleware.RequireAdminOrDeveloper(), deps.BackofficeHandler.DeleteBackofficeLookup)

					if deps.GoodsIssueHandler != nil {
						bo.GET("/goods-issues", middleware.RequirePermission("can_manage_inventory"), deps.GoodsIssueHandler.List)
						bo.POST("/goods-issues", middleware.RequirePermission("can_manage_inventory"), deps.GoodsIssueHandler.CreateDraft)
						bo.GET("/goods-issues/sales-grid", middleware.RequirePermission("can_view_reports"), deps.GoodsIssueHandler.SalesGridNonSales)
						bo.GET("/goods-issues/:id", middleware.RequirePermission("can_manage_inventory"), deps.GoodsIssueHandler.GetByID)
						bo.POST("/goods-issues/:id/approve", middleware.RequirePermission("can_manage_inventory"), deps.GoodsIssueHandler.Approve)
						bo.POST("/goods-issues/:id/void", middleware.RequirePermission("can_manage_inventory"), deps.GoodsIssueHandler.Void)
					}
					if deps.IntegrationHandler != nil {
						bo.GET("/integrations/clients", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.ListClients)
						bo.POST("/integrations/clients", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.CreateClient)
						bo.PATCH("/integrations/clients/:id/toggle", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.ToggleClient)
						bo.GET("/integrations/logs", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.ListLogs)
						bo.GET("/integrations/hris-config", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.GetHRISConfig)
						bo.POST("/integrations/hris-config", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.SaveHRISConfig)
						bo.POST("/integrations/hris-config/test", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.TestHRISConnection)
						bo.POST("/integrations/hris-config/sync-now", middleware.RequireAdminOrDeveloper(), deps.IntegrationHandler.RunHRISSyncNow)
					}

				}

				// Dedicated Hard-Isolated B2B Supplier Portal endpoints (/api/v1/supplier/*, role_id = 10)
				protected.GET("/lookups", deps.BackofficeHandler.ListActiveLookups)

				sup := protected.Group("/supplier", middleware.RequireSupplierPortal())
				{
					sup.GET("/overview", deps.BackofficeHandler.GetSupplierPortalOverview)
					sup.GET("/stock", deps.BackofficeHandler.ListSupplierPortalStock)
					sup.GET("/sales", deps.BackofficeHandler.ListSupplierPortalSales)
					sup.GET("/orders", deps.BackofficeHandler.ListSupplierPortalOrders)
					sup.GET("/orders/po/:id", deps.BackofficeHandler.GetSupplierPortalPODetail)
					sup.POST("/orders/po/:id/acknowledge", deps.BackofficeHandler.AcknowledgeSupplierPortalPO)
					sup.GET("/orders/grn/:id", deps.BackofficeHandler.GetSupplierPortalGRNDetail)
					sup.GET("/asns", deps.BackofficeHandler.ListSupplierPortalASNs)
					sup.GET("/asns/:id", deps.BackofficeHandler.GetSupplierPortalASN)
					sup.POST("/asns", deps.BackofficeHandler.CreateSupplierPortalASN)
					sup.POST("/asns/:id/cancel", deps.BackofficeHandler.CancelSupplierPortalASN)
					sup.GET("/settlements", deps.BackofficeHandler.ListSupplierPortalSettlements)
					sup.GET("/settlements/:id", deps.BackofficeHandler.GetSupplierPortalSettlement)
					sup.POST("/settlements/:id/confirm", deps.BackofficeHandler.ConfirmSupplierPortalSettlement)
				}
			}
		}
	}

	return r
}
