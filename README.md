# HUB GTI

**Central de suporte de TI para empresas e órgãos públicos:** chamados, ordens de serviço, inventário, monitoramento da rede e módulos de atendimento para outros setores, num sistema só.

O HUB GTI foi criado para a **SEJUSC**, a Secretaria de Estado de Justiça, Direitos Humanos e Cidadania do Amazonas. A Gerência de Tecnologia da Informação recebia pedidos por planilhas, grupos de mensagem e pedidos de corredor, e o HUB passou a concentrar tudo. Hoje ele cuida do ciclo inteiro do atendimento, da abertura do chamado à entrega do equipamento com termo assinado, e a equipe de TI e os servidores o usam no dia a dia.

**Está pronto para rodar em qualquer organização.** Setores, núcleos de atendimento, categorias, fluxos, SLA, expediente, feriados e integrações são configurados pela própria tela, sem mexer no código. Os feriados do Amazonas aparecem como sugestão no calendário do SLA e se editam na configuração. O único ajuste de código é o fuso horário (Manaus, UTC-4).

> Esta é a versão de portfólio. O código é o mesmo da produção, sem os dados, a identidade visual e as configurações da secretaria. Nomes de pessoas, setores, IPs e CPFs que aparecem no código e nas capturas são fictícios.

> **Licença:** o código está aberto para leitura e avaliação, não para uso. Instalar ou usar este sistema numa empresa ou órgão, copiar partes do código ou redistribuí-lo exige autorização por escrito. Veja [LICENSE](LICENSE).

![Painel de chamados](docs/screenshots/painel.png)

---

## Em números

| | |
|---|---|
| **323 commits** | desenvolvimento contínuo desde abril de 2026 |
| **~75 mil linhas** | de JavaScript no frontend e no backend |
| **66 tabelas** | modeladas no Prisma, em 109 migrations |
| **47 suítes de teste** | 26 no backend (API + banco) e 21 no frontend (regras puras) |
| **Chrome 49+** | o build roda nos computadores antigos do órgão |

---

## O que o sistema faz

### Chamados
- **Abertura guiada:** o servidor escolhe categoria e subcategoria, descreve o problema e recebe um protocolo (`AAAAMMDD-NNNN`) com link de acompanhamento.
- **Quadro kanban por núcleo:** Aberto → Visualizado → A caminho → Em atendimento → Concluído. Os cartões se arrastam entre colunas com as mesmas regras da tela de detalhe, e conflitos entre dois técnicos dão erro em vez de sobrescrever (`409`).
- **Aprovações simples e duplas:** pedidos sensíveis (criar usuário, mudar de setor) esperam o chefe do setor de quem pediu, e às vezes também o chefe do setor de destino. Aprovação parada por falta de chefe vai para uma fila do administrador.
- **Pausas com motivo:** flags configuráveis (aguardando peça, aguardando o usuário…) congelam o SLA e aparecem com nome e cor no quadro.
- **Conversa com o solicitante e notas internas**, com imagens coladas direto do Ctrl+V.
- **Reabertura, cancelamento, transferência entre núcleos e ações em lote.**

### SLA em horas úteis
Metas de primeiro atendimento e de solução por prioridade, categoria ou subcategoria, contadas só dentro do expediente e fora dos feriados. Pausas não contam. Um job avisa antes de vencer e no estouro, há justificativa de atraso e o relatório de cumprimento segue a mesma conta. A lógica de tempo útil fica num módulo puro, idêntico no backend e no frontend, e um teste garante que as duas cópias não se separem.

### Ordens de serviço
- Tipos configuráveis (recolhimento, manutenção, entrega, visita técnica), cada um com o próprio formulário.
- O cartão do chamado mostra uma barra de etapas **Recolhimento → Manutenção → Entrega** a partir das OS ligadas a ele.
- **Termo eletrônico de recebimento** e autorização do destinatário antes de iniciar.
- **Tempo de trabalho por técnico** nas OS de manutenção, com sessões, motivo de pausa e um técnico por OS de cada vez, garantido no banco.

### Inventário e parqueamento
Estoque por quantidade ou por unidade física com número de tombo, movimentações, checklists ligados à OS e o parque de computadores com a situação de cada ativo.

### Monitoramento da rede (Zabbix + Active Directory)
- **Mapa da rede interativo:** computadores agrupados por setor e por switch (a porta vem da tabela MAC, por SNMP, SSH ou pela interface web do switch), com zoom semântico, minimapa, busca e modo TV para o mural da equipe.
- **Problemas do Zabbix no mapa:** severidade, avisos de segurança com tática e técnica do MITRE ATT&CK e alerta piscando até alguém abrir.
- **Saúde do servidor e histórico de backups.**
- **Gerenciamento do AD por LDAPS:** redefinir senha e desativar ou reativar contas com a credencial do próprio administrador. A senha nunca é guardada, a sessão fica só em memória e cada ação vai para a auditoria.

### Módulos para outros setores
O sistema é modular. Qualquer setor (a Comunicação foi o primeiro) ganha um painel de atendimento próprio, montado **sem código** por um assistente:
- catálogo de itens com fotos, **formulário com campos condicionais** e **fluxo de status** desenhado na tela, com prévia ao vivo;
- equipe, gestor, aprovação em uma ou duas etapas, SLA, calendário e relatórios próprios;
- rascunho e publicação: o módulo só aparece para os usuários depois de passar nas verificações.

### Integrações e avisos
- **Bot do Discord** sem biblioteca: avisos por núcleo que se editam quando o chamado muda, resumo diário, limpeza programada dos canais e botão "Assumir" com assinatura Ed25519 verificada.
- **Web Push**, notificações em tempo real com Socket.io (salas por papel, nada de broadcast com dados pessoais) e avisos por WhatsApp.

