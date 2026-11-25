import { api } from "../../lib/api";
import { STATUS_LABEL } from "../../lib/statuses";
import { SLA_REASONS, fmtBusinessMin } from "../sla/slaCore";
import { fmtMonthLong, ascii, fmtDateTime, prevPeriod, pctDelta } from "./dates";

// ── PDF shared helpers ────────────────────────────────────────────────────────
const PDF_COLORS = [
  [37,99,235],[124,58,237],[5,150,105],[217,119,6],
  [220,38,38],[8,145,178],[147,51,234],[22,163,74],
];
const BLUE  = [37, 99, 235];
const SLATE = [71, 85, 105];
const DARK  = [15, 23, 42];
const LIGHT = [241, 245, 249];

function buildPdfHelpers(doc, autoTable) {
  const W  = doc.internal.pageSize.getWidth();
  const H  = doc.internal.pageSize.getHeight();
  const M  = 12;
  const GAP  = 5;
  const CW   = W - M * 2;
  const COL2 = (CW - GAP) / 2;
  const COL3 = (CW - GAP * 2) / 3;
  const RX2  = M + COL2 + GAP;
  const RX3  = [M, M + COL3 + GAP, M + (COL3 + GAP) * 2];

  let curY = 0;

  function needPage(h) {
    if (curY + h > H - 12) { doc.addPage(); curY = 12; }
  }

  // Tabela em largura cheia — usada para listas potencialmente longas (não trunca:
  // o autoTable pagina automaticamente conforme o corpo cresce)
  function fullTable(title, head, body, columnStyles, showFooter = true, footerCol = null) {
    needPage(20);
    let footRow = null;
    if (showFooter) {
      const idx = footerCol ?? (head.length - 1);
      const colTotal = body.reduce((s, row) => s + (Number(row[idx]) || 0), 0);
      footRow = head.map((_, i) => i === 0 ? ascii("Total") : (i === idx ? colTotal : ""));
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...BLUE);
    doc.text(ascii(title), M, curY);
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.25);
    doc.line(M, curY + 1.2, M + CW, curY + 1.2);
    curY += 4;
    autoTable(doc, {
      startY: curY,
      head: [head], body, ...(footRow ? { foot: [footRow] } : {}),
      margin: { left: M, right: M, top: 12, bottom: 12 },
      tableWidth: CW,
      headStyles:          { fillColor: BLUE, textColor: 255, fontSize: 7.5, fontStyle: "bold" },
      bodyStyles:          { textColor: DARK, fontSize: 7.5 },
      alternateRowStyles:  { fillColor: LIGHT },
      footStyles:          { fillColor: [226, 232, 240], textColor: DARK, fontSize: 7.5, fontStyle: "bold" },
      styles:              { cellPadding: 1.5, font: "helvetica" },
      columnStyles:        columnStyles || {},
      didParseCell: (data) => { if (data.column.index > 0) data.cell.styles.halign = "right"; },
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  function halfTable(startY, x, w, title, head, body, maxRows = 500, showFooter = true) {
    const rows = body.slice(0, maxRows);
    let footRow = null;
    if (showFooter) {
      const colTotal = rows.reduce((s, row) => s + (Number(row[row.length - 1]) || 0), 0);
      footRow = head[0].map((_, i) => i === 0 ? ascii("Total") : (i === head[0].length - 1 ? colTotal : ""));
    }

    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...BLUE);
    doc.text(ascii(title), x, startY);
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.2);
    doc.line(x, startY + 1.2, x + w, startY + 1.2);

    autoTable(doc, {
      startY: startY + 4,
      head, body: rows, ...(footRow ? { foot: [footRow] } : {}),
      margin: { left: x, right: W - x - w },
      tableWidth: w,
      headStyles:          { fillColor: BLUE, textColor: 255, fontSize: 7.5, fontStyle: "bold" },
      bodyStyles:          { textColor: DARK, fontSize: 7.5 },
      alternateRowStyles:  { fillColor: LIGHT },
      footStyles:          { fillColor: [226, 232, 240], textColor: DARK, fontSize: 7.5, fontStyle: "bold" },
      styles:              { cellPadding: 1.5, font: "helvetica" },
      columnStyles:        { [head[0].length - 1]: { cellWidth: 18 } },
      didParseCell: (data) => { if (data.column.index > 0) data.cell.styles.halign = "right"; },
    });
    return doc.lastAutoTable.finalY;
  }

  function tableRow(lTitle, lHead, lBody, rTitle, rHead, rBody, lFooter = true, rFooter = true) {
    const needed = Math.max(lBody.length, rBody?.length ?? 0, 1) * 6 + 22;
    needPage(needed);
    const sy   = curY;
    const lEnd = halfTable(sy, M,   COL2, lTitle, lHead, lBody, lBody.length, lFooter);
    const rEnd = rBody?.length > 0 ? halfTable(sy, RX2, COL2, rTitle, rHead, rBody, rBody.length, rFooter) : sy;
    curY = Math.max(lEnd, rEnd) + 5;
  }

  // maxRows aqui é só um limite visual do gráfico (uma pizza com dezenas de fatias
  // fica ilegível) — o excedente vira uma fatia "Outros" para o total continuar
  // batendo com os 100% reais; os dados completos aparecem sempre na tabela ao lado.
  function pieChart(startY, colIdx, title, rows, labelKey, valueKey, maxRows = 6) {
    const x     = RX3[colIdx];
    const w     = COL3;
    const sorted = [...rows]
      .filter((r) => (Number(r[valueKey]) || 0) > 0)
      .sort((a, b) => (Number(b[valueKey]) || 0) - (Number(a[valueKey]) || 0));
    const top  = sorted.slice(0, maxRows);
    const rest = sorted.slice(maxRows);
    const slice = rest.length > 0
      ? [...top, { [labelKey]: `Outros (${rest.length})`, [valueKey]: rest.reduce((s, r) => s + Number(r[valueKey] || 0), 0) }]
      : top;
    if (slice.length === 0) return startY + 52;
    const total = slice.reduce((s, r) => s + Number(r[valueKey] || 0), 0);

    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(...BLUE);
    doc.text(ascii(title), x + w / 2, startY, { align: "center" });
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.2);
    doc.line(x, startY + 1.2, x + w, startY + 1.2);

    const cx = x + w / 2;
    const pieR = Math.min(w / 2 - 4, 16);
    const cy   = startY + 6 + pieR;
    let angle  = -Math.PI / 2;

    slice.forEach((item, i) => {
      const sweep = (Number(item[valueKey]) / total) * 2 * Math.PI;
      const steps = Math.max(20, Math.ceil(Math.abs(sweep) * 20));
      const color = PDF_COLORS[i % PDF_COLORS.length];
      const pts   = [];
      for (let s = 0; s <= steps; s++) {
        const a = angle + (sweep * s) / steps;
        pts.push([cx + pieR * Math.cos(a), cy + pieR * Math.sin(a)]);
      }
      const segs = [[pts[0][0] - cx, pts[0][1] - cy]];
      for (let s = 1; s < pts.length; s++) segs.push([pts[s][0] - pts[s-1][0], pts[s][1] - pts[s-1][1]]);
      doc.setFillColor(...color);
      doc.lines(segs, cx, cy, [1, 1], "F", true);
      angle += sweep;
    });

    const legendY = cy + pieR + 5;
    slice.forEach((item, i) => {
      const col = i % 2; const row = Math.floor(i / 2);
      const lx = x + col * (w / 2); const ly = legendY + row * 5.5;
      doc.setFillColor(...PDF_COLORS[i % PDF_COLORS.length]);
      doc.rect(lx, ly - 2.5, 2.5, 2.5, "F");
      doc.setFont("helvetica", "normal"); doc.setFontSize(5.5); doc.setTextColor(...SLATE);
      doc.text(ascii(String(item[labelKey])).substring(0, 11), lx + 3.5, ly - 0.3);
    });

    return legendY + Math.ceil(slice.length / 2) * 5.5 + 2;
  }

  function chartRow(s0, s1, s2) {
    needPage(65);
    const sy   = curY;
    const ends = [s0, s1, s2].map((s, i) => s ? pieChart(sy, i, s.title, s.rows, s.lk, s.vk) : sy);
    curY = Math.max(...ends) + 4;
  }

  function sectionHeader(title) {
    needPage(16);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...BLUE);
    doc.setFillColor(...BLUE); doc.rect(M, curY, CW, 0.5, "F");
    curY += 4;
    doc.text(title, M, curY);
    curY += 6;
  }

  function addMonthlyTable(monthly, cols) {
    if (!monthly.length) return;
    needPage(monthly.length * 6 + 18);
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...BLUE);
    doc.text("Resumo Mensal", M, curY);
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.25);
    doc.line(M, curY + 1.2, M + CW, curY + 1.2);
    curY += 4;
    autoTable(doc, {
      startY: curY,
      head: [cols.head],
      body: cols.rows(monthly),
      foot: [cols.foot(monthly)],
      margin: { left: M, right: M }, tableWidth: CW,
      headStyles:         { fillColor: BLUE, textColor: 255, fontSize: 8, fontStyle: "bold" },
      bodyStyles:         { textColor: DARK, fontSize: 8 },
      alternateRowStyles: { fillColor: LIGHT },
      footStyles:         { fillColor: [226, 232, 240], textColor: DARK, fontSize: 8, fontStyle: "bold" },
      styles:             { cellPadding: 1.8, font: "helvetica" },
      columnStyles:       (() => {
        // Primeira coluna (mês) com largura fixa; as demais dividem o restante —
        // suporta qualquer número de colunas (chamados tem uma a mais que OS: Cancelados)
        const monthCol = 50;
        const rest = (CW - monthCol) / (cols.head.length - 1);
        const styles = { 0: { cellWidth: monthCol } };
        for (let i = 1; i < cols.head.length; i++) styles[i] = { cellWidth: rest };
        return styles;
      })(),
      didParseCell: (data) => { if (data.column.index > 0) data.cell.styles.halign = "right"; },
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  function footer() {
    const pages = doc.internal.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(148, 163, 184);
      doc.text(`Pagina ${p} de ${pages}  —  HUB GTI · ORGAO`, W / 2, H - 6, { align: "center" });
    }
  }

  return { needPage, halfTable, fullTable, tableRow, pieChart, chartRow, sectionHeader, addMonthlyTable, footer, get curY() { return curY; }, set curY(v) { curY = v; }, W, H, M, CW };
}

