import { Prisma } from "@prisma/client";

export const searchTerm = (value) => (typeof value === "string" ? value.trim() : "");

// Condição "coluna contém o termo" para SQL cru, sem diferenciar maiúsculas nem acentos.
// O COLLATE é necessário porque o MySQL compara texto de JSON byte a byte.
export function sqlContains(expressions, term) {
  const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const parts = expressions.map((e) => Prisma.sql`CONVERT(${Prisma.raw(e)} USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE ${like}`);
  return Prisma.sql`(${Prisma.join(parts, " OR ")})`;
}
