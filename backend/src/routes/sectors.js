import { Router } from "express";
import { authRequired, requireRole, sectorStaff } from "../middleware/auth.js";
import {
  listSectors, getSectorConfig, listTeam, listMembers, addMember, removeMember, memberCandidates,
  adminOverview, createSector, getSectorAdmin, updateSector,
  listTemplates, checkAvailability, newModuleCandidates, reorderSectors, publishSector, unpublishSector, deleteSector,
  createCategory, updateCategory, deleteCategory, reorderCategories, getForm, saveForm, getTypeUsage,
  createType, updateType, deleteType, reorderTypes, uploadTypePhoto, deleteTypePhoto, uploadTypePhotoMiddleware,
  createRequest, listRequests, getRequest, deleteRequest, transitionRequest, assignRequest,
  setPriority, setRequestTags, createTag, updateTag, deleteTag,
  decideApproval, pendingApprovals, listMyRequestsAllSectors,
  listMessages, sendMessage, listComments, addComment, addFiles, downloadFile, removeFile, uploadAttachments,
  sectorCalendar, createSectorReminder, deleteSectorReminder, sectorReports, getFlow, saveFlow, resetFlow,
} from "../controllers/sectorController.js";

// Módulos de setor (ASCOM e os próximos) — tudo genérico por :code.
//  · authRequired puro: qualquer usuário logado abre solicitações e acompanha as próprias
//    (o controller restringe ao dono);
//  · read   = equipe, gestor e ADMIN da GTI (supervisão somente leitura);
//  · write  = só a equipe do módulo (quem atende);
//  · manage = só o gestor (ADMIN da GTI ou chefe do departamento do módulo).
const router = Router();
const read   = [authRequired, sectorStaff({ level: "read" })];
const write  = [authRequired, sectorStaff({ level: "write" })];
const manage = [authRequired, sectorStaff({ level: "manage" })];

router.get("/", authRequired, listSectors);
// Aprovações que esperam quem está logado (chefe de quem pede / gestor do módulo), em todos os módulos
router.get("/approvals/pending", authRequired, pendingApprovals);
// Pedidos do próprio usuário a todos os módulos (perfil › Meus chamados)
router.get("/requests/mine", authRequired, listMyRequestsAllSectors);

// Administração dos módulos: o ADMIN cria e vê todos; o gestor configura o próprio
// (as rotas /admin/... vêm antes das /:code/..., senão "admin" seria lido como código de módulo)
const adminOnly = [authRequired, requireRole("ADMIN")];
router.get("/admin/overview",          ...adminOnly, adminOverview);
router.get("/admin/check",             ...adminOnly, checkAvailability);
router.get("/admin/member-candidates", ...adminOnly, newModuleCandidates);
router.patch("/admin/reorder",         ...adminOnly, reorderSectors);
router.get("/templates",               ...adminOnly, listTemplates);
router.post("/",                       ...adminOnly, createSector);
router.get("/:code/admin",    ...manage, getSectorAdmin);
router.patch("/:code",        ...manage, updateSector);
// Exclusão de vez: só o ADMIN e só sem solicitações (com elas, desativa-se)
router.delete("/:code",       ...adminOnly, deleteSector);
// Rascunho × publicado (o gestor publica quando a lista de pendências estiver em dia)
router.post("/:code/publish",   ...manage, publishSector);
router.post("/:code/unpublish", ...manage, unpublishSector);

router.get("/:code/config", authRequired, getSectorConfig);
router.get("/:code/team", ...read, listTeam);

// Equipe (tag de técnico do módulo)
router.get("/:code/members",            ...read,   listMembers);
router.get("/:code/member-candidates",  ...manage, memberCandidates);
router.post("/:code/members",           ...manage, addMember);
router.delete("/:code/members/:userId", ...manage, removeMember);

// Formulário geral (construtor de campos)
router.get("/:code/form", ...manage, getForm);
router.put("/:code/form", ...manage, saveForm);

// Tags do módulo
router.post("/:code/tags",           ...manage, createTag);
router.patch("/:code/tags/:tagId",   ...manage, updateTag);
router.delete("/:code/tags/:tagId",  ...manage, deleteTag);

// Catálogo: categorias e subcategorias
router.post("/:code/categories",                 ...manage, createCategory);
router.patch("/:code/categories/reorder",        ...manage, reorderCategories);
router.patch("/:code/categories/:categoryId",    ...manage, updateCategory);
router.delete("/:code/categories/:categoryId",   ...manage, deleteCategory);
router.post("/:code/types",                  ...manage, createType);
router.patch("/:code/types/reorder",         ...manage, reorderTypes);
router.patch("/:code/types/:typeId",         ...manage, updateType);
router.get("/:code/types/:typeId/usage",     ...manage, getTypeUsage);
router.delete("/:code/types/:typeId",        ...manage, deleteType);
router.post("/:code/types/:typeId/photo",    ...manage, uploadTypePhotoMiddleware, uploadTypePhoto);
router.delete("/:code/types/:typeId/photo",  ...manage, deleteTypePhoto);

// Solicitações
router.post("/:code/requests",                         authRequired, uploadAttachments, createRequest);
router.get("/:code/requests",                          authRequired, listRequests);
router.get("/:code/requests/:id",                      authRequired, getRequest);
router.post("/:code/requests/:id/transition",          authRequired, transitionRequest);
router.patch("/:code/requests/:id/assign",             authRequired, assignRequest);
router.post("/:code/requests/:id/approval",            authRequired, decideApproval);
router.patch("/:code/requests/:id/priority",           authRequired, setPriority);
router.put("/:code/requests/:id/tags",                 authRequired, setRequestTags);
router.get("/:code/requests/:id/messages",             authRequired, listMessages);
router.post("/:code/requests/:id/messages",            authRequired, uploadAttachments, sendMessage);
router.get("/:code/requests/:id/comments",             authRequired, listComments);
router.post("/:code/requests/:id/comments",            authRequired, uploadAttachments, addComment);
router.post("/:code/requests/:id/files",               authRequired, uploadAttachments, addFiles);
router.get("/:code/requests/:id/files/:fileId",        authRequired, downloadFile);
router.delete("/:code/requests/:id/files/:fileId",     authRequired, removeFile);
router.delete("/:code/requests/:id",                   ...manage, deleteRequest);

// Fluxo de status (o gestor edita; equipe e supervisão leem)
router.get("/:code/flow",         ...read,   getFlow);
router.put("/:code/flow",         ...manage, saveFlow);
router.post("/:code/flow/reset",  ...manage, resetFlow);

// Calendário e relatórios (só equipe/supervisão)
router.get("/:code/calendar",                ...read,  sectorCalendar);
router.post("/:code/reminders",              ...write, createSectorReminder);
router.delete("/:code/reminders/:reminderId", ...write, deleteSectorReminder);
router.get("/:code/reports",                 ...read,  sectorReports);

export default router;