// Ordena por valor decrescente e adiciona coluna de porcentagem sobre o total do grupo
function pctRows(rows, labelFn, valueKey = "total") {
  const sorted = [...rows].sort((a, b) => (Number(b[valueKey]) || 0) - (Number(a[valueKey]) || 0));
  const total = sorted.reduce((s, r) => s + (Number(r[valueKey]) || 0), 0);
  return sorted.map((r) => {
    const v = Number(r[valueKey]) || 0;
    const pct = total ? Math.round((v / total) * 1000) / 10 : 0;
    return [ascii(labelFn(r)), v, `${pct}%`];
  });
}

function pdfHeader(doc, subtitle, range) {
  const W = doc.internal.pageSize.getWidth();
  const M = 12;
  doc.setFillColor(...BLUE);
  doc.rect(0, 0, W, 8, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...DARK);
  doc.text("HUB GTI · ORGAO", M, 19);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...SLATE);
  doc.text(subtitle, M, 26);
  doc.text(`Periodo: ${range.from} a ${range.to}   |   Gerado: ${new Date().toLocaleDateString("pt-BR")}`, M, 32);
  return 40;
}

// ── Ticket PDF section ────────────────────────────────────────────────────────
function renderTicketSection(h, data, monthly) {
  h.addMonthlyTable(monthly, {
    head: ["Mês", "Abertos", "Em Atend.", "Concluídos", "Cancelados", "Total"],
    rows: (m) => m.map((r) => [ascii(fmtMonthLong(r.month)), r.open, r.inProgress, r.completed, r.cancelled, r.total]),
    foot: (m) => [
      ascii("Total"),
      m.reduce((s, r) => s + (r.open       || 0), 0),
      m.reduce((s, r) => s + (r.inProgress || 0), 0),
      m.reduce((s, r) => s + (r.completed  || 0), 0),
      m.reduce((s, r) => s + (r.cancelled  || 0), 0),
      m.reduce((s, r) => s + (r.total      || 0), 0),
    ],
  });
  // Tabelas em largura cheia — mostram 100% dos grupos, ordenados do maior para o
  // menor, com percentual sobre o total do período (sem cortar nenhuma linha)
  h.fullTable("Chamados por Núcleo",    ["Núcleo",    "Total", "%"], pctRows(data.byUnit         || [], (r) => r.unit),        null, true, 1);
  h.fullTable("Chamados por Técnico",   ["Técnico",   "Total", "%"], pctRows(data.byTech         || [], (r) => r.technician),  null, true, 1);
  h.fullTable("Chamados por Categoria", ["Categoria", "Total", "%"], pctRows(data.byCat          || [], (r) => r.category),    null, true, 1);
  h.fullTable(
    "Subcategorias mais utilizadas", ["Categoria", "Subcategoria", "Total", "%"],
    (() => {
      const sorted = [...(data.bySubcat || [])].sort((a, b) => (b.total || 0) - (a.total || 0));
      const total = sorted.reduce((s, r) => s + (Number(r.total) || 0), 0);
      return sorted.map((r) => {
        const pct = total ? Math.round((r.total / total) * 1000) / 10 : 0;
        return [ascii(r.category), ascii(r.subcategory), r.total, `${pct}%`];
      });
    })(),
    null, true, 2,
  );
  // Setor e Usuário mais solicitantes: só os 10 maiores (a % continua sobre o total geral)
  h.fullTable("Chamados por Setor (Top 10)",   ["Setor", "Total", "%"], pctRows(data.byDept        || [], (r) => r.department).slice(0, 10), null, true, 1);
  h.fullTable("Mais Solicitantes (Top 10)",    ["Nome",  "Total", "%"], pctRows(data.topRequesters || [], (r) => r.name).slice(0, 10),       null, true, 1);
  h.fullTable(
    "Tempo Médio de Resolução por Núcleo (min)", ["Núcleo", "Média (min)"],
    [...(data.avgByUnit || [])].sort((a, b) => b.avgMinutes - a.avgMinutes).map((r) => [ascii(r.unit), r.avgMinutes]),
    null, false,
  );

  h.sectionHeader("Gráficos — Chamados");
  h.chartRow(
    { title: "Por Núcleo",    rows: data.byUnit  || [], lk: "unit",       vk: "total" },
    { title: "Por Técnico",   rows: data.byTech  || [], lk: "technician", vk: "total" },
    { title: "Por Categoria", rows: data.byCat   || [], lk: "category",   vk: "total" },
  );
  h.chartRow(
    { title: "Por Setor (Top 10)",         rows: (data.byDept        || []).slice(0, 10), lk: "department", vk: "total"      },
    { title: "Mais Solicitantes (Top 10)", rows: (data.topRequesters || []).slice(0, 10), lk: "name",       vk: "total"      },
    { title: "Tempo Médio (min)",          rows: data.avgByUnit      || [],               lk: "unit",       vk: "avgMinutes" },
  );
  h.chartRow(
    { title: "Subcategorias", rows: data.bySubcat || [], lk: "subcategory", vk: "total" },
    null, null,
  );
}

