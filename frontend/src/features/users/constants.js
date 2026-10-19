export const ROLE_LABEL = { ADMIN: "Admin", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };

export const PREFIXO_LABEL = {
  GOVERNO: "Servidor do Governo",
  TERCEIRIZADO: "Terceirizado",
  ESTAGIARIO: "Estagiário",
};

export const NUCLEO_OPTIONS = [
  { value: "NMT", label: "NMT – Manutenção Técnica" },
  { value: "NIR", label: "NIR – Infraestrutura e Redes" },
  { value: "NSS", label: "NSS – Núcleo de Suporte e Sistemas" },
];

// Abas por grupo de usuários (as duas últimas — redefinições e bloqueios — são telas à parte)
export const GROUPS = [
  { key: "all", label: "Todos" },
  { key: "usuarios", label: "Usuários" },
  { key: "tecnicos", label: "Técnicos" },
  { key: "setores", label: "Equipes de setor" },
  { key: "chefes", label: "Chefes de Setor" },
  { key: "admins", label: "Admins" },
  { key: "inativos", label: "Desativados" },
];

export const BLOCK_ORIGIN = { login: "Login", cadastro: "Cadastro de conta", "esqueci-senha": "Esqueci minha senha" };
