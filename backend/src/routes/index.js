import { applyToOpen, getPolicy, justifySla, setPolicy, slaCoverage, slaLive, slaReport } from "../controllers/slaController.js";
import { isTicketInTechnicianScope, ticketScope } from "../controllers/ticketController.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  login, me, logout, forgotPassword, listResetRequests, resolveResetRequest, logLoginBlock,
} from "../controllers/authController.js";
import { LOGIN_WINDOW_MS } from "../utils/loginAttempts.js";
import { listLoginBlocks, releaseLoginBlock } from "../controllers/loginBlockController.js";
import {
  register, listUsers, updateUser, deleteUser,
  resetPassword, changePassword, myTickets,
  myAuthorizations, myDeliveryConfirmations, searchUsers, getUserById,
  uploadNotificationSound, removeNotificationSound, getNotificationSound, uploadMyPhoto, removeMyPhoto,
  updateMyNotifications, updateMyProfile, lookupUsers,
} from "../controllers/userController.js";
import {
  createTicket, getTicketPublic, listTickets, getTicket,
  transitionTicket, startTicketService, approveTicket, deleteTicket, submitFeedback,
  reopenTicket, assignTicket, recategorizeTicket, listComments, addComment, submitFeedbackAuth, similarOpenTickets,
  listMessages, sendMessage, deleteMessage, listMessagesPublic, sendMessagePublic,
  getMessageImage, getMessageImagePublic, cancelTicket,
  pauseTicket, setTicketMaintenance, resumeTicket, changePauseFlag,
  getHistoryImage, deleteHistoryNote,
} from "../controllers/ticketController.js";
import {
  listCategories, listUnits, listTechnicians, getPublicConfig,
  updateCategory, createCategory, deleteCategory, reorderCategories,
  createSubcategory, updateSubcategory, deleteSubcategory, reorderSubcategories,
} from "../controllers/metaController.js";
import {
  listDepartments, listAllDepartments, createDepartment,
  updateDepartment, deleteDepartment,
} from "../controllers/departmentController.js";
import { listAuditLogs } from "../controllers/auditController.js";
import { listNotifications, markRead, deleteNotification, clearRead } from "../controllers/notificationController.js";
import { listCannedReplies, createCannedReply, updateCannedReply, deleteCannedReply } from "../controllers/cannedReplyController.js";
import { subscribePush, unsubscribePush } from "../controllers/pushController.js";
import {
  listWorkOrderTypes, createWorkOrderType, updateWorkOrderType,
  deleteWorkOrderType, reorderWorkOrderTypes,
} from "../controllers/workOrderTypeController.js";
import { getAdminFlags, setAdminFlags } from "../controllers/configController.js";
import { cleanDiscordNow, getDiscordSettings, retryDiscord, sendDigestNow, setDiscordSettings, testDiscord } from "../controllers/discordController.js";
import {
  autoGroupHosts, createHostGroup, createHostNetwork, deleteHostGroup, deleteHostNetwork, getSwitchWebSettings, getZabbixSettings, listHosts, markProblemsSeen, setHostGroup, setSwitchWebSettings, setZabbixSettings, testSwitchWeb, testZabbix, updateHostGroup, updateHostNetwork,
  monitoringServer,
} from "../controllers/hostsController.js";
import { claimBackup, finishBackup, getBackups, reportBackup, requireBackupToken, runBackup } from "../controllers/backupController.js";
import { adLogin, adLogout, adResetPassword, adSessionStatus, adSetAccountState, adUsers, getAdSettings, setAdAccess, setAdSettings, testAdTls } from "../controllers/adController.js";
import { discordInteractions, linkDiscord, peekDiscordLink, unlinkDiscord } from "../controllers/discordInteractionController.js";
import { getWahaSettings, setWahaSettings, testWaha, pokeTicket, notifyResetWhatsapp } from "../controllers/wahaController.js";
import {
  ticketsByUnit, ticketsByTechnician, ticketsByDepartment,
  ticketsByCategory, ticketsBySubcategory, avgResolutionByCategory, avgResolutionByUnit, otherReclassified,
  topRequesters, ticketsByDay, ticketsByMonth,
  osByStatus, osByTipo, osByUnit, osByTecnico, osByMonth,
  feedbackSummary, feedbackByTechnician, feedbackByCategory, feedbackByDepartment, feedbackByNucleo, feedbackByMonth,
  feedbackComments, respondToFeedback, voidFeedback,
  ticketsSla, ticketsSlaByUnit, ticketsDetail, osDetail, periodTotals,
  assetsSummary,
} from "../controllers/analyticsController.js";
import {
  ticketInsights, ticketBacklog, osInsights, inventoryInsights, assetsInsights, teamWorkload,
  auditInsights, notificationInsights, feedbackResponseRate, feedbackTechnicianTrend,
} from "../controllers/analyticsInsightsController.js";
import { departmentCompare, departmentCompareTickets, departmentCompareOptions } from "../controllers/departmentCompareController.js";
import { problemAssets } from "../controllers/problemAssetsController.js";
import {
  createWorkOrder, listWorkOrders, countWorkOrders, listCalendarWorkOrders, getWorkOrder, updateWorkOrder,
  transitionWorkOrder, startWork, stopWork, myWork, reopenWorkOrder, addTecnico, removeTecnico, linkTicket, unlinkTicket,
  addWorkOrderFlag, resolveWorkOrderFlag, deleteWorkOrderFlag,
  deleteWorkOrder, uploadMiddleware, uploadImages, deleteImage, authorizeWorkOrder,
  setWorkOrderAuthorizer, confirmDeliveryTerm, setWorkOrderRecipient,
  confirmGuestDelivery,
} from "../controllers/workOrderController.js";
import {
  addRequestedItems, updateRequestedItemQuantity, removeRequestedItem, submitItemReturn,
} from "../controllers/workOrderInventoryItemController.js";
import {
  listOsWebhooks, listOsWebhookButtons, createOsWebhook, updateOsWebhook, deleteOsWebhook,
  triggerOsWebhook,
} from "../controllers/osWebhookController.js";
import {
  listAssets, assetCounts, getAsset, createAsset, updateAsset, deleteAsset, allocateAsset,
  backfillAssetsFromTickets, uploadAssetPhoto, deleteAssetPhoto, getAttributeSuggestions,
  createInventoryItemForAsset,
} from "../controllers/assetController.js";
import {
  listDepartments as listAssetDepartments, createDepartment as createAssetDepartment,
  updateDepartment as updateAssetDepartment, deleteDepartment as deleteAssetDepartment,
  uploadDepartmentPhoto, deleteDepartmentPhoto,
  listCategories as listAssetCategories, createCategory as createAssetCategory,
  updateCategory as updateAssetCategory, deleteCategory as deleteAssetCategory,
  uploadCategoryPhoto, deleteCategoryPhoto,
  listSubcategories as listAssetSubcategories, createSubcategory as createAssetSubcategory,
  updateSubcategory as updateAssetSubcategory, deleteSubcategory as deleteAssetSubcategory,
  uploadSubcategoryPhoto, deleteSubcategoryPhoto,
  uploadPhotoMiddleware,
} from "../controllers/assetCatalogController.js";
import {
  listReminders, createReminder, deleteReminder, listAnnouncements,
} from "../controllers/reminderController.js";
import {
  listInventory, getInventoryItem, createInventoryItem, updateInventoryItem,
  deleteInventoryItem, listInventoryCategories, searchInventoryLite,
  listUnits as listInventoryUnits,
  createUnit, updateUnit, deleteUnit, listMovements as listInventoryMovements,
} from "../controllers/inventoryController.js";
import { authRequired, optionalAuth, requireRole } from "../middleware/auth.js";
import {
  listTicketFlags, createTicketFlag, updateTicketFlag, deleteTicketFlag, reorderTicketFlags,
  listOsFlagTypes, createOsFlagType, updateOsFlagType, deleteOsFlagType, reorderOsFlagTypes,
} from "../controllers/ticketFlagController.js";
import sectorRoutes from "./sectors.js";

