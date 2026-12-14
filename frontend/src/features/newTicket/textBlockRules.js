// Regras de bloqueio por texto configuradas na subcategoria (painel de Categorias, só ADMIN).
// Arquivo idêntico em frontend/src/features/newTicket/ e backend/src/utils/: o front avisa enquanto a
// pessoa digita e o back recusa o chamado de novo, então os dois precisam decidir igual.
//
// Formato salvo em Subcategory.blockRules (JSON):
//   [{ id, pattern, message, action: "block" | "allow", enabled, label }]
// As regras são lidas em ordem e a primeira que casa decide: "block" barra com a mensagem dela,
// "allow" libera (serve de exceção, ex.: "não consigo acessar" antes de "acesso").

export const MAX_RULES = 30;
export const MAX_PATTERN = 8000;
export const MAX_MESSAGE = 500;
// Limite do texto testado: o campo de descrição já é limitado a 2000 no back.
const MAX_TEXT = 4000;

// ── Normalização ─────────────────────────────────────────────────────────────
// Sem acento e minúsculo.
const strip = (s) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Letras repetidas viram uma só ("contaa", "criarr", "accesso" → "conta", "criar", "aceso").
const squeeze = (s) => s.replace(/([a-z])\1+/g, "$1");

// Dígitos/símbolos no lugar de letras dentro de palavras ("c0nta", "cr1ar", "@cesso").
// Só troca quando encostado numa letra, então "windows 10" fica como está.
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };
const unleet = (s) =>
  s.replace(/[013457@$]+(?=[a-z])|(?<=[a-z])[013457@$]+/g, (m) => [...m].map((ch) => LEET[ch]).join(""));

// Letras soltas separadas ("c.r.i.a.r", "c-o-n-t-a", "c r i a r"); 3+ letras para não colar "a e o".
const joinSpelled = (s) =>
  s.replace(/\b[a-z](?:[\s._*-]+[a-z]\b){2,}/g, (m) => m.replace(/[\s._*-]+/g, ""));

const plainText = (s) => strip(s).slice(0, MAX_TEXT);
const squeezedText = (s) => squeeze(joinSpelled(unleet(plainText(s))));

// O padrão escrito pelo admin passa pelo mesmo tratamento: sem acento ("permissão" vale para
// "permissao") e, na segunda versão, com letras repetidas reduzidas ("acesso" → "aceso") para
// casar com o texto reduzido. Letra logo após "\" é sintaxe (\w, \s, \b) e não é mexida.
const squeezePattern = (src) => src.replace(/(?<!\\)([a-z])\1+/gi, "$1");

// ── Compilação ───────────────────────────────────────────────────────────────
const cache = new Map();

function compile(pattern) {
  if (cache.has(pattern)) return cache.get(pattern);
  const src = pattern.normalize("NFD").replace(/[̀-ͯ]/g, "");
  let out = null;
  try {
    const plain = new RegExp(src, "i");
    let squeezed = null;
    try { squeezed = new RegExp(squeezePattern(src), "i"); } catch { /* sem a versão reduzida */ }
    out = { plain, squeezed };
  } catch {
    out = null; // padrão inválido: a regra é ignorada (o painel não deixa salvar assim)
  }
  if (cache.size > 500) cache.clear();
  cache.set(pattern, out);
  return out;
}

// Diz se a regex é válida; devolve a mensagem de erro do JS ou null.
export function patternError(pattern) {
  if (!String(pattern ?? "").trim()) return "Padrão vazio";
  if (pattern.length > MAX_PATTERN) return `Padrão muito longo (máx. ${MAX_PATTERN} caracteres)`;
  try { new RegExp(pattern, "i"); return null; } catch (e) { return e.message; }
}

// ── Leitura das regras salvas ────────────────────────────────────────────────
export function parseBlockRules(raw) {
  let list = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((r) => r && typeof r.pattern === "string" && r.pattern.trim())
    .map((r, i) => ({
      id: String(r.id || `rule_${i}`),
      label: typeof r.label === "string" ? r.label : "",
      pattern: r.pattern,
      message: typeof r.message === "string" ? r.message : "",
      action: r.action === "allow" ? "allow" : "block",
      enabled: r.enabled !== false,
    }));
}

// Valida e limpa a lista vinda do painel. Devolve { rules } ou { error }.
export function sanitizeBlockRules(input) {
  if (input == null || input === "") return { rules: [] };
  let list = input;
  if (typeof input === "string") {
    try { list = JSON.parse(input); } catch { return { error: "Regras de bloqueio: JSON inválido" }; }
  }
  if (!Array.isArray(list)) return { error: "Regras de bloqueio: esperado uma lista" };
  if (list.length > MAX_RULES) return { error: `Máximo de ${MAX_RULES} regras por subcategoria` };
  const rules = [];
  for (const [i, r] of list.entries()) {
    const n = i + 1;
    const pattern = String(r?.pattern ?? "").trim();
    const err = patternError(pattern);
    if (err) return { error: `Regra ${n}: ${err}` };
    const action = r?.action === "allow" ? "allow" : "block";
    const message = String(r?.message ?? "").trim();
    if (action === "block" && !message) return { error: `Regra ${n}: informe a mensagem exibida ao bloquear` };
    if (message.length > MAX_MESSAGE) return { error: `Regra ${n}: mensagem muito longa (máx. ${MAX_MESSAGE})` };
    rules.push({
      id: String(r?.id || `rule_${Date.now()}_${i}`).slice(0, 60),
      label: String(r?.label ?? "").trim().slice(0, 80),
      pattern,
      message,
      action,
      enabled: r?.enabled !== false,
    });
  }
  return { rules };
}

// ── Avaliação ────────────────────────────────────────────────────────────────
// Devolve a regra "block" que barrou o texto, ou null se pode seguir.
export function findBlockingRule(rules, text) {
  const list = Array.isArray(rules) ? rules : parseBlockRules(rules);
  if (!list.length || !String(text ?? "").trim()) return null;
  const plain = plainText(text);
  const squeezed = squeezedText(text);
  for (const rule of list) {
    if (!rule.enabled) continue;
    const re = compile(rule.pattern);
    if (!re) continue;
    const hit = re.plain.test(plain) || (re.squeezed?.test(squeezed) ?? false);
    if (hit) return rule.action === "block" ? rule : null;
  }
  return null;
}

// Para o "Testar" do painel: qual regra casou (inclusive "allow"), na ordem de avaliação.
export function explainMatch(rules, text) {
  const list = Array.isArray(rules) ? rules : parseBlockRules(rules);
  const plain = plainText(text);
  const squeezed = squeezedText(text);
  for (const [index, rule] of list.entries()) {
    if (!rule.enabled) continue;
    const re = compile(rule.pattern);
    if (!re) continue;
    if (re.plain.test(plain) || (re.squeezed?.test(squeezed) ?? false)) return { index, rule };
  }
  return null;
}

export const DEFAULT_BLOCK_MESSAGE = "Esta solicitação não pode ser aberta por esta opção.";
