import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_OS = path.join(__dirname, "../../uploads/os");

const EXT_BY_MIME = {
  "image/png":  "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;

// Decodifica e persiste um data-URL de imagem em uploads/os/{osId}/, reaproveitando o
// mesmo diretório da galeria de imagens da OS. Retorna o nome do arquivo ou null se o
// data-URL for inválido — usado tanto pela foto de entrega quanto pelas fotos de
// devolução de itens de evento.
async function saveOsPhoto(dataUrl, osId, prefix) {
  const match = dataUrl.match(DATA_URL_RE);
  if (!match) return null;

  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (buffer.length === 0) return null;

  const dir = path.join(UPLOADS_OS, String(osId));
  await fs.mkdir(dir, { recursive: true });

  const filename = `${prefix}-${randomUUID()}.${EXT_BY_MIME[match[1]]}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  return filename;
}

export async function saveDeliveryPhoto(dataUrl, osId) {
  return saveOsPhoto(dataUrl, osId, "delivery");
}

// Salva até 5 fotos de devolução de itens de evento. Para no primeiro data-URL inválido
// e retorna null (o caller decide como reportar o erro) — evita salvar parte das fotos
// e falhar no meio, deixando arquivos órfãos.
export async function saveItemReturnPhotos(dataUrls, osId) {
  const filenames = [];
  for (const dataUrl of dataUrls) {
    const filename = await saveOsPhoto(dataUrl, osId, "return");
    if (!filename) return null;
    filenames.push(filename);
  }
  return filenames;
}

export function deliveryPhotoUrl(osId, filename) {
  if (!filename) return null;
  return `/uploads/os/${osId}/${filename}`;
}

export function osPhotoUrl(osId, filename) {
  if (!filename) return null;
  return `/uploads/os/${osId}/${filename}`;
}