const isTest = () => process.env.NODE_ENV === "test";

// Registra na auditoria o início de cada bloqueio. O limitador chama o handler em toda
// requisição acima do limite, mas used === limit + 1 só acontece na primeira da janela —
// assim um IP insistindo durante o bloqueio não gera uma entrada por tentativa.
function auditedLimitHandler(req, res, next, options) {
  const info = req.rateLimit;
  if (info && info.used === info.limit + 1) {
    logLoginBlock(req, {
      limit: info.limit, resetTime: info.resetTime, windowMs: options.windowMs,
      // Chave e store exatos deste limitador, para o desbloqueio manual liberar o IP certo
      key: info.key, store: options.store,
    }).catch((err) => console.error("[auditoria] bloqueio por tentativas:", err.message));
  }
  res.status(options.statusCode).json(options.message);
}

const authLimiter = rateLimit({
  windowMs: LOGIN_WINDOW_MS,
  max: 10,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em 15 minutos." },
  handler: auditedLimitHandler,
});

const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas solicitações. Tente novamente em 1 hora." },
  handler: auditedLimitHandler,
});

const publicTicketLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 200,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas consultas. Tente novamente em alguns minutos." },
});

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  skip: isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas requisições. Tente novamente em breve." },
});

// Senha do AD errada conta no bloqueio do próprio AD: poucas tentativas por pessoa do HUB, antes do limite do domínio
const adLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3,
  skip: isTest,
  skipSuccessfulRequests: true,
  // Só senha recusada (400) conta: AD fora do ar (502) não gasta tentativa
  requestWasSuccessful: (req, res) => res.statusCode !== 400,
  keyGenerator: (req) => `ad:${req.user?.id ?? "?"}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas de entrar no AD. Espere 15 minutos para não bloquear sua conta no domínio." },
});

const adResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: isTest,
  keyGenerator: (req) => `ad-reset:${req.user?.id ?? "?"}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas alterações seguidas no AD. Espere alguns minutos." },
});

