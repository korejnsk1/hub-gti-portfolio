import sharp from "sharp";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname       = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_CATALOG = path.join(__dirname, "../../uploads/asset-catalog");

// Foto única por entidade (departamento/categoria/subcategoria/item) — não é galeria,
// cada novo upload substitui a anterior. Reaproveita o mesmo diretório para todo tipo,
// distinguido pelo prefixo `type` (department|category|subcategory|item) + id.
// Nome do arquivo leva timestamp para que a URL mude a cada upload — caso contrário o
// navegador mantém a imagem antiga em cache mesmo após o conteúdo ser substituído.
export async function saveCatalogPhoto(buffer, type, id) {
  const dir = path.join(UPLOADS_CATALOG, type, String(id));
  await fs.mkdir(dir, { recursive: true });
  const filename = `photo-${Date.now()}.jpg`;
  await sharp(buffer)
    .rotate()
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toFile(path.join(dir, filename));
  return filename;
}

export function catalogPhotoUrl(type, id, filename) {
  if (!filename) return null;
  return `/uploads/asset-catalog/${type}/${id}/${filename}`;
}

export async function deleteCatalogPhoto(type, id) {
  const dir = path.join(UPLOADS_CATALOG, type, String(id));
  await fs.rm(dir, { recursive: true, force: true });
}