// ── OS PDF section ────────────────────────────────────────────────────────────
function renderOsSection(h, osData, osMonthly) {
  h.addMonthlyTable(osMonthly, {
    head: ["Mês", "Abertas", "Em Andamento", "Concluídas", "Total"],
    rows: (m) => m.map((r) => [ascii(fmtMonthLong(r.month)), r.aberta, r.emAndamento, r.concluida, r.total]),
    foot: (m) => [
      ascii("Total"),
      m.reduce((s, r) => s + (r.aberta      || 0), 0),
      m.reduce((s, r) => s + (r.emAndamento || 0), 0),
      m.reduce((s, r) => s + (r.concluida   || 0), 0),
      m.reduce((s, r) => s + (r.total       || 0), 0),
    ],
  });
  h.fullTable("OS por Status",  ["Status",  "Total", "%"], pctRows(osData.byStatus  || [], (r) => r.label),   null, true, 1);
  h.fullTable("OS por Tipo",    ["Tipo",    "Total", "%"], pctRows(osData.byTipo    || [], (r) => r.label),   null, true, 1);
  h.fullTable("OS por Núcleo",  ["Núcleo",  "Total", "%"], pctRows(osData.byUnit    || [], (r) => r.unit),    null, true, 1);
  h.fullTable("OS por Técnico", ["Técnico", "Total", "%"], pctRows(osData.byTecnico || [], (r) => r.tecnico), null, true, 1);

  h.sectionHeader("Gráficos — Ordens de Serviço");
  h.chartRow(
    { title: "Por Status",  rows: osData.byStatus  || [], lk: "label",   vk: "total" },
    { title: "Por Tipo",    rows: osData.byTipo    || [], lk: "label",   vk: "total" },
    { title: "Por Núcleo",  rows: osData.byUnit    || [], lk: "unit",    vk: "total" },
  );
  h.chartRow(
    { title: "Por Técnico", rows: osData.byTecnico || [], lk: "tecnico", vk: "total" },
    null, null,
  );
}