const router = Router();
router.use(generalLimiter);

// ── Público ──────────────────────────────────────────────────────────────────
router.get("/time",            (req, res) => res.json({ now: Date.now() }));
router.get("/config",          getPublicConfig);
router.get("/categories",                    listCategories);
router.post("/categories",                   authRequired, requireRole("ADMIN"), createCategory);
router.patch("/categories/reorder",          authRequired, requireRole("ADMIN"), reorderCategories);
router.patch("/categories/:id",              authRequired, requireRole("ADMIN"), updateCategory);
router.delete("/categories/:id",             authRequired, requireRole("ADMIN"), deleteCategory);

router.post("/categories/:catId/subcategories",              authRequired, requireRole("ADMIN"), createSubcategory);
router.patch("/categories/:catId/subcategories/reorder",     authRequired, requireRole("ADMIN"), reorderSubcategories);
router.patch("/categories/:catId/subcategories/:subId",      authRequired, requireRole("ADMIN"), updateSubcategory);
router.delete("/categories/:catId/subcategories/:subId",     authRequired, requireRole("ADMIN"), deleteSubcategory);
router.get("/units",           listUnits);
router.get("/departments", listDepartments);
router.get("/announcements", listAnnouncements);
// Botões dos avisos do Discord: quem autentica é a assinatura Ed25519 do Discord, não o login
router.post("/discord/interactions", discordInteractions);
router.post("/tickets",  authRequired, createTicket);
// Todas exigem :token (segredo gerado em createTicket) além do número — o número sozinho é
// sequencial (YYYYMMDD-XXXX) e enumerável, então não pode ser o único fator de acesso a
// ações públicas como enviar avaliação em nome do solicitante.
router.get("/tickets/track/:ticketNumber/:token",                  publicTicketLimiter, getTicketPublic);
router.post("/tickets/track/:ticketNumber/:token/feedback",        publicTicketLimiter, submitFeedback);
// O chat não é público: ler o histórico ou responder exige sessão ativa, mesmo com o token
// em mãos. A tela pública de acompanhamento não expõe as mensagens.
router.get("/tickets/track/:ticketNumber/:token/messages",         authRequired, publicTicketLimiter, listMessagesPublic);
router.post("/tickets/track/:ticketNumber/:token/messages",        authRequired, publicTicketLimiter, sendMessagePublic);
router.get("/tickets/track/:ticketNumber/:token/messages/:msgId/image", authRequired, publicTicketLimiter, getMessageImagePublic);

// ── Módulos de setor (ASCOM...) ──────────────────────────────────────────────
router.use("/sectors", sectorRoutes);

// ── Autenticação ──────────────────────────────────────────────────────────────
router.post("/auth/login",           authLimiter, login);
router.post("/auth/logout",          logout);
router.post("/auth/register",        authLimiter, register);
router.post("/auth/forgot-password", forgotLimiter, forgotPassword);
router.get("/auth/me",               authRequired, me);
router.post("/auth/change-password", authRequired, changePassword);
router.get("/auth/discord-link",     authRequired, peekDiscordLink);
router.post("/auth/discord-link",    authRequired, linkDiscord);
router.delete("/auth/discord-link",  authRequired, unlinkDiscord);

// ── Solicitações de reset de senha ────────────────────────────────────────────
router.get("/password-reset-requests",              authRequired, requireRole("ADMIN"), listResetRequests);
router.post("/password-reset-requests/:id/resolve", authRequired, requireRole("ADMIN"), resolveResetRequest);

// ── Bloqueios por excesso de tentativas (ADMIN) ────────────────────────────────
router.get("/admin/login-blocks",              authRequired, requireRole("ADMIN"), listLoginBlocks);
router.post("/admin/login-blocks/:id/release", authRequired, requireRole("ADMIN"), releaseLoginBlock);

// ── Perfil do usuário logado ───────────────────────────────────────────────────
router.get("/users/me/tickets", authRequired, myTickets);
router.get("/users/me/authorizations", authRequired, myAuthorizations);
router.get("/users/me/delivery-confirmations", authRequired, myDeliveryConfirmations);
router.get("/users/search", authRequired, requireRole("TECHNICIAN", "ADMIN"), searchUsers);
router.get("/users/lookup", authRequired, requireRole("TECHNICIAN", "ADMIN"), lookupUsers);
router.get("/users/:id", authRequired, requireRole("TECHNICIAN", "ADMIN"), getUserById);
router.patch("/users/me/notifications",       authRequired, updateMyNotifications);
router.patch("/users/me",                    authRequired, updateMyProfile);
router.post("/users/me/photo",               authRequired, uploadMyPhoto);
router.delete("/users/me/photo",             authRequired, removeMyPhoto);
router.get("/users/me/notification-sound",    authRequired, getNotificationSound);
router.post("/users/me/notification-sound",   authRequired, requireRole("TECHNICIAN", "ADMIN"), uploadNotificationSound);
router.delete("/users/me/notification-sound", authRequired, requireRole("TECHNICIAN", "ADMIN"), removeNotificationSound);

