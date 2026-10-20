// Formatos aceitos nos anexos dos módulos. Sem dependências: o teste do frontend importa este arquivo
// para conferir que o espelho em frontend/src/features/sector/formUtils.js não se desencontrou.

// extensão → [tipo para servir, abre no navegador?]. Imagem matricial e PDF abrem inline; o resto
// (inclui SVG, que pode carregar script) só baixa.
export const ALLOWED = {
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
  odt: ["application/vnd.oasis.opendocument.text", false],
  ods: ["application/vnd.oasis.opendocument.spreadsheet", false],
  odp: ["application/vnd.oasis.opendocument.presentation", false],
};

// Tipo do campo de anexo → extensões aceitas. `files` aceita tudo o que está em ALLOWED. SVG, PSD, AI
// e afins ficam só em `files`: "Imagens" é o que abre no navegador e vira miniatura.
export const FILE_FIELD_EXTS = {
  images: ["jpg", "jpeg", "png", "gif", "webp"],
  documents: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "odt", "ods", "odp"],
  files: Object.keys(ALLOWED),
};
const FILE_FIELD_NAMES = { images: "imagens (JPG, PNG, GIF, WEBP)", documents: "documentos (PDF, Word, Excel, PowerPoint, TXT, OpenDocument)" };

export const fileFieldAccepts = (type, ext) => Object.hasOwn(FILE_FIELD_EXTS, type) && FILE_FIELD_EXTS[type].includes(ext);
export const fileFieldDescription = (type) => FILE_FIELD_NAMES[type] ?? "arquivos";

// Formatos que abrem no navegador precisam ser o que dizem ser: um HTML renomeado para .png não pode
// passar por imagem. Devolve a extensão real (uma foto .jpg que na verdade é PNG é guardada como .png)
// ou null se o conteúdo não bate.
export function sniffExt(buffer, ext) {
  if (!Object.hasOwn(ALLOWED, ext) || !ALLOWED[ext][1]) return ext;
  const b = buffer ?? Buffer.alloc(0);
  const ascii = (start, end) => b.subarray(start, end).toString("latin1");
  if (ext === "pdf") return ascii(0, 1024).includes("%PDF-") ? "pdf" : null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ext === "jpeg" ? "jpeg" : "jpg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}