### Relatórios e auditoria
Volume diário, tempo médio por núcleo, mapa de calor dia × hora, avaliações dos atendimentos, produtividade da equipe e exportação em PDF. Toda ação sensível fica registrada na auditoria.

---

## Capturas

| | |
|---|---|
| ![Relatórios](docs/screenshots/relatorios.png) | ![Detalhe do chamado](docs/screenshots/chamado.png) |
| **Relatórios:** volume, tempos e SLA do período | **Chamado:** próximo passo, OS ligadas, conversa e atividade |
| ![Ordens de serviço](docs/screenshots/os.png) | ![Modo escuro](docs/screenshots/painel-escuro.png) |
| **Ordens de serviço** em quadro, com filtros por tipo | **Modo escuro** com o mesmo sistema de cores |
| ![Novo chamado](docs/screenshots/novo.png) | ![Entrar](docs/screenshots/login.png) |
| **Abertura de chamado** guiada | **Entrada** por CPF |

<p align="center"><img src="docs/screenshots/mobile.png" width="300" alt="Painel no celular"></p>

---

## Arquitetura

```
hub-gti-portfolio/
├── backend/          API REST + Socket.io (Node.js ESM, Express, Prisma)
│   ├── prisma/       schema, 109 migrations, seed e dados de demonstração
│   ├── src/
│   │   ├── controllers/   um por domínio (chamados, OS, setores, AD, Zabbix…)
│   │   ├── utils/         regras puras: máquinas de estado, SLA, mapa de switches…
│   │   ├── jobs/          SLA, Discord, switches pela web
│   │   └── sectors/       semente e modelos dos módulos de setor
│   └── tests/        Vitest + Supertest contra MySQL real
├── frontend/         SPA (React 18, Vite, Tailwind)
│   └── src/
│       ├── features/      uma pasta por área (tickets, workorders, hosts, sector…)
│       ├── components/kit Kanban, Popover, Tabs, FilterToolbar…
│       └── lib/           cliente da API e constantes
├── mocks/            simulador do Zabbix para desenvolver sem a rede do órgão
├── docs/             ADRs e templates do Zabbix
├── DESIGN.md         design system: espaçamento, tipografia, cores, ícones
└── docker-compose.yml
```

| Camada | Tecnologia |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router 6, Recharts, dnd-kit, jsPDF |
| Backend | Node.js (ESM), Express, Prisma ORM, Socket.io, ldapts, web-push |
| Banco | MySQL 8 |
| Infra | Docker Compose (MySQL, API, nginx), build legado para navegadores antigos |
| Segurança | JWT em cookie HTTP-only com versão de sessão, bcrypt, rate limiting por rota, CORS restrito, verificação do conteúdo dos anexos, auditoria |

### Decisões que valem destacar
- **Regras de negócio em módulos puros e testados**, separados de Express e do React: transições de estado, SLA, layout do mapa, permissões e validação de formulários. Quando a mesma regra existe no servidor e na tela, um teste confere que as duas cópias continuam iguais.
- **Gravação com guarda de concorrência:** a transição só grava se status e responsável ainda são os que foram lidos, com a baixa de estoque na mesma transação.
- **Escopo de acesso no servidor:** técnico só vê o próprio núcleo, chefe só a própria alçada, e a equipe de um módulo de setor fica isolada das telas da TI. A tela esconde o que não se pode fazer, mas quem decide é a API.
- **Funcionalidades ligáveis** (SLA, Zabbix, Discord, regras de OS) nascem desligadas e são configuradas pela tela, sem variáveis de ambiente novas.
- **Design system documentado** em [`DESIGN.md`](DESIGN.md): escala de espaçamento de 4 px, alturas de controle, tokens de borda, escala tipográfica de 4 tamanhos e ícones em 12/14/16/20 px, com a fonte Inter servida pelo próprio sistema.

---

## Rodando localmente

Pré-requisitos: Docker e Docker Compose.

```bash
git clone https://github.com/korejnsk1/hub-gti-portfolio.git
cd hub-gti-portfolio
cp .env.example .env          # ajuste as senhas e gere um JWT_SECRET forte
docker compose up -d --build
```

- Frontend: http://localhost:5173
- API: http://localhost:3333/api/health

Na primeira subida, o backend aplica as migrations e cria o administrador:

| CPF | Senha |
|---|---|
| `526.018.159-06` | `Admin@Demo1` |

Para ter chamados, OS, técnicos e usuários de exemplo:

```bash
docker compose exec backend npm run demo     # usuários da demonstração: senha Demo@1234
```

Para ver o mapa da rede sem um Zabbix de verdade, há um simulador em [`mocks/`](mocks/README.md).

### Testes

```bash
cd frontend && npm test       # regras puras do frontend
cd backend && npm test        # API + banco (precisa de um MySQL de teste; veja backend/tests/setup.js)
```

---

## Autoria

Projetado e desenvolvido por **Guilherme Oliveira** ([@korejnsk1](https://github.com/korejnsk1)).

Contribuições da equipe de TI da SEJUSC:
- **Ricardo Costa** ([@astreuw](https://github.com/astreuw)), desenvolvedor e analista de cibersegurança
- **Miguel Gomes de Oliveira**, estagiário
- **Emanuel Cursino**, ex-estagiário

Código publicado para fins de portfólio. Todos os direitos reservados.

## Licença

Todos os direitos reservados. Você pode ler o código e rodá-lo localmente com dados fictícios para avaliar o trabalho. Usar em produção, copiar ou redistribuir exige autorização por escrito: peça pelo perfil [@korejnsk1](https://github.com/korejnsk1). Termos completos em [LICENSE](LICENSE).