// ── Gestão de setores (ADMIN) ──────────────────────────────────────────────────
router.get("/departments/all",  authRequired, requireRole("ADMIN"), listAllDepartments);
router.post("/departments",     authRequired, requireRole("ADMIN"), createDepartment);
router.patch("/departments/:id", authRequired, requireRole("ADMIN"), updateDepartment);
router.delete("/departments/:id", authRequired, requireRole("ADMIN"), deleteDepartment);

// ── Gestão de usuários (ADMIN) ─────────────────────────────────────────────────
router.get("/users",             authRequired, requireRole("ADMIN"), listUsers);
router.patch("/users/:id",       authRequired, requireRole("ADMIN"), updateUser);
router.delete("/users/:id",      authRequired, requireRole("ADMIN"), deleteUser);
router.post("/users/:id/reset-password", authRequired, requireRole("ADMIN"), resetPassword);
router.post("/users/:id/notify-reset",   authRequired, requireRole("ADMIN"), notifyResetWhatsapp);

// ── Área técnica ───────────────────────────────────────────────────────────────
router.get("/technicians", authRequired, listTechnicians);
router.get("/tickets",     authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), listTickets);
// antes de /tickets/:id, senão "similar-open" seria lido como um id
router.get("/tickets/similar-open", authRequired, similarOpenTickets);
router.get("/tickets/:id", authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), getTicket);
router.post("/tickets/:id/transition", authRequired, requireRole("TECHNICIAN", "ADMIN"), transitionTicket);
router.post("/tickets/:id/start",      authRequired, requireRole("TECHNICIAN", "ADMIN"), startTicketService);
router.post("/tickets/:id/approve",    authRequired, approveTicket);
router.post("/tickets/:id/reopen",     authRequired, reopenTicket);
router.post("/tickets/:id/cancel",     authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, cancelTicket);
// Flags de pausa personalizadas (além de "Pausado" e "Em manutenção")
router.get("/ticket-flags",            authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), listTicketFlags);
router.post("/ticket-flags",           authRequired, requireRole("ADMIN"), createTicketFlag);
router.patch("/ticket-flags/reorder",  authRequired, requireRole("ADMIN"), reorderTicketFlags);
router.patch("/ticket-flags/:id",      authRequired, requireRole("ADMIN"), updateTicketFlag);
router.delete("/ticket-flags/:id",     authRequired, requireRole("ADMIN"), deleteTicketFlag);
router.post("/tickets/:id/pause",       authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), ticketScope, pauseTicket);
router.post("/tickets/:id/maintenance", authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), ticketScope, setTicketMaintenance);
router.patch("/tickets/:id/pause-flag", authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), ticketScope, changePauseFlag);
router.post("/tickets/:id/resume",      authRequired, requireRole("TECHNICIAN", "ADMIN", "CHEFE_SETOR"), ticketScope, resumeTicket);
router.patch("/tickets/:id/assign",       authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, assignTicket);
router.patch("/tickets/:id/recategorize", authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, recategorizeTicket);
router.get("/notifications",         authRequired, listNotifications);
router.post("/notifications/read",   authRequired, markRead);
router.delete("/notifications/:id",  authRequired, deleteNotification);
router.delete("/notifications",      authRequired, clearRead);
router.get("/canned-replies",        authRequired, requireRole("TECHNICIAN", "ADMIN"), listCannedReplies);
router.post("/canned-replies",       authRequired, requireRole("TECHNICIAN", "ADMIN"), createCannedReply);
router.patch("/canned-replies/:id",  authRequired, requireRole("TECHNICIAN", "ADMIN"), updateCannedReply);
router.delete("/canned-replies/:id", authRequired, requireRole("TECHNICIAN", "ADMIN"), deleteCannedReply);
router.get("/tickets/:id/comments",   authRequired, listComments);
router.post("/tickets/:id/comments",  authRequired, addComment);
router.get("/tickets/:id/messages",   authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, listMessages);
router.get("/tickets/:id/messages/:msgId/image", authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, getMessageImage);
router.post("/tickets/:id/messages",  authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, sendMessage);
router.delete("/tickets/:id/messages/:msgId", authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, deleteMessage);
router.post("/tickets/:id/poke",      authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, pokeTicket);
router.get("/tickets/:id/history/:historyId/image", authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, getHistoryImage);
router.delete("/tickets/:id/history/:historyId/note", authRequired, requireRole("TECHNICIAN", "ADMIN"), ticketScope, deleteHistoryNote);
router.post("/tickets/:id/feedback",  authRequired, submitFeedbackAuth);
router.delete("/tickets/:id", authRequired, requireRole("ADMIN"), deleteTicket);

