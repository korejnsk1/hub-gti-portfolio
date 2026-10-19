import { Router } from "express";
import { authRequired, sectorStaff } from "../middleware/auth.js";
import {
  listSectors, getSectorConfig, listTeam,
  createType, updateType, deleteType, reorderTypes, uploadTypePhoto, deleteTypePhoto, uploadTypePhotoMiddleware,
  createRequest, listRequests, getRequest, transitionRequest, assignRequest,
  listMessages, sendMessage, addFiles, downloadFile, removeFile, uploadAttachments,
  sectorCalendar, createSectorReminder, deleteSectorReminder, sectorReports, getFlow, saveFlow, resetFlow,
} from "../controllers/sectorController.js";

// Módulos de setor (ASCOM e os próximos) — tudo genérico por :code.
//  · authRequired puro: qualquer usuário logado abre solicitações e acompanha as próprias
//    (o controller restringe ao dono);
//  · read  = equipe do setor + ADMIN da GTI (supervisão somente leitura);
//  · write = só a equipe do setor.
const router = Router();
const read  = [authRequired, sectorStaff({ write: false })];
const write = [authRequired, sectorStaff({ write: true })];

router.get("/", authRequired, listSectors);
router.get("/:code/config", authRequired, getSectorConfig);
router.get("/:code/team", ...read, listTeam);

// Catálogo
router.post("/:code/types",                  ...write, createType);
router.patch("/:code/types/reorder",         ...write, reorderTypes);
router.patch("/:code/types/:typeId",         ...write, updateType);
router.delete("/:code/types/:typeId",        ...write, deleteType);
router.post("/:code/types/:typeId/photo",    ...write, uploadTypePhotoMiddleware, uploadTypePhoto);
router.delete("/:code/types/:typeId/photo",  ...write, deleteTypePhoto);

// Solicitações
router.post("/:code/requests",                         authRequired, uploadAttachments, createRequest);
router.get("/:code/requests",                          authRequired, listRequests);
router.get("/:code/requests/:id",                      authRequired, getRequest);
router.post("/:code/requests/:id/transition",          authRequired, transitionRequest);
router.patch("/:code/requests/:id/assign",             authRequired, assignRequest);
router.get("/:code/requests/:id/messages",             authRequired, listMessages);
router.post("/:code/requests/:id/messages",            authRequired, sendMessage);
router.post("/:code/requests/:id/files",               authRequired, uploadAttachments, addFiles);
router.get("/:code/requests/:id/files/:fileId",        authRequired, downloadFile);
router.delete("/:code/requests/:id/files/:fileId",     authRequired, removeFile);

// Fluxo de status (a equipe do setor edita; o ADMIN da GTI só lê)
router.get("/:code/flow",         ...read,  getFlow);
router.put("/:code/flow",         ...write, saveFlow);
router.post("/:code/flow/reset",  ...write, resetFlow);

// Calendário e relatórios (só equipe/supervisão)
router.get("/:code/calendar",                ...read,  sectorCalendar);
router.post("/:code/reminders",              ...write, createSectorReminder);
router.delete("/:code/reminders/:reminderId", ...write, deleteSectorReminder);
router.get("/:code/reports",                 ...read,  sectorReports);

export default router;
