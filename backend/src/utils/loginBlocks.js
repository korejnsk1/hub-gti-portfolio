// Bloqueios ativos do limitador de tentativas (por IP), para a tela de Usuários listar e liberar
// na mão. O limitador guarda os contadores em memória, então este registro também: um reinício
// do backend zera os dois juntos. Cada bloqueio leva o store e a chave exatos do limitador que
// bloqueou — login/cadastro e "esqueci minha senha" têm limitadores separados.
let nextId = 1;
const blocks = new Map(); // `${origem}|${chave}` → bloqueio

function prune(now = Date.now()) {
  for (const [k, b] of blocks) {
    if (b.bloqueadoAte && new Date(b.bloqueadoAte).getTime() <= now) blocks.delete(k);
  }
}

export function registerBlock({ key, store, ...data }) {
  prune();
  const block = { id: nextId++, ...data, release: () => store.resetKey(key) };
  blocks.set(`${data.origem}|${key}`, block);
  return block;
}

export function activeBlocks() {
  prune();
  return [...blocks.values()].sort((a, b) => new Date(b.bloqueadoEm) - new Date(a.bloqueadoEm));
}

// Remove e devolve o bloqueio: dois admins liberando ao mesmo tempo não liberam duas vezes
export function takeBlock(id) {
  prune();
  for (const [k, b] of blocks) {
    if (b.id === id) {
      blocks.delete(k);
      return b;
    }
  }
  return null;
}