// ── Tipos de OS (configuráveis pelo ADMIN) ─────────────────────────────────────
router.get("/work-order-types",                   authRequired, listWorkOrderTypes);
router.post("/work-order-types",                  authRequired, requireRole("ADMIN"), createWorkOrderType);
router.patch("/work-order-types/reorder",         authRequired, requireRole("ADMIN"), reorderWorkOrderTypes);
router.patch("/work-order-types/:id",             authRequired, requireRole("ADMIN"), updateWorkOrderType);
router.delete("/work-order-types/:id",            authRequired, requireRole("ADMIN"), deleteWorkOrderType);

// ── Ordens de Serviço ──────────────────────────────────────────────────────────
const staffAccess = [authRequired, requireRole("TECHNICIAN", "ADMIN")];
const adminOnly   = [authRequired, requireRole("ADMIN")];
router.get("/work-orders",                          ...staffAccess, listWorkOrders);
router.post("/work-orders",                         ...staffAccess, createWorkOrder);
router.get("/work-orders/calendar",                 ...staffAccess, listCalendarWorkOrders);
router.get("/work-orders/count",                    ...staffAccess, countWorkOrders);
router.get("/work-orders/my-work",                  ...staffAccess, myWork);
router.get("/work-orders/:id",                      ...staffAccess, getWorkOrder);
router.patch("/work-orders/:id",                    ...staffAccess, updateWorkOrder);
router.delete("/work-orders/:id",                   ...adminOnly,   deleteWorkOrder);
router.post("/work-orders/:id/transition",          ...staffAccess, transitionWorkOrder);
router.post("/work-orders/:id/reopen",              ...staffAccess, reopenWorkOrder);
router.post("/work-orders/:id/work/start",          ...staffAccess, startWork);
router.post("/work-orders/:id/work/stop",           ...staffAccess, stopWork);
router.post("/work-orders/:id/authorize",            authRequired,  authorizeWorkOrder);
router.post("/work-orders/:id/authorizer",          ...staffAccess, setWorkOrderAuthorizer);
router.post("/work-orders/:id/delivery-term",         authRequired,  confirmDeliveryTerm);
router.post("/work-orders/:id/recipient",           ...staffAccess, setWorkOrderRecipient);
router.post("/work-orders/:id/delivery-term/guest", ...staffAccess, confirmGuestDelivery);
router.post("/work-orders/:id/tecnicos",            ...staffAccess, addTecnico);
router.delete("/work-orders/:id/tecnicos/:userId",  ...staffAccess, removeTecnico);
// Catálogo das flags de OS (o ADMIN cria; a equipe aplica nas OS)
router.get("/os-flag-types",           ...staffAccess, listOsFlagTypes);
router.post("/os-flag-types",          authRequired, requireRole("ADMIN"), createOsFlagType);
router.patch("/os-flag-types/reorder", authRequired, requireRole("ADMIN"), reorderOsFlagTypes);
router.patch("/os-flag-types/:id",     authRequired, requireRole("ADMIN"), updateOsFlagType);
router.delete("/os-flag-types/:id",    authRequired, requireRole("ADMIN"), deleteOsFlagType);
router.post("/work-orders/:id/flags",                ...staffAccess, addWorkOrderFlag);
router.patch("/work-orders/:id/flags/:flagId/resolve", ...staffAccess, resolveWorkOrderFlag);
router.delete("/work-orders/:id/flags/:flagId",       ...staffAccess, deleteWorkOrderFlag);
router.post("/work-orders/:id/tickets",             ...staffAccess, linkTicket);
router.delete("/work-orders/:id/tickets/:ticketId", ...staffAccess, unlinkTicket);
router.post("/work-orders/:id/images",              ...staffAccess, uploadMiddleware, uploadImages);
router.delete("/work-orders/:id/images/:imageId",   ...staffAccess, deleteImage);
router.post("/work-orders/:id/inventory-items",            ...staffAccess, addRequestedItems);
router.patch("/work-orders/:id/inventory-items/:rowId",    ...staffAccess, updateRequestedItemQuantity);
router.delete("/work-orders/:id/inventory-items/:rowId",   ...staffAccess, removeRequestedItem);
router.post("/work-orders/:id/inventory-items/return",     ...staffAccess, submitItemReturn);
router.post("/work-orders/:id/webhooks/:webhookId",        ...staffAccess, triggerOsWebhook);

