import { MAX_IMAGE_BYTES } from "./constants";

// Lê uma imagem como data URL (é assim que a API recebe anexos). Rejeita acima de 3 MB.
export function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Nenhum arquivo"));
    if (file.size > MAX_IMAGE_BYTES) return reject(new Error("Imagem muito grande. Máximo 3 MB."));
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem"));
    reader.readAsDataURL(file);
  });
}

export const fmtDateTime = (iso) => new Date(iso).toLocaleString("pt-BR");
export const firstName = (name, fallback) => name?.split(" ")[0] || fallback;