// ── Comparação com período anterior ──────────────────────────────────────────
function renderComparisonSection(h, totals, prevTotals, prevRange, scope = "all") {
  if (!totals || !prevTotals) return;
  h.sectionHeader(`Comparação com o período anterior (${prevRange.from} a ${prevRange.to})`);
  const fmtDelta = (d) => d === null ? "—" : `${d > 0 ? "+" : ""}${d}%`;
  const ticketRows = [
    ["Chamados abertos",        totals.ticketsTotal,     prevTotals.ticketsTotal,     fmtDelta(pctDelta(totals.ticketsTotal,     prevTotals.ticketsTotal))],
    ["Chamados concluídos",     totals.ticketsCompleted, prevTotals.ticketsCompleted, fmtDelta(pctDelta(totals.ticketsCompleted, prevTotals.ticketsCompleted))],
    ["Tempo médio de resolução (min)", totals.avgResolutionMinutes, prevTotals.avgResolutionMinutes, fmtDelta(pctDelta(totals.avgResolutionMinutes, prevTotals.avgResolutionMinutes))],
  ];
  const osRows = [
    ["OS abertas",              totals.osTotal,          prevTotals.osTotal,          fmtDelta(pctDelta(totals.osTotal,          prevTotals.osTotal))],
    ["OS concluídas",           totals.osConcluida,      prevTotals.osConcluida,      fmtDelta(pctDelta(totals.osConcluida,      prevTotals.osConcluida))],
  ];
  const rows = scope === "chamados" ? ticketRows : scope === "os" ? osRows : [...ticketRows, ...osRows];
  const endY = h.halfTable(h.curY, h.M, h.CW, "Métricas — atual vs. anterior", [["Métrica", "Atual", "Anterior", "Variação"]], rows.map((r) => [ascii(r[0]), r[1], r[2], r[3]]), 10, false);
  h.curY = endY + 6;
}

