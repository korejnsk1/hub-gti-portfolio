const strip = (s) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Categorias onde vale
const CODES = new Set(["SIGED", "NETSERVER"]);
const isTargetCategory = (c) => {
  const name = strip(c?.name).replace(/\s*\/\s*/g, "/").trim();
  return CODES.has(c?.code) || name === "siged" || /^redes?\/(servidor|sistema)s?\/pastas?$/.test(name);
};
const isOutroOption = (s) => /^outros?\b/.test(strip(s?.name).trim());

// Se no meio da frase aparece um objeto ("criar pasta para o usuário",
// "transferir a impressora do setor"), o pedido não é sobre pessoa e não bloqueia.
const OBJETOS = "pastas?|arquivos?|impressoras?|computador(?:es)?|equipamentos?|monitor(?:es)?|maquinas?|notebooks?|pcs?|mesas?";
const gap = (n) => `(?:\\W+(?!(?:${OBJETOS})\\b)\\w+){0,${n}}\\W+`;
const both = (a, b, n) => [
  new RegExp(`\\b(?:${a})\\b${gap(n)}\\b(?:${b})\\b`),
  new RegExp(`\\b(?:${b})\\b${gap(n)}\\b(?:${a})\\b`),
];

const USUARIO = "usuarios?|contas?|logins?";
const ACESSO = "acessos?|permiss(?:ao|oes)|credenciais?|perfi(?:l|s)";
const SENHA = "senhas?";
const RECURSOS =
  "grupos?|diretorios?|pastas?(?:\\s+compartilhadas?)?|servidor(?:es)?|redes?|vpns?|modulos?|" +
  "sistemas?|e-?mails?|licencas?";
const ACOES_GESTAO =
  "cria(?:r|cao|m)?|crie|cadastr\\w*|gerar|gere|inclu\\w*|adicion\\w*|vincul\\w*|" +
  "associ\\w*|atribu\\w*|bloque\\w*|desbloque\\w*|reativ\\w*|desativ\\w*|renov\\w*|" +
  "redefin\\w*|reset\\w*|transfer\\w*|migr\\w*|exclu\\w*|apag\\w*|remov\\w*|delet\\w*|" +
  "atualiz\\w*|alter\\w*|modific\\w*|edit\\w*|troc\\w*|mud\\w*|mape\\w*|solicit\\w*|" +
  "ped\\w*|precis\\w*|necessit\\w*|configur\\w*|liber\\w*";
const SETOR   = "setor(?:es)?|departamentos?|depto|dpto";
const TRUST_FAILURE = /\bfalhas?\s+(?:de\s+)?confianca\b/;
const ISSUE_REPORT =
  /\b(?:nao\s+(?:consigo|consegue|conseguimos|conseguem|posso|pode|podemos|podem)|(?:erro|falha|problema|dificuldade)s?\s+(?:ao|para|em|com)|nao\s+(?:esta|estao)\s+(?:funcionando|funcionar|abre|abrindo|mapeia|mapeando|acessa|acessando))\b/;

const PADROES = [
  // criar usuário ou conta
  ...both("cria(?:r|cao|m)?|crie|criem|cadastr\\w*|gerar|gere", USUARIO, 4),
  ...both("nov[oa]s?", USUARIO, 1),
  // conceder, alterar ou retirar acesso/permissões
  ...both(
    "cria(?:r|cao|m)?|crie|cadastr\\w*|gerar|gere|conced\\w*|liber\\w*|autoriza\\w*|" +
      "habilit\\w*|ativ\\w*|fornec\\w*|disponibiliz\\w*|solicit\\w*|ped\\w*|precis\\w*|" +
      "necessit\\w*|revog\\w*|remov\\w*|alter\\w*|mud\\w*|atualiz\\w*|dar|deu|deem|" +
      ACOES_GESTAO,
    ACESSO,
    4,
  ),
  ...both("nov[oa]s?", ACESSO, 1),
  ...both(`${ACOES_GESTAO}|liber\\w*`, `${USUARIO}|${RECURSOS}`, 4),
  ...both(ACOES_GESTAO, SENHA, 4),
  ...both(ACOES_GESTAO, SETOR, 4),
  // realocar / mudar alguém de setor ou departamento
  ...both("realoc\\w*|remaneja\\w*|transfer\\w*|transfir\\w*", SETOR, 5),
  ...both("mud\\w*|troc\\w*|alter\\w*", SETOR, 1),
  new RegExp(`\\b(?:mud\\w*|troc\\w*|alter\\w*|mover|move|movimentar|passar|passa|passou)\\b${gap(4)}\\bde\\s+(?:outro\\s+)?(?:${SETOR})\\b`),
];

export function textRequestsRestrictedAction(text) {
  const t = strip(text);
  if (TRUST_FAILURE.test(t)) return true;
  if (ISSUE_REPORT.test(t)) return false;
  return PADROES.some((re) => re.test(t));
}

export const OUTRO_BLOCK_MESSAGE =
  'Esta solicitação não pode ser aberta pela opção "Outro". Volte e escolha a subcategoria específica; ' +
  'para falha de confiança, selecione "Falha de confiança".';

export function isOutroBlocked(category, subcategory, text) {
  if (!category || !subcategory || !text) return false;
  return isTargetCategory(category) && isOutroOption(subcategory) && textRequestsRestrictedAction(text);
}