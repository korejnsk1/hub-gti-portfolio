import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration, formatFinishedAt, relativeTime, sizeChange } from "./backupView";

describe("formatBytes", () => {
  it("exibe tamanhos em unidades binárias com vírgula decimal", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBytes(12897485)).toBe("12,3 MB");
    expect(formatBytes(2 ** 30)).toBe("1 GB");
  });

  it("distingue tamanho desconhecido de arquivo vazio", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(-1)).toBe("—");
  });
});

describe("formatDuration", () => {
  it("mostra segundos e completa com zero depois do primeiro minuto", () => {
    expect(formatDuration(0)).toBe("0 s");
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(60)).toBe("1 min 00 s");
    expect(formatDuration(185)).toBe("3 min 05 s");
  });

  it("omite durações ausentes ou inválidas", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(NaN)).toBe("—");
  });
});

describe("sizeChange", () => {
  const success = (sizeBytes) => ({ status: "SUCCESS", sizeBytes });

  it("compara só os dois últimos sucessos, mesmo com falhas e dias vazios", () => {
    const days = [success(90), success(100), { status: null }, success(55), { status: "FAILED", sizeBytes: 1 }];
    expect(sizeChange(days)).toEqual({ pct: -45, alarming: true });
  });

  it("alerta apenas em quedas maiores que 30%, antes de arredondar", () => {
    expect(sizeChange([success(100), success(70)])).toEqual({ pct: -30, alarming: false });
    expect(sizeChange([success(1000), success(699)]).alarming).toBe(true);
    expect(sizeChange([success(100), success(0)])).toEqual({ pct: -100, alarming: true });
    expect(sizeChange([success(100), success(150)])).toEqual({ pct: 50, alarming: false });
  });

  it("não calcula variação sem dois tamanhos conhecidos ou com base zero", () => {
    expect(sizeChange([])).toBeNull();
    expect(sizeChange([success(1)])).toBeNull();
    expect(sizeChange([success(0), success(1)])).toBeNull();
    expect(sizeChange([success(5), success(null), success(1)])).toBeNull();
    expect(sizeChange([success(5), success(null)])).toBeNull();
  });
});

describe("horário do último backup bom", () => {
  const finishedAt = "2026-12-14T01:05:00Z";

  it("usa o dia e a hora do fuso do agendamento", () => {
    expect(formatFinishedAt(finishedAt, "America/Manaus")).toBe("13/12 21:05");
  });

  it("mostra o tempo decorrido até a geração do relatório", () => {
    expect(relativeTime(finishedAt, finishedAt)).toBe("agora");
    expect(relativeTime(finishedAt, "2026-12-14T01:47:00Z")).toBe("há 42 min");
    expect(relativeTime(finishedAt, "2026-12-14T04:05:00Z")).toBe("há 3 h");
    expect(relativeTime(finishedAt, "2026-12-15T01:05:00Z")).toBe("há 1 dia");
    expect(relativeTime(finishedAt, "2026-12-16T01:05:00Z")).toBe("há 2 dias");
  });

  it("não mostra tempo decorrido para datas ausentes ou inválidas", () => {
    expect(relativeTime(null, finishedAt)).toBe("—");
    expect(relativeTime("inválida", finishedAt)).toBe("—");
  });
});
