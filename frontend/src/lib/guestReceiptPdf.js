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
  doc.text("Documento de Retirada de Equipamento", W / 2, 20, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const dateStr = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  doc.text(`OS ${os.osNumber} · Manaus, ${dateStr}.`, W / 2, 27, { align: "center" });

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

  let y = doc.lastAutoTable.finalY + 8;

  const ticket = os.tickets?.[0];
  if (ticket) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Histórico — chamado ${ticket.ticketNumber}`, M, y);
    y += 3;

    const historyRows = (relatedOrders || []).map((ro) => [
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

  if (y + 72 > H - M) { doc.addPage(); y = M; }

  const colW = (W - M * 2 - 6) / 2;
  function block(x, yStart, title, name, sub) {
    doc.setDrawColor(180);
    doc.rect(x, yStart, colW, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(title, x + 3, yStart + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`Nome: ${name || "_______________________________"}`, x + 3, yStart + 13);
    if (sub) doc.text(sub, x + 3, yStart + 19);
    doc.text("Assinatura: ___________________________", x + 3, yStart + 27);
    doc.text("Data: ____/____/______     Hora: ____:____", x + 3, yStart + 34);
    doc.text("CPF: _______________________", x + 3, yStart + 40);
  }

  block(M,            y, "Quem entrega (GTI):", technicianName, null);
  const guestSub = [guest.setor, guest.contact].filter(Boolean).join(" · ") || null;
  block(M + colW + 6, y, "Quem recebe:", guest.name, guestSub);

  doc.save(`Retirada_${os.osNumber}.pdf`);
}
