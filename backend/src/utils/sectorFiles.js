import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, "../../uploads");

// Anexos das solicitações ficam FORA do que o /uploads serve publicamente (ver app.js): só saem
// pela rota autenticada do módulo, que confere se quem pede é o dono ou a equipe do setor.
export const REQUEST_FILES_DIR = path.join(UPLOADS, "sector-files");
export const TYPE_PHOTOS_DIR = path.join(UPLOADS, "sector-types");

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_FILES_PER_REQUEST = 40;

// extensão → [tipo para servir, abre no navegador?]. Imagem matricial e PDF abrem inline; o resto
// (inclui SVG, que pode carregar script) só baixa.
const ALLOWED = {
  jpg: ["image/jpeg", true], jpeg: ["image/jpeg", true], png: ["image/png", true],
  gif: ["image/gif", true], webp: ["image/webp", true], pdf: ["application/pdf", true],
  svg: ["image/svg+xml", false], doc: ["application/msword", false],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", false],
  xls: ["application/vnd.ms-excel", false],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", false],
  ppt: ["application/vnd.ms-powerpoint", false],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", false],
  txt: ["text/plain", false], zip: ["application/zip", false], rar: ["application/vnd.rar", false],
  psd: ["image/vnd.adobe.photoshop", false], ai: ["application/postscript", false],
  eps: ["application/postscript", false], cdr: ["application/octet-stream", false],
  mp4: ["video/mp4", false],
};

// O multer lê o nome do arquivo como latin1; sem converter, "relatório.pdf" vira "relatÃ³rio.pdf"
export function decodeOriginalName(name) {
  const decoded = Buffer.from(String(name || ""), "latin1").toString("utf8");
  return path.basename(decoded).replace(/[\r\n"\\/]/g, "_").slice(0, 180) || "arquivo";
}

export function fileExt(originalName) {
  const ext = path.extname(originalName).slice(1).toLowerCase();
  return ALLOWED[ext] ? ext : null;
}

export function serveInfo(storedName) {
  const ext = path.extname(storedName).slice(1).toLowerCase();
  const [mime, inline] = ALLOWED[ext] ?? ["application/octet-stream", false];
  return { mime, inline };
}

export async function saveRequestFile(requestId, file, originalName, ext) {
  const dir = path.join(REQUEST_FILES_DIR, String(requestId));
  await fs.mkdir(dir, { recursive: true });
  const filename = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  await fs.writeFile(path.join(dir, filename), file.buffer);
  return filename;
}

export function requestFilePath(requestId, filename) {
  return path.join(REQUEST_FILES_DIR, String(requestId), path.basename(filename));
}

export async function deleteRequestFile(requestId, filename) {
  await fs.rm(requestFilePath(requestId, filename), { force: true });
}

export async function deleteRequestFiles(requestId) {
  await fs.rm(path.join(REQUEST_FILES_DIR, String(requestId)), { recursive: true, force: true });
}

// Foto do item do catálogo: o nome leva timestamp para a URL mudar a cada troca (cache do navegador)
export async function saveTypePhoto(buffer, typeId) {
  const dir = path.join(TYPE_PHOTOS_DIR, String(typeId));
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const filename = `photo-${Date.now()}.jpg`;
  await sharp(buffer)
    .rotate()
    .resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toFile(path.join(dir, filename));
  return `/uploads/sector-types/${typeId}/${filename}`;
}

export async function deleteTypePhotos(typeId) {
  await fs.rm(path.join(TYPE_PHOTOS_DIR, String(typeId)), { recursive: true, force: true });
}