// ── SLA — cumprimento de prazo ────────────────────────────────────────────────
function renderSlaSection(h, sla) {
  if (!sla) return;
  h.sectionHeader("SLA — Cumprimento de Prazo (Chamados)");
  const rows = [
    ["Chamados com SLA",                 sla.withSla],
    ["Concluídos dentro do prazo",       sla.completedOnTime],
    ["Concluídos fora do prazo",         sla.completedLate],
    ["Em aberto e já vencidos",          sla.openBreached],
    ["Em aberto dentro do prazo",        sla.openWithinDeadline],
    ["Cancelados",                       sla.cancelled ?? 0],
    ["Pausados",                         sla.paused ?? 0],
    ["% de cumprimento da solução (abertos vencidos contam)", sla.onTimePct != null ? `${sla.onTimePct}%` : "—"],
    ["% de cumprimento do 1º atendimento", sla.responsePct != null ? `${sla.responsePct}%` : "—"],
    ["Meta de cumprimento",              sla.goalPct != null ? `${sla.goalPct}%` : "—"],
    ["Atraso médio quando estourado (tempo útil)", fmtBusinessMin(sla.avgOverrunMinutes)],
  ];
  const endY = h.halfTable(h.curY, h.M, h.CW, "Resumo de SLA", [["Métrica", "Valor"]], rows.map((r) => [ascii(r[0]), r[1]]), 20, false);
  h.curY = endY + 6;
}

// ── Avaliações (CSAT) ─────────────────────────────────────────────────────────
function renderFeedbackSection(h, fbData, monthLabel) {
  h.sectionHeader(`Avaliações dos Solicitantes — ${monthLabel}`);
  const summary = fbData?.summary;
  if (!summary || summary.total === 0) {
    const endY = h.halfTable(h.curY, h.M, h.CW, "Resumo", [["Situação", ""]], [["Nenhuma avaliação registrada neste mês", ""]], 10, false);
    h.curY = endY + 6;
    return;
  }
  const distRows = (summary.dist || []).map((d) => [`${d.star} estrela${d.star > 1 ? "s" : ""}`, d.count]);
  h.tableRow(
    "Resumo Geral", [["Métrica", "Valor"]], [
      ["Total de avaliações", summary.total],
      ["Nota média",          summary.avgRating],
    ],
    "Distribuição de Notas", [["Nota", "Qtd."]], distRows,
    false, true,
  );
  h.tableRow(
    "Média por Técnico",  [["Técnico", "Média"]], (fbData.byTech || []).map((r) => [ascii(r.technician), r.avgRating]),
    "Média por Categoria", [["Categoria", "Média"]], (fbData.byCat  || []).map((r) => [ascii(r.category),   r.avgRating]),
    false, false,
  );
  h.tableRow(
    "Média por Núcleo", [["Núcleo", "Média", "Qtd."]], (fbData.byNucleo || []).map((r) => [ascii(r.nucleo), r.avgRating, r.total]),
    "Média por Setor",  [["Setor", "Média"]], (fbData.byDept || []).map((r) => [ascii(r.department), r.avgRating]),
    false, false,
  );
}

