# HUB GTi: design system

Ferramenta de trabalho (modo *Operate*): quem usa está no meio de uma tarefa. A regra que decide tudo
abaixo é "não me faça pensar". Cada coisa tem um só jeito, e o mesmo jeito em todas as telas.
Se duas peças fazem o mesmo papel e parecem diferentes, uma das duas está errada.

Fonte: `frontend/tailwind.config.js` (tokens) e `frontend/src/index.css` (classes de componente).
Peças prontas: `frontend/src/components/ui.jsx` e `frontend/src/components/kit/`.

## Espaço

Base de 4px (escala do Tailwind). Perto = junto, longe = separado: o espaço agrupa antes de
qualquer borda ou cartão.

| Papel | Valor | Onde |
|---|---|---|
| Margem da página | `p-4 md:p-6` | todo `<main>` da área logada; cabeçalhos próprios usam `px-4 md:px-6` para alinhar com o conteúdo |
| Entre blocos da página | `space-y-4` em quadro e lista, `space-y-5` em formulário e relatório | filho direto do `<main>` |
| Dentro de cartão | `p-5` (padrão), `p-4` (compacto, lateral), `p-6` (janela) | `SectionCard` já aplica |
| Entre campos | `space-y-4` | formulário |
| Rótulo → campo | `mb-1` | `.field-label` já aplica |
| Barra de ferramentas | `gap-2` | busca, chips, selects |
| Ícone → texto | `gap-1.5` (controle pequeno), `gap-2` (padrão) | |

Larguras máximas: página de detalhe `max-w-[81.25rem]`; Monitoramento `max-w-[1500px]`; leitura
(manual, formulário longo) `max-w-3xl`; janela `max-w-sm | md | lg`, pela quantidade de campos.

## Altura dos controles

Botão, campo, chip e segmentado da mesma linha têm a mesma altura. A altura é fixa (`h-*`), não
padding, para texto `xs` e `sm` alinharem.

| Tamanho | Altura | Classe | Uso |
|---|---|---|---|
| padrão | 40px | `btn-primary`, `btn-secondary`, `field-input` | ação principal de formulário e de janela |
| md | 36px | `+ btn-md` | cabeçalho de página, barra de ações |
| sm | 32px | `+ btn-sm`, `+ field-sm`, `Chip`, `Segmented` | barra de filtros, linha de lista, dentro de cartão |
| ícone | 28px | `icon-btn` | botão só com ícone (fechar, editar, mais ações); 32px (`p-2`) no cabeçalho da página |

Não sobrescreva `py-*`/`text-*` num botão para mudar o tamanho: escolha o tamanho.

## Cantos

| Papel | Raio |
|---|---|
| Superfície: cartão, janela, painel | `rounded-2xl` (`.card`) |
| Controle: botão, campo, select; menu e popover | `rounded-xl` |
| Item interno: botão-ícone, item de menu, cartão do quadro kanban, segmentado | `rounded-lg` |
| Selo de código (número de chamado, atalho de teclado, contador quadrado) | `rounded-md` |
| Situação e filtro: `StatusBadge`, `Tag`, `Chip`, busca da barra de filtros, avatar | `rounded-full` |

Nada de `rounded` (4px) em peça nova; ficou só em checkbox e esqueleto de carregamento.

## Linhas

Tokens com o modo escuro embutido (não escreva o par `dark:border-…`):

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `border-line`, `ring-line` | slate-200 | gray-700 | borda de controle, de painel, tracejado de área vazia |
| `border-line-soft`, `divide-line-soft` | slate-100 | gray-800 | divisor dentro de cartão, linhas de lista |
| `border-line-strong` | slate-300 | gray-600 | borda que precisa aparecer (hover, foco sem anel, régua) |

O cartão (`.card`) não tem borda no claro (só sombra) e tem borda de 1px no escuro. Por isso,
destaque de cartão no hover ou na seleção é `ring-*`, nunca `border-*`.

Estado se mostra com borda inteira + fundo tingido + ícone ou rótulo. **Barra colorida de um lado
só (`border-l-4`) não se usa.**

## Cor

- `brand-*` só em ação principal, seleção e foco. Status usam as cores de `lib/statuses.js` e
  `STATUS_LABEL` (`ui.jsx`); não crie outro mapa.
- Modo escuro: as classes de `index.css` leem a paleta `gray-*` por variável, então o tema de época
  (`html[data-season]`) troca tudo junto.
- Foco: contorno de 2px `brand-500`, que acompanha o canto do próprio elemento.

## Tipografia

Uma família só: **Inter**, servida pelo próprio HUB (`frontend/public/fonts/`, `inter.css`, fonte
variável; vale também para `manutencao.html` e `bloqueado.html`). Nada de Google Fonts.

| Token | Tamanho | Uso |
|---|---|---|
| `text-micro` | 11px | selo, contador, legenda de cartão, rótulo de seção em maiúsculas |
| `text-xs` | 12px | texto de apoio, botão e campo pequenos, valor monoespaçado |
| `text-sm` | 14px | texto padrão de tela, menu lateral, botão e campo |
| `text-lg` | 18px | título da página (`h1`, `font-semibold`) |

`text-base`/`text-xl` só onde o conteúdo pede (título do chamado, boas-vindas do manual). Pesos:
400 texto, 500 rótulo e controle, 600 título e botão principal. Tamanho em pixel avulso
(`text-[11px]`) não se usa; a exceção é o mapa da rede (`NetworkMap.jsx`), cujos rótulos são
dimensionados para bolhas fixas com zoom.

## Ícones

lucide-react, traço padrão. Tamanhos:

| Tamanho | Uso |
|---|---|
| 12 | dentro de selo, chip pequeno, `text-micro` |
| 14 | ao lado de `text-xs`/`text-sm` em botão, chip, aba, busca |
| 16 | ícone de linha, botão-ícone, fechar (`X`), `Alert` |
| 20 | dentro de bloco de ícone (36 a 44px), cabeçalho de seção grande |
| 28 a 40 | só estado vazio |

Ícone não é enfeite: nada de ícone gigante de fundo. Caractere unicode ou emoji não substitui ícone.
