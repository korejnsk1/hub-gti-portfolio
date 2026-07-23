function fmtFieldValue(field, val) {
  if (val === undefined || val === null || val === "") return null;
  if (field.type === "checkbox") return val ? "Sim" : "Não";
  if (field.type === "multiselect") return Array.isArray(val) ? val.join(", ") : val;
  if (field.type === "image") return null; // não faz sentido num PDF de texto
  return String(val);
}

// Documento de retirada de equipamento por alguém sem cadastro no sistema (motorista,
// terceiro) — gerado pra imprimir e assinar na hora, já que não existe conta pra aceitar o
// termo digitalmente. Mesmo padrão jsPDF/autoTable já usado em AnalyticsPage.jsx.
export async function generateGuestReceiptPdf(os, guest, relatedOrders, technicianName) {
  const { jsPDF }     = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 15;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Termo de Entrega", W / 2, 20, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const dateStr = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  doc.text(`${os.osNumber} · Manaus, ${dateStr}.`, W / 2, 27, { align: "center" });

  const assetRows = (os.assets || []).map((a, i) => [
    String(i + 1),
    a.tombo || "-",
    a.hostname || "-",
    [a.subcategory?.category?.name, a.subcategory?.name].filter(Boolean).join(" / ") || "-",
  ]);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Equipamento(s)", M, 37);

  autoTable(doc, {
    startY: 40,
    margin: { left: M, right: M },
    head: [["Item", "Tombo", "Hostname", "Subcategoria"]],
    body: assetRows,
    theme: "grid",
    headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: "bold", halign: "center" },
    styles: { fontSize: 8, cellPadding: 2 },
  });

  let y = doc.lastAutoTable.finalY + 6;

  // Especificações cadastradas de cada equipamento (campos da subcategoria + valores do item)
  for (const a of (os.assets || [])) {
    const fields = a.subcategory?.fields || [];
    const specRows = fields
      .map((f) => [f.label, fmtFieldValue(f, a.attributes?.[f.key])])
      .filter(([, val]) => val !== null);
    if (specRows.length === 0) continue;

    if (y + 12 > H - M) { doc.addPage(); y = M; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`Especificações — ${a.tombo || a.hostname || `item ${a.id}`}`, M, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: M, right: M },
      body: specRows,
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2 },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 45 } },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  const ticket = os.tickets?.[0];
  if (ticket) {
    if (y + 12 > H - M) { doc.addPage(); y = M; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Histórico — chamado ${ticket.ticketNumber}`, M, y);
    y += 3;

    // Mais antiga primeiro (relatedOrders vem do backend ordenado do mais recente pro mais antigo)
    const orderedHistory = [...(relatedOrders || [])].reverse();
    const historyRows = orderedHistory.map((ro) => [
      ro.osNumber,
      ro.tipo?.name || "-",
      ro.status,
      ro.startedAt ? new Date(ro.startedAt).toLocaleString("pt-BR") : "-",
      ro.concludedAt ? new Date(ro.concludedAt).toLocaleString("pt-BR") : "-",
    ]);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: M, right: M },
      head: [["OS", "Tipo", "Status", "Início", "Conclusão"]],
      body: historyRows.length ? historyRows : [["-", "-", "-", "-", "-"]],
      theme: "grid",
      headStyles: { fillColor: [99, 102, 241], textColor: 255, fontStyle: "bold", halign: "center" },
      styles: { fontSize: 8, cellPadding: 2 },
    });
    y = doc.lastAutoTable.finalY + 10;
  } else {
    y += 6;
  }

  const blockH = 66;
  if (y + blockH > H - M) { doc.addPage(); y = M; }

  const colW = (W - M * 2 - 6) / 2;
  function block(x, yStart, title, name, sub) {
    doc.setDrawColor(180);
    doc.rect(x, yStart, colW, blockH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(title, x + 4, yStart + 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Nome: ${name || "_______________________________"}`, x + 4, yStart + 16);
    if (sub) doc.text(sub, x + 4, yStart + 23);

    // Área em branco reservada pra assinatura física, com a linha logo abaixo
    const sigLineY = yStart + 44;
    doc.setDrawColor(210);
    doc.line(x + 4, sigLineY, x + colW - 4, sigLineY);
    doc.setFontSize(8);
    doc.text("Assinatura", x + 4, sigLineY + 5);

    doc.text("Data: ____/____/______     Hora: ____:____", x + 4, yStart + 55);
    doc.text("CPF: _______________________", x + 4, yStart + 61);
  }

  block(M,            y, "Quem entrega (GTI):", technicianName, null);
  const guestSub = [guest.setor, guest.contact].filter(Boolean).join(" · ") || null;
  block(M + colW + 6, y, "Quem recebe:", guest.name, guestSub);

  doc.save(`Termo_Entrega_${os.osNumber}.pdf`);
}
