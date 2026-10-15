export function maskPhone(v) {
  const d = String(v ?? "").replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const phoneDigits = (v) => String(v ?? "").replace(/\D/g, "");
export const isValidPhone = (v) => { const n = phoneDigits(v).length; return n >= 10 && n <= 11; };
export const isValidEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? "").trim());

// Orientação, não regra: o servidor só exige 6 caracteres.
export function passwordStrength(pw) {
  const s = String(pw ?? "");
  if (!s) return { score: 0, label: "" };
  let score = 0;
  if (s.length >= 6) score++;
  if (s.length >= 10) score++;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) score++;
  if (/\d/.test(s) && /[^A-Za-z0-9]/.test(s)) score++;
  if (s.length < 6) return { score: 1, label: "Muito curta" };
  return { score: Math.max(1, score), label: ["", "Fraca", "Razoável", "Boa", "Forte"][Math.max(1, score)] };
}