// ── Webhooks de OS (Config → Webhooks) ─────────────────────────────────────────
router.get("/os-webhooks",          ...adminOnly,   listOsWebhooks);
router.get("/os-webhooks/buttons",  ...staffAccess, listOsWebhookButtons);
router.post("/os-webhooks",         ...adminOnly,   createOsWebhook);
router.patch("/os-webhooks/:id",    ...adminOnly,   updateOsWebhook);
router.delete("/os-webhooks/:id",   ...adminOnly,   deleteOsWebhook);

// ── Lembretes do calendário ──────────────────────────────────────────────────────
router.get("/reminders",           authRequired,  listReminders);
router.post("/reminders",          authRequired, requireRole("ADMIN"), createReminder);
router.delete("/reminders/:id",    authRequired, requireRole("ADMIN"), deleteReminder);

// ── Catálogo de ativos (Departamento > Categoria > Subcategoria) ────────────────
router.get("/asset-departments",              ...staffAccess, listAssetDepartments);
router.post("/asset-departments",             ...adminOnly,   createAssetDepartment);
router.patch("/asset-departments/:id",        ...adminOnly,   updateAssetDepartment);
router.delete("/asset-departments/:id",       ...adminOnly,   deleteAssetDepartment);
router.post("/asset-departments/:id/photo",   ...adminOnly,   uploadPhotoMiddleware, uploadDepartmentPhoto);
router.delete("/asset-departments/:id/photo", ...adminOnly,   deleteDepartmentPhoto);

router.get("/asset-categories",               ...staffAccess, listAssetCategories);
router.post("/asset-categories",              ...adminOnly,   createAssetCategory);
router.patch("/asset-categories/:id",         ...adminOnly,   updateAssetCategory);
router.delete("/asset-categories/:id",        ...adminOnly,   deleteAssetCategory);
router.post("/asset-categories/:id/photo",    ...adminOnly,   uploadPhotoMiddleware, uploadCategoryPhoto);
router.delete("/asset-categories/:id/photo",  ...adminOnly,   deleteCategoryPhoto);

router.get("/asset-subcategories",            ...staffAccess, listAssetSubcategories);
router.post("/asset-subcategories",           ...adminOnly,   createAssetSubcategory);
router.patch("/asset-subcategories/:id",      ...adminOnly,   updateAssetSubcategory);
router.delete("/asset-subcategories/:id",     ...adminOnly,   deleteAssetSubcategory);
router.post("/asset-subcategories/:id/photo", ...adminOnly,   uploadPhotoMiddleware, uploadSubcategoryPhoto);
router.delete("/asset-subcategories/:id/photo", ...adminOnly, deleteSubcategoryPhoto);

// ── Ativos ─────────────────────────────────────────────────────────────────────
router.get("/assets",                   ...staffAccess, listAssets);
router.post("/assets",                  ...staffAccess, createAsset);
router.post("/assets/backfill-from-tickets", ...adminOnly, backfillAssetsFromTickets);
router.get("/assets/counts",             ...staffAccess, assetCounts);
router.get("/assets/attribute-suggestions", ...staffAccess, getAttributeSuggestions);
router.get("/assets/:id",               ...staffAccess, getAsset);
router.patch("/assets/:id",             ...staffAccess, updateAsset);
router.delete("/assets/:id",            ...adminOnly,   deleteAsset);
router.post("/assets/:id/allocate",     ...staffAccess, allocateAsset);
router.post("/assets/:id/inventory-item", ...staffAccess, createInventoryItemForAsset);
router.post("/assets/:id/photo",        ...staffAccess, uploadPhotoMiddleware, uploadAssetPhoto);
router.delete("/assets/:id/photo",      ...staffAccess, deleteAssetPhoto);

// ── Inventário ─────────────────────────────────────────────────────────────────
router.get("/inventory/search-lite",                      authRequired,   searchInventoryLite);
router.get("/inventory/categories",                       ...staffAccess, listInventoryCategories);
router.get("/inventory",                                  ...staffAccess, listInventory);
router.post("/inventory",                                 ...staffAccess, createInventoryItem);
router.get("/inventory/:id",                              ...staffAccess, getInventoryItem);
router.patch("/inventory/:id",                            ...staffAccess, updateInventoryItem);
router.delete("/inventory/:id",                           ...adminOnly,   deleteInventoryItem);
router.get("/inventory/:id/units",                        ...staffAccess, listInventoryUnits);
router.get("/inventory/:id/movements",                    ...staffAccess, listInventoryMovements);
router.post("/inventory/:id/units",                       ...staffAccess, createUnit);
router.patch("/inventory/units/:unitId",                  ...staffAccess, updateUnit);
router.delete("/inventory/units/:unitId",                 ...staffAccess, deleteUnit);

// ── Push notifications ─────────────────────────────────────────────────────────
router.post("/push/subscribe",   authRequired, subscribePush);
router.delete("/push/subscribe", authRequired, unsubscribePush);

