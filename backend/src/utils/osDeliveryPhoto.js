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

// Decodifica o data-URL da foto de recebimento e persiste em uploads/os/{osId}/,
// reaproveitando o mesmo diretório da galeria de imagens da OS. Retorna o nome
// do arquivo ou null se o data-URL for inválido.
export async function saveDeliveryPhoto(dataUrl, osId) {
  const match = dataUrl.match(DATA_URL_RE);
  if (!match) return null;

  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (buffer.length === 0) return null;

  const dir = path.join(UPLOADS_OS, String(osId));
  await fs.mkdir(dir, { recursive: true });

  const filename = `delivery-${randomUUID()}.${EXT_BY_MIME[match[1]]}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  return filename;
}

export function deliveryPhotoUrl(osId, filename) {
  if (!filename) return null;
  return `/uploads/os/${osId}/${filename}`;
}
