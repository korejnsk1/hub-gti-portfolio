import { describe, expect, it } from "vitest";
import { FILE_FIELD_EXTS } from "../../../../backend/src/utils/sectorFileTypes.js";
import { FIELD_TYPES, FILE_FIELDS, fileAccept, fileAccepted, isFileField } from "./formUtils";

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
