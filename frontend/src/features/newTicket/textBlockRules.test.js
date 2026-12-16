import { describe, expect, it } from "vitest";
import { combineBlockRules, explainMatch, findBlockingRule, parseBlockRules, patternError, sanitizeBlockRules } from "./textBlockRules.js";
import { readFileSync } from "node:fs";

const block = (pattern, message = "bloqueado") => ({ id: pattern, pattern, message, action: "block", enabled: true });
const allow = (pattern) => ({ id: pattern, pattern, message: "", action: "allow", enabled: true });

describe("findBlockingRule", () => {
  const rules = [
    block(String.raw`\bfalhas?\s+(de\s+)?confianca\b`, "use Falha de confiança"),
    allow(String.raw`\bnao\s+consig\w*|\berro\s+ao\b`),
    block(String.raw`\b(criar|cadastrar)\b.{0,30}\b(conta|usuario|login)s?\b`, "use Criação de usuário"),
    block("permissão", "use Acesso"),
  ];

  it.each([
    ["Criar conta", "use Criação de usuário"],
    ["Criar contaa", "use Criação de usuário"],
    ["criarr   CONTAAA", "use Criação de usuário"],
    ["cr1ar c0nta", "use Criação de usuário"],
    ["c r i a r conta", "use Criação de usuário"],
    ["preciso cadastrar o login do estagiário", "use Criação de usuário"],
    ["permissao no protocolo", "use Acesso"],
    ["PERMISSÃO", "use Acesso"],
    ["não consigo entrar, falha de confiança", "use Falha de confiança"],
  ])("bloqueia %s", (text, message) => {
    expect(findBlockingRule(rules, text)?.message).toBe(message);
  });

  it.each(["não consigo criar conta", "erro ao criar conta", "impressora atolada", "o windows 10 travou", ""])(
    "libera %s",
    (text) => {
      expect(findBlockingRule(rules, text)).toBeNull();
    },
  );

  it("ignora regra desativada e regra inválida", () => {
    expect(findBlockingRule([{ ...block("conta"), enabled: false }], "conta")).toBeNull();
    expect(findBlockingRule([block("(conta")], "conta")).toBeNull();
  });

  it("aceita as regras salvas como JSON (string do banco)", () => {
    expect(findBlockingRule(JSON.stringify([block("conta")]), "contaa")).not.toBeNull();
    expect(findBlockingRule("lixo", "conta")).toBeNull();
    expect(findBlockingRule(null, "conta")).toBeNull();
  });

  it("explainMatch aponta também a exceção que liberou", () => {
    expect(explainMatch(rules, "não consigo criar conta")).toMatchObject({ index: 1 });
    expect(explainMatch(rules, "bom dia")).toBeNull();
  });
});

describe("sanitizeBlockRules / patternError", () => {
  it("recusa regex inválida, mensagem vazia e listas grandes", () => {
    expect(patternError("(abc")).toMatch(/Unterminated|invalid/i);
    expect(sanitizeBlockRules([{ pattern: "(abc", message: "x" }]).error).toMatch(/^Regra 1/);
    expect(sanitizeBlockRules([{ pattern: "abc", message: "  " }]).error).toMatch(/mensagem/);
    expect(sanitizeBlockRules(Array.from({ length: 31 }, () => block("a"))).error).toMatch(/Máximo/);
  });

  it("regra de exceção não precisa de mensagem; vazio vira lista vazia", () => {
    expect(sanitizeBlockRules([allow("nao consigo")]).rules).toHaveLength(1);
    expect(sanitizeBlockRules(null).rules).toEqual([]);
    expect(parseBlockRules("[]")).toEqual([]);
  });
});
describe("bloqueios universais da categoria", () => {
  const sub = JSON.stringify([allow(String.raw`\bnao\s+consig\w*`), block("impressora", "use Impressora")]);
  const cat = JSON.stringify([block("senha", "use Redefinir senha")]);

  it("valem em qualquer subcategoria, mesmo sem regra própria", () => {
    expect(findBlockingRule(combineBlockRules(null, cat), "trocar senha")?.message).toBe("use Redefinir senha");
    expect(findBlockingRule(combineBlockRules(sub, cat), "trocar senha")?.message).toBe("use Redefinir senha");
  });

  it("a subcategoria é lida antes: o bloqueio dela e a exceção dela vencem", () => {
    expect(findBlockingRule(combineBlockRules(sub, cat), "impressora e senha")?.message).toBe("use Impressora");
    expect(findBlockingRule(combineBlockRules(sub, cat), "não consigo trocar a senha")).toBeNull();
  });

  it("sem regras em nenhum lado, libera", () => {
    expect(combineBlockRules(null, undefined)).toEqual([]);
    expect(findBlockingRule(combineBlockRules(null, null), "senha")).toBeNull();
  });
});

it("front e back usam o mesmo arquivo de regras", () => {
  const front = readFileSync(new URL("./textBlockRules.js", import.meta.url), "utf8");
  const back = readFileSync(new URL("../../../../backend/src/utils/textBlockRules.js", import.meta.url), "utf8");
  expect(front).toBe(back);
});
