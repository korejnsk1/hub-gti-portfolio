function fmtFieldValue(field, val) {
  if (val === undefined || val === null || val === "") return null;
  if (field.type === "checkbox") return val ? "Sim" : "Não";
  if (field.type === "multiselect") return Array.isArray(val) ? val.join(", ") : val;
  if (field.type === "image") return null; // não faz sentido num PDF de texto
  return String(val);
}

function fmtDigitalStamp(dt) {
  return `em ${dt.toLocaleDateString("pt-BR")} às ${dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

// Mantém só os 3 primeiros dígitos visíveis, o resto anonimizado e agrupado no mesmo padrão
// visual do CPF (grupos de 3 separados por ponto, últimos 2 depois do traço — ex.: 482.***.***-**)
// — reaproveitado tanto pro CPF quanto pro telefone, exibidos no PDF que pode circular impresso.
function maskDigitsGrouped(value) {
  if (!value) return null;
  const digits = String(value).replace(/\D/g, "");
  if (digits.length <= 3) return digits;

  const visible   = digits.slice(0, 3);
  const maskedLen = digits.length - 3;
  const dashLen   = Math.min(2, maskedLen);
  const dotsLen   = maskedLen - dashLen;

  const dotGroups = [];
  for (let i = 0; i < dotsLen; i += 3) dotGroups.push("*".repeat(Math.min(3, dotsLen - i)));

  const dashGroup = "*".repeat(dashLen);
  return [visible, ...dotGroups].join(".") + (dashGroup ? `-${dashGroup}` : "");
}

// Formata telefone brasileiro no padrão (00) 99999-9999 (celular, 11 dígitos com DDD) ou
// (00) 9999-9999 (fixo, 10 dígitos); fora desses tamanhos, devolve só os dígitos como vieram.
function formatPhone(value) {
  if (!value) return null;
  const digits = String(value).replace(/\D/g, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return digits;
}

// Monta o "Termo de Entrega" comum aos dois fluxos de retirada. O quadro de quem entrega lista
// toda a equipe técnica atribuída à OS de entrega (os.tecnicos), na ordem em que aparecem na OS —
// e não apenas quem está logado no momento. Cada técnico sai com o próprio CPF anonimizado
// (só os 3 primeiros dígitos, já que o PDF pode circular impresso) — sem pedir assinatura física,
// já que a equipe está autenticada no sistema no momento da geração. O quadro de quem recebe só
// fica com linha de assinatura em branco no caso de terceiro sem cadastro (motorista); quando é
// um usuário cadastrado que já aceitou o termo pelo sistema, também sai como aceite digital.
async function buildDeliveryTermDoc(os, relatedOrders, technicians, recipient) {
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
  function block(x, yStart, title, names, sub, digital) {
    doc.setDrawColor(180);
    doc.rect(x, yStart, colW, blockH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(title, x + 4, yStart + 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);

    const nameList  = (Array.isArray(names) ? names : [names]).filter(Boolean);
    const nameText  = nameList.length > 0 ? nameList.join(", ") : "_______________________________";
    const nameLines = doc.splitTextToSize(`Nome: ${nameText}`, colW - 8);
    doc.text(nameLines, x + 4, yStart + 16);
    // Logo abaixo do nome, mesmo espaçamento e tamanho de fonte usados pro CPF no quadro de quem entrega.
    let cursorY = yStart + 16 + nameLines.length * 4;

    if (sub) {
      doc.setFontSize(8);
      doc.text(sub, x + 4, cursorY);
      doc.setFontSize(9);
      cursorY += 4;
    }
    cursorY += 3;

    if (digital) {
      // Consentimento/identidade já confirmados no sistema — não faz sentido pedir assinatura física
      if (digital.cpf) {
        doc.text(`CPF: ${digital.cpf}`, x + 4, cursorY);
        cursorY += 6;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(digital.label, x + 4, cursorY + 6);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(fmtDigitalStamp(new Date(digital.at)), x + 4, cursorY + 12);
    } else {
      // Área em branco reservada pra assinatura física, com a linha logo abaixo
      const sigLineY = yStart + 44;
      doc.setDrawColor(210);
      doc.line(x + 4, sigLineY, x + colW - 4, sigLineY);
      doc.setFontSize(8);
      doc.text("Assinatura", x + 4, sigLineY + 5);

      doc.text("Data: ____/____/______     Hora: ____:____", x + 4, yStart + 55);
      doc.text("CPF: _______________________", x + 4, yStart + 61);
    }
  }

  // Quadro de quem entrega: uma linha por técnico da equipe, cada um com o próprio CPF —
  // o CPF de quem apenas gerou o documento no sistema não tem relação com quem de fato
  // está entregando o equipamento.
  doc.setDrawColor(180);
  doc.rect(M, y, colW, blockH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Quem entrega (GTI):", M + 4, y + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  const teamList = technicians && technicians.length > 0 ? technicians : [{ name: null, cpf: null }];
  let teamCursorY = y + 16;
  for (const t of teamList) {
    const nameLines = doc.splitTextToSize(`Nome: ${t.name || "_______________________________"}`, colW - 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(nameLines, M + 4, teamCursorY);
    teamCursorY += nameLines.length * 4;

    const masked = maskDigitsGrouped(t.cpf);
    if (masked) {
      doc.setFontSize(8);
      doc.text(`CPF: ${masked}`, M + 4, teamCursorY);
      teamCursorY += 4;
    }
    teamCursorY += 2;
  }

  teamCursorY += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Assinado digitalmente", M + 4, teamCursorY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(fmtDigitalStamp(new Date()), M + 4, teamCursorY + 6);

  block(M + colW + 6, y, recipient.title || "Quem recebe:", recipient.name, recipient.sub, recipient.digital);

  doc.save(`Termo_Entrega_${os.osNumber}.pdf`);
}

// Documento de retirada de equipamento por alguém sem cadastro no sistema (motorista,
// terceiro) — gerado pra imprimir e assinar na hora, já que não existe conta pra aceitar o
// termo digitalmente. Único quadro do documento que ainda fica com assinatura física.
export async function generateGuestReceiptPdf(os, guest, relatedOrders, technicians) {
  const guestSub = [guest.setor, guest.contact].filter(Boolean).join(" · ") || null;
  await buildDeliveryTermDoc(os, relatedOrders, technicians, {
    title: "Quem recebe:", name: guest.name, sub: guestSub, digital: null,
  });
}

// Termo de entrega para o caso em que o próprio usuário cadastrado já aceitou o termo de
// recebimento digitalmente pelo sistema — gera o documento pra arquivo/impressão, sem pedir
// uma nova assinatura física do recebedor.
export async function generateDeliveryTermPdf(os, relatedOrders, technicians) {
  await buildDeliveryTermDoc(os, relatedOrders, technicians, {
    title: "Quem recebe:", name: os.recipient?.name,
    sub: os.recipient?.telefone ? `Telefone: ${formatPhone(os.recipient.telefone)}` : null,
    digital: { label: "Aceite digital confirmado", at: os.deliveryTermDecidedAt },
  });
}
