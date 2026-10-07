export const MAX_FIELD_IMG_BYTES = 2 * 1024 * 1024; // 2 MB

export function fmtDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Compartilhado entre a linha da lista e o cartão do quadro, para não divergir
export function osCardMeta(os) {
  const prazo = os.formData?.prazo;
  const local = os.formData?.local || os.formData?.nomeEvento || "";
  const overdue = !!(prazo && new Date(prazo) < new Date() && !["CONCLUIDA", "CANCELADA"].includes(os.status));
  return { prazo, local, overdue };
}

// Data/hora legível: "21/08/2026 09:28" (ou só a data, se o valor não tem horário)
export function fmtDateTime(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  const hasTime = String(v).length > 10;
  const day = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  if (!hasTime) return day;
  return `${day} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

const firstLine = (v) => String(v ?? "").split("\n").map((s) => s.trim()).find(Boolean) ?? "";

// Como cada OS se apresenta no cartão e na linha. O título é sempre a categoria (o tipo da OS).
//  - OS de evento (tipo com calendário): logo abaixo do título, no mesmo estilo, o nome do
//    evento; além disso o local e a data de início.
//  - Demais OS: uma linha secundária com o local informado ou, na falta, o núcleo.
export function osHeading(os) {
  const tipo = os.tipo;
  const fd = os.formData ?? {};
  if (tipo?.calendarDateField) {
    return {
      isEvent: true,
      title: tipo.name,
      name: firstLine(fd[tipo.calendarTitleField]),
      place: firstLine(fd.local),
      start: fmtDateTime(fd[tipo.calendarDateField]),
      secondary: "",
    };
  }
  return {
    isEvent: false,
    title: tipo?.name ?? "Ordem de serviço",
    name: "",
    place: "",
    start: null,
    secondary: firstLine(fd.local || fd.nomeEvento) || os.unit?.name || "",
  };
}

// Cor do tipo com transparência (as cores dos tipos são hex configurados pelo administrador)
export const tipoTint = (tipo) => ({
  backgroundColor: `${tipo?.color ?? "#6366f1"}22`,
  color: tipo?.color ?? "#6366f1",
});