// ── SLA segmentado por núcleo ─────────────────────────────────────────────────
function renderSlaByUnitSection(h, slaByUnit) {
  if (!slaByUnit || slaByUnit.length === 0) return;
  h.fullTable(
    "SLA por Núcleo",
    ["Núcleo", "No prazo", "Fora do prazo", "Vencidos (em aberto)", "% 1º atend.", "% cumprimento"],
    [...slaByUnit].sort((a, b) => b.withSla - a.withSla).map((r) => [
      ascii(r.unit), r.completedOnTime, r.completedLate, r.openBreached, r.responsePct != null ? `${r.responsePct}%` : "—",
      r.onTimePct != null ? `${r.onTimePct}%` : "—",
    ]),
    null, false,
  );
}

// ── Dados Analíticos — listagem detalhada ────────────────────────────────────
function renderDetailTable(doc, autoTable, h, title, head, body, columnStyles) {
  if (!body || body.length === 0) return;
  h.needPage(18);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...BLUE);
  doc.text(title, h.M, h.curY);
  doc.setDrawColor(...BLUE); doc.setLineWidth(0.25);
  doc.line(h.M, h.curY + 1.2, h.M + h.CW, h.curY + 1.2);
  h.curY += 4;
  autoTable(doc, {
    startY: h.curY,
    head: [head],
    body,
    margin: { left: h.M, right: h.M, top: 12, bottom: 14 },
    headStyles:         { fillColor: BLUE, textColor: 255, fontSize: 6.5, fontStyle: "bold" },
    bodyStyles:         { textColor: DARK, fontSize: 6 },
    alternateRowStyles: { fillColor: LIGHT },
    styles:             { cellPadding: 1, font: "helvetica", overflow: "ellipsize" },
    columnStyles:       columnStyles || {},
  });
  h.curY = doc.lastAutoTable.finalY + 6;
}

function ticketDetailRows(rows) {
  return (rows || []).map((t) => [
    ascii(t.ticketNumber), ascii(t.unit), ascii(t.category), ascii(t.subcategory), ascii(t.technician),
    ascii(t.status), fmtDateTime(t.openedAt), fmtDateTime(t.completedAt),
    t.slaBreached === null ? "—" : t.slaBreached ? "Sim" : "Não",
  ]);
}

function osDetailRows(rows) {
  return (rows || []).map((o) => [
    ascii(o.osNumber), ascii(o.tipo), ascii(o.unit), ascii(o.label), fmtDateTime(o.createdAt), fmtDateTime(o.concludedAt),
  ]);
}

// Busca dados extras (SLA, comparação, dados analíticos) para um período
async function fetchExtras(range, { tickets = true, os = true } = {}) {
  const q = `?from=${range.from}&to=${range.to}T23:59:59`;
  const prevRange = prevPeriod(range);
  const prevQ = `?from=${prevRange.from}&to=${prevRange.to}T23:59:59`;

  const [totalsRes, prevTotalsRes, slaRes, slaByUnitRes, ticketDetailRes, osDetailRes] = await Promise.all([
    api.get(`/analytics/totals${q}`),
    api.get(`/analytics/totals${prevQ}`),
    tickets ? api.get(`/analytics/sla${q}`) : Promise.resolve({ data: null }),
    tickets ? api.get(`/analytics/sla-by-unit${q}`) : Promise.resolve({ data: [] }),
    tickets ? api.get(`/analytics/tickets-detail${q}`) : Promise.resolve({ data: [] }),
    os      ? api.get(`/analytics/os/detail${q}`)      : Promise.resolve({ data: [] }),
  ]);

  return {
    totals: totalsRes.data,
    prevTotals: prevTotalsRes.data,
    prevRange,
    sla: slaRes.data,
    slaByUnit: slaByUnitRes.data,
    ticketDetail: ticketDetailRes.data,
    osDetail: osDetailRes.data,
  };
}

const TICKET_DETAIL_HEAD = ["Número", "Núcleo", "Categoria", "Subcategoria", "Técnico", "Status", "Aberto em", "Concluído em", "SLA estourado"];
const TICKET_DETAIL_COLS = { 0: { cellWidth: 20 }, 1: { cellWidth: 18 }, 5: { cellWidth: 18 }, 6: { cellWidth: 20 }, 7: { cellWidth: 20 }, 8: { cellWidth: 16 } };
const OS_DETAIL_HEAD = ["Número", "Tipo", "Núcleo", "Status", "Aberta em", "Concluída em"];
const OS_DETAIL_COLS = { 0: { cellWidth: 26 } };