// ── Auditoria ──────────────────────────────────────────────────────────────────
router.get("/audit-logs", authRequired, requireRole("ADMIN"), listAuditLogs);

// ── Configurações do sistema (ADMIN) ───────────────────────────────────────────
router.get("/admin/config-flags", authRequired, requireRole("ADMIN"), getAdminFlags);
router.put("/admin/config-flags", authRequired, requireRole("ADMIN"), setAdminFlags);
router.get("/admin/waha",         authRequired, requireRole("ADMIN"), getWahaSettings);
router.put("/admin/waha",         authRequired, requireRole("ADMIN"), setWahaSettings);
router.post("/admin/waha/test",   authRequired, requireRole("ADMIN"), testWaha);
router.get("/admin/discord",       authRequired, requireRole("ADMIN"), getDiscordSettings);
router.put("/admin/discord",       authRequired, requireRole("ADMIN"), setDiscordSettings);
router.post("/admin/discord/test", authRequired, requireRole("ADMIN"), testDiscord);
router.post("/admin/discord/retry",  authRequired, requireRole("ADMIN"), retryDiscord);
router.post("/admin/discord/digest", authRequired, requireRole("ADMIN"), sendDigestNow);
router.post("/admin/discord/cleanup", authRequired, requireRole("ADMIN"), cleanDiscordNow);
router.get("/admin/zabbix",        authRequired, requireRole("ADMIN"), getZabbixSettings);
router.put("/admin/zabbix",        authRequired, requireRole("ADMIN"), setZabbixSettings);
router.post("/admin/zabbix/test",  authRequired, requireRole("ADMIN"), testZabbix);
router.get("/admin/switch-web",      authRequired, requireRole("ADMIN"), getSwitchWebSettings);
router.put("/admin/switch-web",      authRequired, requireRole("ADMIN"), setSwitchWebSettings);
router.post("/admin/switch-web/test", authRequired, requireRole("ADMIN"), testSwitchWeb);
router.get("/admin/ad",            authRequired, requireRole("ADMIN"), getAdSettings);
router.put("/admin/ad",            authRequired, requireRole("ADMIN"), setAdSettings);
router.post("/admin/ad/test",      authRequired, requireRole("ADMIN"), testAdTls);
router.put("/admin/ad/access",     authRequired, requireRole("ADMIN"), setAdAccess);
router.post("/ad/session",          authRequired, requireRole("ADMIN"), adLoginLimiter, adLogin);
router.get("/ad/session",           authRequired, requireRole("ADMIN"), adSessionStatus);
router.delete("/ad/session",        authRequired, requireRole("ADMIN"), adLogout);
router.get("/ad/users",             authRequired, requireRole("ADMIN"), adUsers);
router.post("/ad/users/reset-password", authRequired, requireRole("ADMIN"), adResetLimiter, adResetPassword);
router.post("/ad/users/account-state", authRequired, requireRole("ADMIN"), adResetLimiter, adSetAccountState);
router.get("/monitoring/server", authRequired, requireRole("ADMIN"), monitoringServer);
router.post("/monitoring/backups/report", requireBackupToken, reportBackup);
router.post("/monitoring/backups/requests/next", requireBackupToken, claimBackup);
router.post("/monitoring/backups/requests/:id/done", requireBackupToken, finishBackup);
router.post("/monitoring/backups/run", authRequired, requireRole("ADMIN"), runBackup);
router.get("/monitoring/backups", authRequired, requireRole("ADMIN"), getBackups);
router.get("/hosts",               authRequired, requireRole("ADMIN"), listHosts);
router.post("/hosts/problems/seen", authRequired, requireRole("ADMIN"), markProblemsSeen);
router.post("/hosts/groups/auto",   authRequired, requireRole("ADMIN"), autoGroupHosts);
router.post("/hosts/groups",        authRequired, requireRole("ADMIN"), createHostGroup);
router.patch("/hosts/groups/:id",   authRequired, requireRole("ADMIN"), updateHostGroup);
router.delete("/hosts/groups/:id",  authRequired, requireRole("ADMIN"), deleteHostGroup);
router.put("/hosts/members/:hostname", authRequired, requireRole("ADMIN"), setHostGroup);
router.post("/hosts/networks",       authRequired, requireRole("ADMIN"), createHostNetwork);
router.patch("/hosts/networks/:id",  authRequired, requireRole("ADMIN"), updateHostNetwork);
router.delete("/hosts/networks/:id", authRequired, requireRole("ADMIN"), deleteHostNetwork);

// ── SLA dos chamados ───────────────────────────────────────────────────────────
router.get("/sla/policy",      authRequired, requireRole("ADMIN"), getPolicy);
router.put("/sla/policy",      authRequired, requireRole("ADMIN"), setPolicy);
router.get("/sla/coverage",    authRequired, requireRole("ADMIN"), slaCoverage);
router.post("/sla/apply-open", authRequired, requireRole("ADMIN"), applyToOpen);
router.put("/tickets/:id/sla-justification", authRequired, requireRole("TECHNICIAN", "ADMIN"), justifySla(isTicketInTechnicianScope));

