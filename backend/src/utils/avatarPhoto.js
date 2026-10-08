import sharp from "sharp";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_AVATARS = path.join(__dirname, "../../uploads/avatars");

const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED = new Set(["jpeg", "png", "webp"]);

// Foto de perfil do técnico: uma por usuário, cada novo envio substitui a anterior. É recortada
// em quadrado (centralizada) e reduzida para 256px — o avatar nunca passa de ~96px na tela.
// O nome do arquivo leva timestamp para a URL mudar a cada troca e o navegador não manter a
// foto antiga em cache.
export async function saveAvatarPhoto(dataUrl, userId) {
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m) return { error: "Envie uma imagem JPG, PNG ou WebP." };
  const buffer = Buffer.from(m[1], "base64");
  if (buffer.length > MAX_BYTES) return { error: "Imagem muito grande. Máximo 3 MB." };

  let format;
  try { format = (await sharp(buffer).metadata()).format; } catch { return { error: "Imagem inválida." }; }
  if (!ALLOWED.has(format)) return { error: "Envie uma imagem JPG, PNG ou WebP." };

  const dir = path.join(UPLOADS_AVATARS, String(userId));
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const filename = `photo-${Date.now()}.jpg`;
  await sharp(buffer)
    .rotate()
    .resize({ width: 256, height: 256, fit: "cover", position: "centre" })
    .jpeg({ quality: 85 })
    .toFile(path.join(dir, filename));
  return { filename };
}

export function avatarUrl(userId, filename) {
  return filename ? `/uploads/avatars/${userId}/${filename}` : null;
}

export async function deleteAvatarPhoto(userId) {
  await fs.rm(path.join(UPLOADS_AVATARS, String(userId)), { recursive: true, force: true });
}