// ── PDF exports ───────────────────────────────────────────────────────────────
export async function exportTicketsPdf(data, monthly, range) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const h   = buildPdfHelpers(doc, autoTable);
  const extras = await fetchExtras(range, { os: false });

  h.curY = pdfHeader(doc, "Relatório de Chamados", range);
  renderTicketSection(h, data, monthly);
  renderComparisonSection(h, extras.totals, extras.prevTotals, extras.prevRange, "chamados");
  renderSlaSection(h, extras.sla);
  renderSlaByUnitSection(h, extras.slaByUnit);

  doc.addPage();
  h.curY = pdfHeader(doc, "Dados Analíticos — Chamados", range);
  renderDetailTable(doc, autoTable, h, `Chamados no período (${extras.ticketDetail.length})`, TICKET_DETAIL_HEAD, ticketDetailRows(extras.ticketDetail), TICKET_DETAIL_COLS);

  h.footer();
  doc.save(`relatorio-chamados-${range.from}-${range.to}.pdf`);
}

// Relatório de SLA: resumo com o período anterior, cumprimento por recorte, motivos e a lista de atrasos
export async function exportSlaPdf(range) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const h   = buildPdfHelpers(doc, autoTable);
  const prevRange = prevPeriod(range);
  const q = (r) => `/analytics/sla/report?from=${r.from}&to=${r.to}T23:59:59`;
  const [{ data: r }, { data: prev }] = await Promise.all([api.get(q(range)), api.get(q(prevRange))]);
  const pct = (v) => (v == null ? "—" : `${v}%`);
  const t = r.totals, p = prev.totals;

  h.curY = pdfHeader(doc, "Relatório de SLA — Chamados", range);
  const summary = [
    ["Chamados com SLA", t.tracked, p.tracked],
    ["Cumprimento da solução", pct(t.pct), pct(p.pct)],
    ["Meta de cumprimento", pct(r.policy.goalPct), ""],
    ["Cumprimento do 1º atendimento", pct(t.responsePct), pct(p.responsePct)],
    ["Concluídos no prazo", t.met, p.met],
    ["Concluídos fora do prazo", t.missed, p.missed],
    ["Em aberto e já vencidos", t.openLate, p.openLate],
    ["Tempo médio para assumir (útil)", fmtBusinessMin(t.avgResponseMin), fmtBusinessMin(p.avgResponseMin)],
    ["Tempo médio para resolver (útil, sem pausas)", fmtBusinessMin(t.avgResolveMin), fmtBusinessMin(p.avgResolveMin)],
    ["Atraso médio de quem passou do prazo", fmtBusinessMin(t.avgOverrunMin), fmtBusinessMin(p.avgOverrunMin)],
    ["Sem SLA / cancelados (fora da conta)", `${t.untracked} / ${t.cancelled}`, `${p.untracked} / ${p.cancelled}`],
  ];
  h.curY = h.halfTable(h.curY, h.M, h.CW, `Resumo — atual e período anterior (${prevRange.from} a ${prevRange.to})`, [["Métrica", "Atual", "Anterior"]], summary.map((x) => [ascii(x[0]), x[1], x[2]]), 20, false) + 6;

  const head = (label) => [label, "Com SLA", "No prazo", "Fora", "Abertos venc.", "% cumpr.", "% 1º atend.", "Resolver", "Atraso"];
  const body = (rows) => rows.map((g) => [
    ascii(g.category ? `${g.category} > ${g.label}` : g.label), g.tracked, g.met, g.missed, g.openLate, pct(g.pct), pct(g.responsePct), fmtBusinessMin(g.avgResolveMin), fmtBusinessMin(g.avgOverrunMin),
  ]);
  for (const [key, label] of [["byNucleo", "Núcleo"], ["byPriority", "Prioridade"], ["byTechnician", "Técnico"], ["byCategory", "Categoria"], ["bySubcategory", "Subcategoria"], ["byDepartment", "Setor"]]) {
    if (r[key].length) h.fullTable(`SLA por ${label}`, head(label), body(r[key]), { 0: { cellWidth: 58 } }, false);
  }
  if (r.reasons.length) {
    h.fullTable("Motivos de atraso informados", ["Motivo", "Chamados"], [...r.reasons.map((x) => [ascii(x.label), x.total]), ["Sem justificativa", t.unjustified]], null, false);
  }

  if (r.violations.length) {
    const reason = Object.fromEntries(SLA_REASONS.map((x) => [x.key, x.label]));
    doc.addPage();
    h.curY = pdfHeader(doc, "SLA — Chamados fora do prazo", range);
    renderDetailTable(doc, autoTable, h, `Fora do prazo (${r.violations.length}${t.violations > r.violations.length ? ` de ${t.violations}` : ""})`,
      ["Número", "Núcleo", "Assunto", "Setor", "Técnico", "Status", "Prazo", "Atraso", "Motivo"],
      r.violations.map((v) => [
        ascii(v.ticketNumber), ascii(v.nucleo), ascii(v.subcategory ?? v.category), ascii(v.department), ascii(v.technician ?? "—"),
        ascii(STATUS_LABEL[v.status] ?? v.status), fmtDateTime(v.sla.deadline ?? v.sla.responseDeadline),
        v.overdueMin != null ? fmtBusinessMin(v.overdueMin) : `1º at. ${fmtBusinessMin(v.responseOverdueMin)}`, ascii(reason[v.sla.reason] ?? "—"),
      ]),
      { 0: { cellWidth: 20 }, 1: { cellWidth: 12 }, 5: { cellWidth: 18 }, 6: { cellWidth: 20 }, 7: { cellWidth: 16 } });
  }

  h.footer();
  doc.save(`relatorio-sla-${range.from}-${range.to}.pdf`);
}

