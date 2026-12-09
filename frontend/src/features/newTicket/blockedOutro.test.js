import { describe, expect, it } from "vitest";
import { isOutroBlocked } from "./blockedOutro.js";

const siged = { code: "SIGED", name: "SIGED" };
const outro = { name: "Outro" };

describe("isOutroBlocked", () => {
  it.each([
    "criar acesso",
    "liberar acesso ao SIGED",
    "solicito permissão no sistema",
    "remover o perfil de acesso",
    "necessito de credenciais",
    "incluir usuário no grupo",
    "adicionar ao grupo",
    "vincular diretório",
    "associar pasta compartilhada",
    "atribuir perfil",
    "bloquear conta",
    "desbloquear conta",
    "reativar usuário",
    "liberar VPN",
    "desativar sistema",
    "renovar licença",
    "redefinir credenciais",
    "excluir usuário",
    "remover usuário",
    "atualizar usuário",
    "reset de senha",
    "redefinir senha",
    "criar pasta",
    "criação de pasta",
    "mapeamento de pasta",
    "mapear pasta",
    "solicitar VPN",
    "configurar VPN",
    "cadastrar setor",
    "criar setor",
    "falha de confiança",
    "transferir servidor",
    "migrar acesso",
    "vincular e-mail",
    "migrar módulo",
  ])("blocks access-management request: %s", (text) => {
    expect(isOutroBlocked(siged, outro, text)).toBe(true);
  });

  it.each([
    "grupo",
    "diretório",
    "VPN",
    "licença",
    "nao consigo acessar o sistema",
    "o acesso a pasta esta falhando",
    "não consigo criar pasta",
    "erro ao mapear pasta",
    "não consigo redefinir senha",
    "problema ao atualizar usuário",
  ])("does not block an issue or ordinary object request: %s", (text) => {
    expect(isOutroBlocked(siged, outro, text)).toBe(false);
  });

  it("only applies to the restricted category and Outro subcategory", () => {
    expect(isOutroBlocked({ code: "HARDWARE" }, outro, "criar acesso")).toBe(false);
    expect(isOutroBlocked(siged, { name: "Acesso" }, "criar acesso")).toBe(false);
  });
});