// ── Analytics ──────────────────────────────────────────────────────────────────
const analyticsAccess = [authRequired, requireRole("TECHNICIAN", "ADMIN")];
router.get("/analytics/by-unit",        ...analyticsAccess, ticketsByUnit);
router.get("/analytics/by-technician",  ...analyticsAccess, ticketsByTechnician);
router.get("/analytics/by-department",  ...analyticsAccess, ticketsByDepartment);
router.get("/analytics/by-category",    ...analyticsAccess, ticketsByCategory);
router.get("/analytics/by-subcategory", ...analyticsAccess, ticketsBySubcategory);
router.get("/analytics/avg-resolution",          ...analyticsAccess, avgResolutionByCategory);
router.get("/analytics/avg-resolution-by-unit",  ...analyticsAccess, avgResolutionByUnit);
router.get("/analytics/other",          ...analyticsAccess, otherReclassified);
router.get("/analytics/top-requesters", ...analyticsAccess, topRequesters);
router.get("/analytics/by-day",         ...analyticsAccess, ticketsByDay);
router.get("/analytics/by-month",       ...analyticsAccess, ticketsByMonth);
router.get("/analytics/sla",            ...analyticsAccess, ticketsSla);
router.get("/analytics/sla/report",     ...analyticsAccess, slaReport);
router.get("/analytics/sla/live",       ...analyticsAccess, slaLive);
router.get("/analytics/sla-by-unit",    ...analyticsAccess, ticketsSlaByUnit);
router.get("/analytics/tickets-detail", ...analyticsAccess, ticketsDetail);
router.get("/analytics/totals",         ...analyticsAccess, periodTotals);
// OS analytics
router.get("/analytics/os/by-status",  ...analyticsAccess, osByStatus);
router.get("/analytics/os/by-tipo",    ...analyticsAccess, osByTipo);
router.get("/analytics/os/by-unit",    ...analyticsAccess, osByUnit);
router.get("/analytics/os/by-tecnico", ...analyticsAccess, osByTecnico);
router.get("/analytics/os/by-month",   ...analyticsAccess, osByMonth);
router.get("/analytics/os/detail",     ...analyticsAccess, osDetail);

router.get("/analytics/assets/summary", ...analyticsAccess, assetsSummary);

// ── Feedback analytics (ADMIN only) ────────────────────────────────────────────
const feedbackAccess = [authRequired, requireRole("ADMIN")];
router.get("/analytics/feedback/summary",       ...feedbackAccess, feedbackSummary);
router.get("/analytics/feedback/by-technician", ...feedbackAccess, feedbackByTechnician);
router.get("/analytics/feedback/by-category",   ...feedbackAccess, feedbackByCategory);
router.get("/analytics/feedback/by-department", ...feedbackAccess, feedbackByDepartment);
router.get("/analytics/feedback/by-nucleo",     ...feedbackAccess, feedbackByNucleo);
router.get("/analytics/feedback/by-month",      ...feedbackAccess, feedbackByMonth);
router.get("/analytics/feedback/comments",      ...feedbackAccess, feedbackComments);
router.patch("/analytics/feedback/:id/response", ...feedbackAccess, respondToFeedback);
router.delete("/analytics/feedback/:id",         ...feedbackAccess, voidFeedback);

// ── Comparativo por setor (ADMIN only) ─────────────────────────────────────────
router.get("/analytics/department-compare/options", ...feedbackAccess, departmentCompareOptions);
router.get("/analytics/problem-assets",             ...feedbackAccess, problemAssets);
router.get("/analytics/department-compare",         ...feedbackAccess, departmentCompare);
router.get("/analytics/department-compare/tickets", ...feedbackAccess, departmentCompareTickets);

// Indicadores adicionais (atendimento, fluxo, OS, estoque, equipe, uso do sistema)
router.get("/analytics/tickets/insights", ...analyticsAccess, ticketInsights);
router.get("/analytics/tickets/backlog",  ...analyticsAccess, ticketBacklog);
router.get("/analytics/os/insights",      ...analyticsAccess, osInsights);
router.get("/analytics/inventory/insights", ...analyticsAccess, inventoryInsights);
router.get("/analytics/assets/insights",  ...analyticsAccess, assetsInsights);
router.get("/analytics/team/workload",    ...analyticsAccess, teamWorkload);
router.get("/analytics/audit/summary",         ...feedbackAccess, auditInsights);
router.get("/analytics/notifications/summary", ...feedbackAccess, notificationInsights);
router.get("/analytics/feedback/response-rate",      ...feedbackAccess, feedbackResponseRate);
router.get("/analytics/feedback/technician-trend",   ...feedbackAccess, feedbackTechnicianTrend);

export default router;