export async function exportOsPdf(osData, osMonthly, range) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const h   = buildPdfHelpers(doc, autoTable);
  const extras = await fetchExtras(range, { tickets: false });

  h.curY = pdfHeader(doc, "Relatório de Ordens de Serviço", range);
  renderOsSection(h, osData, osMonthly);
  renderComparisonSection(h, extras.totals, extras.prevTotals, extras.prevRange, "os");

  doc.addPage();
  h.curY = pdfHeader(doc, "Dados Analíticos — Ordens de Serviço", range);
  renderDetailTable(doc, autoTable, h, `Ordens de Serviço no período (${extras.osDetail.length})`, OS_DETAIL_HEAD, osDetailRows(extras.osDetail), OS_DETAIL_COLS);

  h.footer();
  doc.save(`relatorio-os-${range.from}-${range.to}.pdf`);
}

export async function exportCombinedPdf(data, monthly, osData, osMonthly, range, fbData, fbMonthLabel) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const h   = buildPdfHelpers(doc, autoTable);
  const extras = await fetchExtras(range);

  h.curY = pdfHeader(doc, "Relatório Completo — Chamados & Ordens de Serviço", range);
  renderTicketSection(h, data, monthly);
  renderSlaSection(h, extras.sla);
  renderSlaByUnitSection(h, extras.slaByUnit);

  doc.addPage();
  h.curY = pdfHeader(doc, "Ordens de Serviço", range);
  renderOsSection(h, osData, osMonthly);

  doc.addPage();
  h.curY = pdfHeader(doc, "Comparação e Avaliações", range);
  renderComparisonSection(h, extras.totals, extras.prevTotals, extras.prevRange, "all");
  if (fbData) renderFeedbackSection(h, fbData, fbMonthLabel);

  doc.addPage();
  h.curY = pdfHeader(doc, "Dados Analíticos — Chamados", range);
  renderDetailTable(doc, autoTable, h, `Chamados no período (${extras.ticketDetail.length})`, TICKET_DETAIL_HEAD, ticketDetailRows(extras.ticketDetail), TICKET_DETAIL_COLS);

  doc.addPage();
  h.curY = pdfHeader(doc, "Dados Analíticos — Ordens de Serviço", range);
  renderDetailTable(doc, autoTable, h, `Ordens de Serviço no período (${extras.osDetail.length})`, OS_DETAIL_HEAD, osDetailRows(extras.osDetail), OS_DETAIL_COLS);

  h.footer();
  doc.save(`relatorio-completo-${range.from}-${range.to}.pdf`);
}

export async function exportFeedbackPdf(fbData, periodLabel, range) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const h   = buildPdfHelpers(doc, autoTable);

  h.curY = pdfHeader(doc, "Relatório de Avaliações", range);
  renderFeedbackSection(h, fbData, periodLabel);

  h.footer();
  doc.save(`relatorio-avaliacoes-${range.from}-${range.to}.pdf`);
}
