// PRNG com semente: o simulador gera sempre os mesmos dados para a mesma semente
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export const nowSec = () => Math.floor(Date.now() / 1000);

function cpfDigit(digits) {
  const sum = digits.reduce((acc, d, i) => acc + d * (digits.length + 1 - i), 0);
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
}

export function isValidCpf(value) {
  const cpf = String(value ?? "").replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const d = cpf.split("").map(Number);
  return cpfDigit(d.slice(0, 9)) === d[9] && cpfDigit(d.slice(0, 10)) === d[10];
}

export function makeCpf(rand) {
  const base = Array.from({ length: 9 }, () => Math.floor(rand() * 10));
  if (base.every((d) => d === base[0])) base[8] = (base[8] + 1) % 10;
  const d1 = cpfDigit(base);
  const d2 = cpfDigit([...base, d1]);
  return [...base, d1, d2].join("");
}

// Casamento de padrões do item.get: com searchWildcardsEnabled o padrão vale inteiro e "*" é qualquer
// coisa; sem ele, o Zabbix procura o texto em qualquer parte. Nos dois casos sem diferenciar maiúsculas.
export function searchMatcher(pattern, wildcards) {
  const esc = String(pattern).replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const body = wildcards ? `^${esc.replace(/\*/g, ".*")}$` : esc.replace(/\*/g, "\\*");
  const re = new RegExp(body, "i");
  return (value) => re.test(String(value ?? ""));
}
