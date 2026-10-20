import { describe, expect, it } from "vitest";
import { FILE_FIELD_EXTS } from "../../../../backend/src/utils/sectorFileTypes.js";
import { validateRequestForm } from "../../../../backend/src/utils/sectorForm.js";
import { FIELD_TYPES, FILE_FIELDS, fileAccept, fileAccepted, isFileField, previewErrors } from "./formUtils";

describe("campos de anexo", () => {
  it("as extensões da tela são as mesmas do servidor", () => {
    for (const type of Object.keys(FILE_FIELD_EXTS)) {
      expect([...FILE_FIELDS[type].exts].sort(), type).toEqual([...FILE_FIELD_EXTS[type]].sort());
    }
    expect(Object.keys(FILE_FIELDS).sort()).toEqual(Object.keys(FILE_FIELD_EXTS).sort());
  });

  it("os três tipos aparecem no construtor", () => {
    const keys = FIELD_TYPES.map((t) => t.key);
    expect(keys).toEqual(expect.arrayContaining(["images", "documents", "files"]));
  });

  it("reconhece só os tipos de anexo", () => {
    expect(isFileField({ type: "images" })).toBe(true);
    expect(isFileField({ type: "files" })).toBe(true);
    expect(isFileField({ type: "text" })).toBe(false);
    expect(isFileField({ type: "constructor" })).toBe(false);
    expect(isFileField(null)).toBe(false);
  });

  it("aceita pelo nome do arquivo, sem diferenciar maiúsculas", () => {
    expect(fileAccepted("images", "FOTO.JPG")).toBe(true);
    expect(fileAccepted("images", "contrato.pdf")).toBe(false);
    expect(fileAccepted("images", "logo.svg")).toBe(false);
    expect(fileAccepted("documents", "planilha.xlsx")).toBe(true);
    expect(fileAccepted("documents", "slides.pptx")).toBe(true);
    expect(fileAccepted("documents", "foto.png")).toBe(false);
    expect(fileAccepted("files", "arte.psd")).toBe(true);
    expect(fileAccepted("files", "virus.exe")).toBe(false);
    expect(fileAccepted("files", "pdf")).toBe(false);
  });

  it("monta o accept do seletor de arquivos", () => {
    expect(fileAccept("images")).toBe(".jpg,.jpeg,.png,.gif,.webp");
  });
});

describe("pré-visualização: mesma validação do servidor", () => {
  const today = "2026-10-20";
  const fields = [
    { key: "nome", label: "Nome", type: "text", required: true },
    { key: "qtd", label: "Quantidade", type: "number", required: true, min: 1, max: 50 },
    { key: "prazo", label: "Prazo", type: "date", required: true, semantic: "deliveryDate" },
    { key: "evento", label: "Data do evento", type: "date", semantic: "eventDate" },
    { key: "aceite", label: "Li as regras", type: "checkbox", required: true },
    { key: "cores", label: "Cores", type: "multiselect", required: true, options: ["Azul", "Verde"] },
    { key: "fotos", label: "Fotos", type: "images", required: true, maxFiles: 2 },
  ];
  const cases = [
    [{}, {}],
    [{ nome: "  ", qtd: "0", prazo: "2026-10-19", aceite: false, cores: [] }, { fotos: 3 }],
    [{ nome: "Ana", qtd: "51", prazo: "2026-13-40", aceite: true, cores: ["Azul"] }, { fotos: 1 }],
    [{ nome: "Ana", qtd: "10", prazo: "2026-10-25", aceite: true, cores: ["Azul"] }, { fotos: 2 }],
    [{ nome: "x".repeat(200), qtd: "2.5", prazo: "2026-10-20", aceite: "true", cores: ["Verde"] }, { fotos: 1 }],
  ];
  for (const [i, [answers, counts]] of cases.entries()) {
    it(`caso ${i + 1}: os mesmos campos com erro`, () => {
      const server = Object.keys(validateRequestForm(fields, answers, counts, today).errors).sort();
      expect(Object.keys(previewErrors(fields, answers, counts, today)).sort()).toEqual(server);
    });
  }
  it("prazo depois do evento é recusado, como na abertura real", () => {
    const answers = { nome: "Ana", qtd: "10", prazo: "2026-11-10", evento: "2026-11-01", aceite: true, cores: ["Azul"] };
    expect(previewErrors(fields, answers, { fotos: 1 }, today)).toEqual({ prazo: "Deve ser até data do evento" });
  });
});
