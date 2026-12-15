# NoCom — Contrato de Integração

App: Tauri v2 + React + TypeScript + Vite + Tailwind + shadcn/ui.
Objetivo: janela flutuante pequena, sempre no topo, sem decoração de OS, com uma lista de tarefas simples e rápida.

Diretório: `/Users/ruansilva/Documents/mini-todo`

## Áreas do projeto

| Área | Arquivos |
|---|---|
| Backend (Rust/Tauri) | `src-tauri/**`, `src-tauri/tauri.conf.json` |
| Frontend (React/shadcn) | `src/**`, `index.html`, `components.json`, `tailwind`/`postcss`, `package.json` (deps de UI) |

Regra: **os dois lados só se falam pelos comandos IPC** descritos abaixo. Mudança que atravessa essa fronteira entra neste contrato antes de entrar no código.

## Modelo de dados (fonte da verdade)

```ts
type Todo = {
  id: string;        // uuid v4
  title: string;
  done: boolean;
  created_at: number; // epoch millis
};
```

Rust equivalente (serde, snake_case, sem rename):

```rust
#[derive(Serialize, Deserialize, Clone)]
pub struct Todo {
    pub id: String,
    pub title: String,
    pub done: bool,
    pub created_at: i64,
}
```

## Comandos IPC (`invoke` de `@tauri-apps/api/core`)

Nomes exatos, snake_case, argumentos em camelCase no lado JS quando houver mais de uma palavra.

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `list_todos` | — | `Todo[]` | `string` |
| `add_todo` | `{ title: string }` | `Todo` (o criado) | `string` se `title` vazio/whitespace |
| `toggle_todo` | `{ id: string }` | `Todo` (estado novo) | `string` se id não existe |
| `delete_todo` | `{ id: string }` | `void` | `string` se id não existe |
| `clear_completed` | — | `Todo[]` (lista restante) | `string` |
| `hide_window` | — | `void` | `string` |
| `quit_app` | — | `void` | — |

- Ordenação retornada por `list_todos` e `clear_completed`: `created_at` crescente (mais antigo primeiro).
- Todos os comandos que podem falhar retornam `Result<T, String>` — o frontend trata a rejeição da Promise mostrando um toast/inline error, sem quebrar a UI.
- Persistência: arquivo JSON em `app_data_dir()/todos.json`, gravado a cada mutação. Estado em memória protegido por `Mutex` no `State` do Tauri. Se o arquivo não existir ou estiver corrompido, começa com lista vazia (não entra em pânico).

## Janela flutuante (`tauri.conf.json`)

- `width: 360`, `height: 480`, `resizable: false`
- `decorations: false`, `transparent: true`
- `alwaysOnTop: true`, `skipTaskbar: true`, `center: true`
- `title: "NoCom"`
- O frontend desenha a própria barra de título com `data-tauri-drag-region` e um botão de fechar que chama `invoke("hide_window")`.
- `devUrl: "http://localhost:1420"`, `beforeDevCommand: "npm run dev"`, `beforeBuildCommand: "npm run build"`, `frontendDist: "../dist"`.

## Frontend — requisitos

- shadcn/ui obrigatório. Componentes mínimos: `button`, `input`, `checkbox`, `card`, `scroll-area`, `separator`.
- Layout: barra de título arrastável no topo (título + contador de pendentes + botão fechar) → input de nova tarefa → lista rolável → footer com "N pendentes" e "Limpar concluídas".
- Interações: `Enter` no input adiciona; checkbox alterna; hover mostra botão de remover; `Escape` esconde a janela (`hide_window`).
- Estado otimista com rollback em erro. Sem libs extras de estado — `useState`/`useEffect` bastam.
- Como a janela é `transparent`, o container raiz precisa de `rounded-xl`, borda e background próprios; `body` sem background opaco.
- Dark mode segue o sistema (`prefers-color-scheme`).

## Definição de pronto

- `npm run build` (tsc + vite) passa sem erros.
- `cargo check --manifest-path src-tauri/Cargo.toml` passa sem erros.
- Nenhum `any` implícito, nenhum warning de import não usado.

---

# Adendo 1 — decisões de escopo (2026-08-18)

Escopo aprovado após o primeiro teste do app rodando (`npm run tauri dev`).

## Escopo extra já existente, agora oficial

- **System tray** (`montar_tray`, `alternar_janela`, `encerrar` em `lib.rs`): fica. É a
  única via de volta de uma janela sem decoração e fora da taskbar; sem ele,
  `hide_window`/`Escape` deixariam o app inalcançável. Clique esquerdo alterna,
  direito abre o menu (Mostrar/Esconder, Sair).
- **`macOSPrivateApi: true`** no `tauri.conf.json`: fica. É o que faz a janela
  transparente sem fundo opaco no macOS.
- `quit_app` continua **sem wrapper no frontend**, de propósito: sair do app é
  gesto do tray, não da janela.

## Comando IPC novo

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `rename_todo` | `{ id: string, title: string }` | `Todo` (estado novo) | `string` se `id` não existe, ou se `title` for vazio/whitespace ou passar do limite |

- Mesmas regras de `add_todo` para o título: `trim()` antes de validar, rejeita vazio.
- `rename_todo` **não** altera `created_at` nem `done`, e não muda a posição na ordenação.

## Limite de título (novo, vale para `add_todo` e `rename_todo`)

- Título é `trim()`ado e limitado a **200 caracteres**. Acima disso o backend
  rejeita com mensagem legível.
- O frontend impõe `maxLength={200}` no input para que o usuário não chegue ao erro
  em uso normal — o erro do backend é a rede de segurança, não o caminho comum.
- **Nenhum título pode vazar dos limites da janela**, em nenhuma largura: sem barra
  de rolagem horizontal, sem texto cortado pela borda. Vale para título de uma
  palavra só, sem espaços, com 200 caracteres.

## Janela — arrastar e posição

- **A janela precisa ser arrastável pela barra de título desenhada pelo frontend.**
  Reportado como quebrado no teste de 2026-08-18. `data-tauri-drag-region` sozinho
  não está bastando; o caminho robusto é `getCurrentWindow().startDragging()` no
  `onMouseDown` da barra, ignorando cliques em botões e em campos de texto.
- **A posição da janela persiste entre execuções**: ao ser movida, a posição é
  gravada; na abertura, é restaurada em vez de `center: true`.
- A posição restaurada é **limitada à área visível do monitor atual**. Se o monitor
  de origem não existir mais, ou a posição cair fora da área visível, a janela volta
  ao centro. Uma janela sem decoração e fora da taskbar, restaurada fora da tela,
  seria irrecuperável.

## Definição de pronto (atualizada)

- `npm run build` passa sem erros.
- `cargo check --manifest-path src-tauri/Cargo.toml` passa sem erros.
- `cargo test --manifest-path src-tauri/Cargo.toml` passa, com cobertura dos 8 comandos.
- Nenhum `any` implícito, nenhum import não usado.

---

# Adendo 2 — atalho global (2026-08-18)

Pedido do usuário: abrir e esconder o To-Do depressa, sem tirar a mão do teclado
e sem precisar caçar o ícone do tray.

## Combinação

**`Ctrl+Option+T`** (`⌃⌥T`). Escolhida por eliminação:

- `⌘Space` e `⌘⌥Space` são Spotlight e a busca do Finder.
- `⌃Space` e `⌃⌥Space` alternam fonte de entrada no macOS — um app que as roube
  quebra quem digita em dois idiomas.
- `⌘⇧T` reabre a última aba no Chrome, Safari e Firefox. Um atalho **global** vence
  o do app em foco, então sequestrá-lo tiraria uma função que o usuário usa o dia
  inteiro no navegador.
- `⌃⌥T` não é atalho de sistema no macOS, e o `T` casa com To-Do.

Constante única no código, com nome, para trocar em um lugar só.

## Comportamento

- Alterna: escondida → mostra e **dá foco**; visível → esconde. É a mesma
  `alternar_janela` do clique no tray, e não um segundo caminho paralelo.
- Vale com o app em segundo plano, que é a razão de ser de um atalho global.
- **Dispara uma vez por pressionada.** O plugin emite `Pressed` e `Released`; reagir
  aos dois alternaria duas vezes e a janela pareceria não responder.

## Falha de registro não derruba o app

Outro aplicativo pode já ter tomado a combinação. Se o registro falhar, o app
**sobe assim mesmo** — o tray continua sendo o caminho garantido. Falhar o setup
inteiro por causa de um atalho ocupado trocaria uma conveniência por um app que
não abre.

## Descobribilidade

Um atalho que ninguém lembra não serve. Ele aparece em dois lugares:

- **Tray** (backend): o item de menu "Mostrar/Esconder" exibe a combinação.
- **Janela** (frontend): dica discreta, sem competir com a lista.

## Definição de pronto (adicional)

- `cargo check` e `cargo test` continuam limpos.
- O atalho funciona com o app fora de foco, e uma pressionada = uma alternância.

---

# Adendo 3 — seleção de texto (2026-08-18)

Relato do usuário: "tem muitas áreas que não fazem sentido com texto selecionável.
apenas os itens dentro de inputs devem ter texto selecionável".

## Regra

- **Padrão da janela: nada é selecionável.** `user-select: none` na raiz.
- **Exceção única: campos de entrada.** `input` e `textarea` continuam com seleção
  normal — sem isso não há como corrigir o meio de uma palavra ao editar.
- Não é preferência estética: a janela é arrastada pela própria interface, e num
  app assim o gesto de arrastar e o de selecionar disputam o mesmo movimento do
  mouse. Selecionar "NoCom" ao tentar mover a janela é a falha típica.
- O cursor segue a regra: `I-beam` só onde há seleção. Um cursor de texto sobre
  algo que não seleciona promete o que a interface não cumpre.

## Consequência aceita

A mensagem de erro deixa de ser copiável. O usuário pediu a regra sabendo disso;
o texto do erro continua inteiro no `title` do elemento.

---

# Adendo 4 — melhorias de uso (2026-08-18)

Pedido do usuário: "busque melhorias e implemente elas no app. quero simplicidade,
mas algo altamente utilizável, leve e satisfatório".

O norte é esse: **cada item abaixo tira um atrito do uso diário sem acrescentar
superfície nova de interface.** Nada que precise ser aprendido, nada que ocupe
altura permanente numa janela de 360x480.

## Desfazer remoção

Remover é o único gesto destrutivo do app, e o botão de remover aparece no hover
de uma linha de 20px numa janela pequena — errar a linha é fácil e hoje o erro é
definitivo. Um desfazer curto resolve sem caixa de confirmação, que cobraria um
clique em toda remoção certa para proteger das poucas erradas.

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `restore_todos` | `{ todos: Todo[] }` | `Todo[]` (lista completa, ordem canônica) | `string` |

- Restaura com o **`id` e o `created_at` originais**: a tarefa volta onde estava,
  e não no fim da lista. Recriar com `add_todo` daria id e carimbo novos, e a
  tarefa "desfeita" reapareceria no lugar errado — seria outro item, não o mesmo.
- Atende os dois desfazeres com um comando só: remoção de uma tarefa e
  "Limpar concluídas" (que apaga várias de uma vez).
- **Tudo ou nada**: se qualquer id já existir na lista, a chamada falha inteira e
  nada é aplicado. Restaurar pela metade deixaria a tela e o disco divergindo.
- Títulos passam pela mesma validação de `add_todo`.

## Contagem de pendentes no tray

O tooltip do ícone passa a mostrar quantas tarefas faltam, atualizado a cada
mutação. É a informação que o app existe para dar, disponível sem abrir a janela —
o ganho de um app de bandeja que hoje não é aproveitado.

## Ordem de exibição: concluídas no fim

Regra **de exibição, no frontend**. `list_todos` e `clear_completed` continuam
devolvendo `created_at` crescente, como sempre — o backend não muda.
Na tela: pendentes primeiro, concluídas depois, cada grupo por `created_at`.
O topo da lista é o que ainda exige ação; concluída que fica no meio empurra
trabalho para baixo da dobra numa janela que mostra poucas linhas.
A mudança de posição ao marcar precisa ser suave, não um salto.

## Foco no campo ao mostrar a janela

Mostrar a janela (⌃⌥T ou tray) põe o cursor no campo de nova tarefa. O ciclo
inteiro do app é ⌃⌥T → digitar → Enter → ⌃⌥T; um clique no campo no meio disso é
atrito puro. Só na exibição — não roube o foco de uma edição inline em curso.

## Peso

`shadcn` é uma **CLI**, não uma biblioteca de runtime, e está em `dependencies`.
Ferramentas de build no lugar errado do manifesto engordam a instalação sem
entrar no bundle. Corrigir sem quebrar `npx shadcn add`.

---

# Adendo 5 — abas (2026-08-18)

Pedido do usuário: "queremos implantar melhorias. a ideia é ser simples e leve.
temos que adicionar algo similar a abas. o usuário cria as abas, nomeia e pode
fechar elas."

Uma aba é um **escopo de lista**: cada aba tem as suas tarefas, e a janela mostra
uma aba por vez. O norte do Adendo 4 continua valendo — a faixa de abas não pode
custar altura numa janela de 360x480 nem exigir aprendizado.

## Modelo de dados

```ts
type Tab = {
  id: string;         // uuid v4
  name: string;
  created_at: number; // epoch millis
};

type Todo = {
  id: string;
  title: string;
  done: boolean;
  created_at: number;
  tab_id: string;     // NOVO — a qual aba a tarefa pertence
};
```

Rust equivalente (serde, snake_case, sem rename), `tab_id: String`.

## Invariantes

- **Sempre existe pelo menos uma aba.** Fechar a última é recusado pelo backend, e
  o frontend nem oferece o gesto quando só há uma. Sem isso, o app fica sem lugar
  onde escrever e a tela sem estado válido.
- Nome: `trim()`, rejeita vazio/whitespace, limite de **40 caracteres**. É nome de
  chip numa faixa de 360px, não título de tarefa.
- **Nomes repetidos são permitidos.** O `id` é que distingue; recusar duplicata
  criaria um caminho de erro sem ganho real.
- Ordem canônica de `Tab`: `created_at` crescente. Sem reordenação por arrasto —
  seria superfície nova para um ganho que não foi pedido.
- Toda tarefa pertence a exatamente uma aba existente. Não há tarefa órfã.

## Migração do `todos.json` existente

O arquivo em disco hoje é uma lista de `Todo` **sem** `tab_id`, e há usuários com
dados reais nele (o app roda). Na leitura:

- Formato antigo reconhecido → cria uma aba padrão **"Tarefas"** e atribui todas as
  tarefas existentes a ela. Ids e `created_at` das tarefas são preservados.
- Arquivo inexistente ou corrompido → começa com a aba "Tarefas" vazia, sem pânico
  (mesma regra do contrato original).
- **Nenhum caminho pode apagar tarefa antiga.** Perder a lista de quem já usa o app
  é a única falha inaceitável deste adendo.

## Comandos IPC novos

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `list_tabs` | — | `Tab[]` (`created_at` crescente) | `string` |
| `create_tab` | `{ name: string }` | `Tab` (a criada) | `string` se nome vazio/whitespace ou acima de 40 |
| `rename_tab` | `{ id, name }` | `Tab` (estado novo) | `string` se `id` não existe ou nome inválido |
| `close_tab` | `{ id }` | `{ tab: Tab, todos: Todo[] }` — o que foi removido | `string` se `id` não existe **ou se for a última aba** |
| `restore_tab` | `{ tab: Tab, todos: Todo[] }` | `Tab[]` (lista completa, ordem canônica) | `string` |
| `set_active_tab` | `{ id }` | `void` | `string` se `id` não existe |
| `get_active_tab` | — | `string` (id da aba ativa) | `string` |

- `close_tab` **devolve o que apagou** porque fechar uma aba destrói várias tarefas
  de uma vez — é o gesto mais destrutivo do app. Segue a decisão do Adendo 4:
  desfazer curto em vez de caixa de confirmação.
- `restore_tab` repõe aba e tarefas com **ids e `created_at` originais**, e é
  **tudo ou nada**: se o id da aba ou de qualquer tarefa já existir, falha inteira
  sem aplicar nada.
- `set_active_tab` persiste a aba ativa entre execuções. Fica em `todos.json`,
  junto do estado que ele já guarda — não é posição de janela, que mora em
  `janela.json`. Se a aba ativa gravada não existir mais na abertura, cai na
  primeira aba em vez de falhar.
  **É a única mutação que não passa pelo funil do `mutar`** (a troca de aba não
  muda a contagem que o tooltip mostra, que soma todas as abas), e grava pela via
  leve, sem `fsync` — a aba ativa é estado de visualização, como a posição da
  janela (ver `persistencia.rs`). As duas coisas tiram disco e OS do caminho de
  cada `Ctrl+Tab`.

## Comandos existentes que passam a ser por aba

Mudança **quebrando** a assinatura: backend e frontend precisam entrar juntos.

| Comando | Args (JS) | Retorno |
|---|---|---|
| `list_todos` | `{ tabId: string }` | `Todo[]` da aba, `created_at` crescente |
| `add_todo` | `{ title: string, tabId: string }` | `Todo` (com `tab_id` preenchido) |
| `clear_completed` | `{ tabId: string }` | `Todo[]` restantes **da aba** |

`toggle_todo`, `delete_todo`, `rename_todo` e `restore_todos` **não mudam de
assinatura**: agem por `id` de tarefa, e a tarefa já carrega a sua aba.
`restore_todos` passa a exigir que o `tab_id` de cada tarefa restaurada exista —
restaurar para uma aba já fechada seria criar uma órfã.

## Tray

O tooltip conta **pendentes de todas as abas somadas**, não só da aba ativa. É o
trabalho que resta no app inteiro, e é o que se quer saber sem abrir a janela.
O texto continua o do Adendo 2/4 (singular, plural, zero sem "0").

## Frontend — faixa de abas

- Uma **linha só**, logo abaixo da barra de título, altura de ~28px. Rola na
  horizontal quando não cabe, **sem barra de rolagem visível e sem nunca gerar
  rolagem horizontal na janela** (a regra de não vazar do Adendo 1 vale aqui).
- Cada aba é um chip compacto com o nome; a ativa é destacada. Nome longo trunca
  com reticências e ganha `title` com o nome inteiro. Um nome de 40 caracteres sem
  espaço nenhum não pode empurrar a faixa nem cortar o "+".
- **Criar**: botão "+" no fim da faixa. Cria já com nome padrão (`Lista 2`,
  `Lista 3`, …) **e entra direto em edição do nome, com o texto selecionado.**
  Nomear é o mesmo gesto de criar — sem diálogo, sem uma tela a mais.
- **Renomear**: duplo clique no nome da aba abre a edição inline. `Enter` confirma,
  `Escape` cancela, blur confirma — o mesmo comportamento que a edição inline de
  tarefa já tem, e não um segundo padrão de edição.
- **Fechar**: `×` na aba ativa (e no hover das outras). **Escondido quando só há
  uma aba.** Fechar mostra o desfazer que já existe, com `restore_tab`; o texto diz
  quantas tarefas voltam.
- Trocar de aba troca a lista e **põe o foco no campo de nova tarefa** — mesma
  razão do Adendo 4.
- A rolagem da lista volta ao topo ao trocar de aba: manter o scroll de outra lista
  mostra a aba nova numa posição que não é dela.
- Seleção de texto continua desligada (Adendo 3); a exceção segue sendo só o input
  — inclusive o de renomear aba.
- Estado otimista com rollback, como no resto do app. Sem lib de estado nova.

## Definição de pronto (atualizada)

- `npm run build` passa sem erros.
- `cargo check --manifest-path src-tauri/Cargo.toml` passa sem erros.
- `cargo test --manifest-path src-tauri/Cargo.toml` passa, cobrindo: os comandos
  novos, a **migração do formato antigo**, a recusa de fechar a última aba, o
  tudo-ou-nada de `restore_tab` e a contagem do tray somando abas.
- Nenhum `any` implícito, nenhum import não usado.
- A 360px de largura, com 6 abas de nome longo, não há rolagem horizontal na janela
  nem texto cortado pela borda.

## Esclarecimento 5.1 — `restore_todos` com abas

Levantado do lado do frontend: o contrato dizia "lista completa" sem dizer de qual
escopo, e com abas isso passou a ter duas leituras.

- **Todas as tarefas de uma chamada de `restore_todos` pertencem à mesma aba.** Os dois
  desfazeres que o comando atende — remover uma tarefa e "Limpar concluídas" — acontecem
  dentro de uma aba só. Se os `tab_id` divergirem, a chamada falha inteira, junto com as
  outras regras de tudo-ou-nada.
- **O retorno é a lista completa DAQUELA aba**, em `created_at` crescente — o mesmo escopo
  que `list_todos` agora devolve. Devolver todas as abas obrigaria a tela a filtrar um
  payload que ela não pediu, e o resto do contrato já é por aba.
- O filtro por `tab_id` que o frontend aplicou continua correto e vira redundância barata.

## Esclarecimento 5.2 — qual aba fica ativa ao fechar a ativa

Levantado do lado do backend: fechar a aba ativa deixaria `active_tab` apontando para
um id que não existe mais, e o adendo não dizia para onde ir.

**Regra: vai para a aba VIZINHA** — a próxima na ordem canônica (`created_at` crescente),
ou a anterior se a fechada era a última da faixa.

Não é a primeira restante. Fechar a aba 4 de 5 e ser jogado na aba 1 teleporta o usuário
para longe de onde ele estava; a vizinha mantém o lugar, e é o que qualquer barra de abas
faz. O custo é o mesmo um ponto de código.

- **Os dois lados implementam esta mesma regra.** O frontend troca a ativa de forma otimista
  e o backend persiste; se cada um escolher um destino diferente, a tela pisca de uma aba
  para outra quando a resposta chega.
- O backend garante o invariante de toda forma: se `active_tab` gravado não existir na
  abertura, cai na primeira aba (isso continua como estava — é rede de segurança de arquivo
  velho, não o caminho de fechar).
- `restore_tab` **não** mexe na aba ativa. Quem decide voltar para a aba restaurada é o
  frontend, e só quando ela era a ativa no momento de fechar.

## Esclarecimento 5.3 — `restore_todos` com lote vazio

Levantado do lado do backend como consequência do 5.1: a aba do retorno passou a vir das
tarefas do lote, então um lote **vazio** não tem aba de onde tirar a lista, e o comando
voltaria lista vazia onde antes voltava a lista completa.

**Regra: lote vazio é `Err`**, com mensagem legível. Não é no-op silencioso.

Um no-op que devolve lista vazia **parece sucesso e esvazia a tela** — a lista da aba
desaparece sem nada ter sido apagado no disco, e o usuário vê o app perder as tarefas dele.
É o pior desfecho possível: falha silenciosa, indistinguível de perda de dados, e o app
inteiro já foi escrito para nunca fazer isso. `Err` é a mesma decisão que o resto do
comando já toma para entrada inconsistente: falha inteira, nada escrito, e o frontend
trata a rejeição com o rollback que ele já tem.

- Desfazer de zero tarefa não é um gesto que a interface oferece; um lote vazio chegando
  ao backend é bug de quem chamou, e bug deve fazer barulho, não limpar a tela.
- Nada é gravado no caminho de erro — a validação vem antes de qualquer escrita, como no
  resto do tudo-ou-nada.
- `restore_tab` não é afetado: ele sempre carrega uma aba, e uma aba sem tarefa é legítima.
- Frontend: continue tratando lote vazio como no-op **do seu lado**, sem chamar o backend.
  A rejeição é rede de segurança, não caminho comum — a mesma relação que o limite de 200
  caracteres já tem com o `maxLength` do input.

---

# Adendo 6 — idioma e convenção de teclado (2026-08-18)

Decisão de produto registrada no `PRODUCT.md`: o app é **para distribuir**, roda em
**macOS, Windows e Linux**, e fala **português e inglês**. Três coisas que o contrato
até aqui assumiu sem dizer — ele foi escrito para um usuário em português num Mac.

## O defeito que abriu este adendo

O backend já escrevia o atalho na convenção de cada sistema:

```rust
#[cfg(target_os = "macos")]      const ATALHO_VISIVEL: &str = "⌃⌥T";
#[cfg(not(target_os = "macos"))] const ATALHO_VISIVEL: &str = "Ctrl+Alt+T";
```

O frontend tinha o glifo fixo. Fora do Mac, o menu do tray dizia **"Ctrl+Alt+T"** e a
janela dizia **"⌃⌥T"**, para a mesma tecla — e nos dois lugares onde a dica aparece, que
existem justamente para tornar a janela recuperável para quem acabou de instalar o app.

**Regra: a combinação real é a mesma nos três sistemas; só a forma escrita muda.**
`ATALHO_GLOBAL` (`Control+Option+T`) não se altera. `ATALHO_VISIVEL` no Rust e
`TOGGLE_SHORTCUT` no TypeScript são a mesma decisão em dois lados e **precisam continuar
de acordo** — mudar o atalho é mexer nos dois.

A detecção no frontend é por `navigator.userAgent`. Sniffing de user agent é aceitável
aqui e só aqui: a webview é embarcada por nós, e o custo de errar é um glifo fora de
convenção, não uma função quebrada. `navigator.platform` está obsoleto e
`userAgentData` não existe no WebKit — que é justamente o motor do Mac.

## Idioma

- **Dois idiomas: `pt-BR` e `en`.** Escolhidos automaticamente pelo locale do sistema,
  percorrendo `navigator.languages` na ordem de preferência e parando no primeiro que o
  app fala. Um sistema em `["de-DE", "pt-BR", "en"]` recebe português: a segunda
  preferência do usuário é melhor que um palpite nosso.
- **Fallback é o inglês**, não o português: um sistema em japonês tem muito mais chance
  de ler inglês.
- **Sem seletor de idioma.** Mesma razão do dark mode não ter toggle: a janela tem
  360x480 e um controle permanente custaria altura que pertence às tarefas. O SO já sabe
  a língua do usuário.
- **O idioma não muda enquanto o app roda.** Trocar o idioma do sistema com o app aberto
  custa um reinício — é raro o bastante para não valer um provider e um re-render.
- `document.documentElement.lang` passa a ser definido em tempo de execução, antes do
  primeiro render. Não é cosmético: é o que faz o leitor de tela não ler inglês com
  pronúncia de português.
- **Sem biblioteca de i18n.** Duas línguas, ~35 chaves e o `Intl` do motor bastam.

## O dicionário

Fica em `src/lib/i18n.ts`. O português é o dicionário canônico e o inglês é tipado
contra ele (`Record<MessageKey, Entry>`), então **acrescentar uma chave sem traduzir
quebra o build** — é a rede que impede a interface de voltar a ser bilíngue pela metade.

Plural usa `Intl.PluralRules` e cada categoria guarda a **frase inteira**, não um sufixo:
em português a concordância se espalha ("1 concluída removida" → "3 concluídas
removidas"), e montar por sufixo quebra na segunda palavra. Uma língua com `few`/`many`
(russo, polonês) passa a ser mudança de dados, não de código.

Exceção deliberada: o CLDR classifica `0` como `one` em português (`i = 0..1`), o que
daria "0 pendente". A categoria `zero` existe no dicionário para sobrepor a biblioteca
quando o resultado dela não é o que um falante escreveria.

**"NoCom" não é traduzido** — é nome, não texto.

## Mensagens de erro passam a ser do frontend

Até aqui a janela exibia a frase crua do `Result<T, String>` do backend. Isso tinha três
problemas de uma vez: a frase fala de ids e de caminhos de arquivo, sai sempre em
português mesmo com a interface em inglês, e **não responde a única pergunta que importa
na hora do erro — se alguma coisa se perdeu**.

**Regra: a mensagem na tela é escolhida pela operação que falhou, e diz o que aconteceu
com os dados.** "Não foi possível remover. A tarefa continua na lista." É o Princípio 5
do produto (falha nunca pode ser indistinguível de perda de dados) aplicado à copy.

- **O contrato IPC não muda.** Nenhum comando muda de assinatura; os erros continuam
  sendo `Result<T, String>` com a mesma frase. O que mudou é quem escreve o que o usuário
  lê.
- **O texto cru não é jogado fora:** vai para o `title` do aviso, junto da nossa
  mensagem, que é onde o Adendo 3 já estabeleceu que o texto inteiro continua alcançável.
  Um erro de disco cheio continua diagnosticável.
- Toda falha do frontend passa a nomear a operação (`error.add`, `error.tabClose`,
  `error.tabRemember`, …). O caso mais sutil é `set_active_tab` falhando: a aba já trocou
  na tela e só a persistência falhou, então a mensagem diz exatamente isso — "a aba
  mudou, mas não será lembrada na próxima abertura" — em vez de sugerir que a troca não
  aconteceu.

## Fora do escopo, de propósito

**O tray continua em português.** O tooltip ("3 tarefas pendentes") e o menu
("Mostrar/Esconder", "Sair") são strings do Rust e não foram traduzidos nesta rodada.
Num sistema em inglês o app fica **inconsistente**: janela em inglês, bandeja em
português. É dívida conhecida e registrada, não descuido — e é o próximo passo natural
deste adendo, porque o tray é a via de volta principal do app.

## Definição de pronto (atualizada)

- `npm run build` passa sem erros.
- `cargo check` e `cargo test` continuam limpos (98 testes).
- A interface não tem nenhuma string de usuário fora do dicionário.
- Acrescentar chave em um idioma e não no outro **falha o build**.
- Nos dois idiomas, a 360px de largura: nenhuma rolagem horizontal, nenhum texto cortado
  pela borda — inclusive com título de 200 caracteres sem espaço, seis abas de nome longo
  e a dica escrita na forma longa do Windows (`Ctrl+Alt+T`).

---

# Adendo 7 — piso de acessibilidade (2026-08-18)

Origem: `/impeccable audit`, que mediu o app pela primeira vez em vez de inspecioná-lo.
Nota 15/20, com os achados concentrados em acessibilidade. Nada aqui atravessa a fronteira
IPC — é tudo frontend — mas são decisões duráveis que trabalho futuro não deve desfazer,
e a razão de o audit as ter encontrado é que nada as registrava.

## Contraste é medido, não estimado

Todo par de cor do app é verificado por cálculo a partir dos tokens OKLCH, nos **dois
temas**. O tema escuro já passava em tudo; o claro tinha três falhas. Valores movidos:

| Token | Antes | Agora | Por quê |
|---|---|---|---|
| `--muted-foreground` (claro) | `0.556` | `0.544` | pílula do contador e aviso de desfazer, sobre `muted`, ficavam em 4.34:1 |
| `--destructive` (claro) | `0.577` | `0.529` | a mensagem de erro é `destructive` sobre `destructive/10` — o fundo escurece junto, e ficava em 3.99:1 |
| `--ring` (claro / escuro) | `0.708` / `0.556` | `0.48` / `0.72` | nenhum indicador de foco alcançava 3:1 |

O teto também importa: o anel de foco fica em ~6.5:1, **bem abaixo** dos 17.9:1 do checkbox
marcado. Foco precisa ser visto sem gritar mais alto que o gesto de concluir, que é o único
preenchimento sólido do sistema.

## Dois cinzas de traço, não um

Token novo: **`--control-border`** (`0.643` claro, `0.545` escuro), usado na borda do
checkbox e do campo de texto. `--border` continua no separador e na moldura da janela.

Parecem a mesma coisa e não são. A moldura só divide; a borda do checkbox é a **única
informação** de que existe ali algo que responde — um checkbox desmarcado é só a sua
borda. O preset tratava as duas como um token só, em 1.26:1: praticamente invisível sobre
branco. Linha decorativa pode ser discreta; linha que identifica controle responde por
WCAG 1.4.11 e precisa de 3:1.

## Um indicador de foco, sólido, em todo controle

Era "borda trocada + halo difuso de 3px a 50%", o padrão do preset. Dois sinais fracos, e
nenhum dos dois alcançava 3:1 — e chip de aba, `×` de fechar aba e `×` de dispensar aviso
não tinham anel nenhum, só mudança de opacidade.

**Agora: anel sólido de 2px em `--ring`, igual em todos os controles.** Opacidade sozinha
nunca conta como indicador de foco.

Preservar o halo era possível, mas exigia empurrar `--ring` para quase-preto (a borda
sólida do mesmo token iria a 15:1) — o foco viraria o elemento mais forte da interface.

## Alvo mínimo de 24×24

O chip de aba media **24px de desenho e respondia em 16px**: 4px mortos em cima e embaixo,
onde clicar na borda visível da aba não fazia nada. O `×` de fechar aba tinha 16×16.

**Piso: 24×24 CSS px em todo controle** (WCAG 2.2, SC 2.5.8). O que cresce é a área de
clique, não o desenho — o `×` continua com ícone de 12px. A regra do app sempre foi que o
alvo é maior que o desenho (o checkbox tem 16px de desenho e 44×40 de alvo); a faixa de
abas era a única inversão.

## Renomear deixa de ser gesto exclusivo de mouse

Abrir a edição inline existia só no duplo clique. **`F2` passa a abrir também**, na tarefa
e na aba — é o duplo clique do teclado, e o mesmo gesto nos dois lugares.

Na tarefa o handler fica **na linha**, não no título: assim funciona com o foco no checkbox
ou no botão de remover — as duas paradas de tabulação que a linha já tem — sem acrescentar
uma terceira. Na aba não pode ser `Enter`, que já troca de aba.

Correção junto: o campo de edição **abria sem seleção nenhuma**, apesar de o contrato
prometer o texto selecionado. O `select()` vinha de um `onFocus` que se perdia no remonte
do StrictMode; passou para um efeito de montagem. Importa mais ao criar aba, cujo nome
padrão é palpite para ser sobrescrito digitando.

## Peso

Só os subconjuntos **latinos** da Geist são empacotados. O entrypoint do `@fontsource`
declarava também cirílico, cirílico estendido e vietnamita: ~31KB de woff2 para alfabetos
que o produto não fala. O `unicode-range` evita o download no navegador, mas o Tauri
empacota `dist/` inteiro no binário. De 76KB para 46KB.

## Definição de pronto (adicional)

- Contraste calculado dos tokens passa nos dois temas: **4.5:1** para texto, **3:1** para
  indicador de foco e para borda que identifica controle.
- Todo controle tem alvo efetivo de **24×24** no mínimo.
- Todo gesto disponível no mouse tem caminho de teclado.
- Nenhum controle sinaliza foco só por opacidade.

---

# Adendo 8 — integridade do arquivo e atrito do dia a dia (2026-08-19)

Origem: uma análise do app inteiro pedida em aberto ("procure por melhorias e problemas
que o usuário possa ter"), lendo os dois lados do IPC contra o que os documentos
prometem. O que ela achou se divide em duas naturezas muito diferentes, e vale registrar a
diferença: **três furos que contrariavam princípios já escritos** e um punhado de atritos
que nenhum documento cobria porque nunca foram ditos em voz alta.

Nada aqui inventa recurso. É tudo consequência de regras que já existiam.

## O caminho que apagava a lista

**O defeito.** `persistencia::ler` devolvia `Option<T>`, e com isso "não há arquivo" e "não
entendi o arquivo" eram o mesmo `None`. Os dois casos abriam uma aba `Tarefas` vazia, sem
aviso nenhum, e a **primeira mutação gravava por cima** — a única cópia da lista do usuário
saía do disco por causa de um JSON truncado.

Isso contrariava as duas afirmações mais fortes do `PRODUCT.md` de uma vez: "nenhum caminho
pode apagar tarefa antiga" (a única falha declarada inaceitável) e o Princípio 5, "falha faz
barulho, nunca limpa a tela".

**A correção, em três partes.**

1. `persistencia::ler` devolve `Leitura<T>`: `Lido`, `Ausente` ou `Ilegivel`. Arquivo
   ausente ou de zero byte é `Ausente` — não há lista ali para preservar. Quem não tem o que
   fazer com a diferença (a posição da janela) usa `ler_opcional`.
2. Ilegível nos **dois** formatos é movido para `todos.corrupt.json` antes de qualquer
   gravação. O arquivo **sai do caminho** em vez de ser copiado, então a próxima mutação
   cria um novo em branco sem destruir nada. Um backup existente nunca é sobrescrito: o
   primeiro é o que tem mais chance de conter a lista inteira.
3. O formato antigo continua sendo **migrado**, e nunca resgatado. Ele é um array e falha
   como formato novo, então a segunda tentativa vem antes do resgate — sem essa ordem,
   atualizar o app viraria "sua lista está num arquivo ao lado".

**Comando IPC novo.**

| Comando | Args | Retorno |
|---|---|---|
| `get_startup_rescue` | — | `Result<Option<String>, String>` — caminho do backup, ou `null` |

Devolve **caminho, não frase**: as mensagens são do frontend desde o Adendo 6, e um texto em
português vindo do Rust apareceria numa interface em inglês. A tela mostra `error.rescued`
com o caminho no `title`.

Este é o **único aviso do app que não se dispensa sozinho** (`sticky`). Todo outro fala de um
gesto que a pessoa acabou de fazer e cujo desfecho ela está vendo; este fala de algo que
aconteceu antes de a janela existir. Seis segundos para um aviso que ninguém estava
esperando é a mesma coisa que não avisar.

## `rename` não era a garantia que parecia ser

`persistencia::gravar` escrevia num `.tmp` e renomeava por cima — o que protege contra
arquivo truncado, e era o que estava documentado. Mas **renomear é atômico quanto ao nome, e
não quanto ao conteúdo**: sem `fsync`, o sistema pode publicar o nome novo com os blocos de
dados ainda em cache, e uma queda de energia nesse instante deixa um `todos.json` existente,
válido para o sistema de arquivos e **vazio**. É exatamente a perda que o temporário existe
para evitar.

Agora: `File::create` → `write_all` → **`sync_all`** → `rename` → `fsync` do diretório em
melhor esforço (não é possível no Windows, e o que se perde ali é a durabilidade do *nome*,
não a do conteúdo — falhar a gravação por causa disso seria trocar uma garantia menor por um
erro na tela).

## Fechar é esconder, em todo caminho

A janela é a única do app, e destruí-la deixava `alternar_janela` sem nada para achar: o
atalho global e o clique no tray paravam de fazer qualquer coisa, e **o app ficava vivo,
invisível e inalcançável** — só "Sair" e relançar.

Não era hipótese. O Tauri instala o menu padrão do macOS quando nenhum menu é definido, e
esse menu traz `close_window` em dois lugares (`⌘W` nos submenus File e Window).

**`WindowEvent::CloseRequested` passa a chamar `prevent_close`, gravar a posição e esconder**
— o mesmo desfecho do `×` que o frontend desenha, agora para todo caminho de fechamento,
incluindo os que o sistema oferece sem avisar. Junto: `alternar_janela` trata **minimizada
como escondida** e chama `unminimize` antes de mostrar, porque o mesmo menu traz `⌘M` e uma
janela sem decoração e fora da barra de tarefas minimizada não tem gesto que a alcance.

## A aba errada na tela

O selo de carga (`loadRef`) protegia os `list_todos`; as **mutações** estavam sem nada
equivalente, e uma classe inteira de defeito saía disso:

- `clear_completed` grava em disco, o usuário clica noutra aba enquanto isso, a resposta
  chega e o `setTodos` põe as tarefas da aba anterior na lista da aba nova. **No caminho de
  sucesso, sem erro nenhum a que culpar.**
- Todos os rollbacks (`toggle`, `delete`, `rename`, `clear`) repunham a lista da aba antiga
  na tela da nova — e faziam isso no caminho de erro, que é justamente onde o app promete
  que a tela continua contando a verdade.

**Regra:** toda escrita de estado depois de um `await` confere `activeTabRef.current` contra
a aba em que o gesto começou. Vale para quem acrescentar o próximo comando.

Defeito irmão, corrigido junto: digitar e dar Enter enquanto um `list_todos` está em voo
fazia a resposta da carga varrer a linha otimista; o `map` de `add_todo` não achava id
nenhum, não repunha nada, e **a tarefa ficava gravada no disco e invisível** até sair e
voltar da aba. Agora, se nem a otimista nem a definitiva estão na lista, a definitiva entra.

## Teclado da faixa de abas

Trocar de aba era, na prática, gesto de mouse: do campo de nova tarefa até o primeiro chip
são vários `⇧Tab`, passando pelo `+` e pelo `×` de cada aba no caminho. O Adendo 7 já
estabeleceu que **todo gesto disponível no mouse tem caminho de teclado**; este não tinha.

| Tecla | Gesto |
|---|---|
| `⌘1`…`⌘9` / `Ctrl+1`…`Ctrl+9` | salta para a n-ésima aba da faixa |
| `Ctrl+Tab` / `Ctrl+⇧Tab` | próxima / anterior, circular |
| `⌘T` / `Ctrl+T` | nova aba |
| `↓` no campo de nova tarefa | entra na lista |
| `↑` / `↓` na lista | percorre as linhas; `↑` na primeira volta ao campo |
| `Delete` / `Backspace` na lista | remove a linha focada — o `×` pelo teclado, com o desfazer de sempre |

São idiomas de navegador **de propósito**: esta faixa é a coisa mais parecida com abas de
navegador que existe na janela, e um atalho que já se sabe não precisa ser ensinado
(Princípio 3). Ficam descobríveis no `title` do chip e do `+`, que já existiam por causa do
truncamento — nenhuma superfície nova.

**Não são atalhos globais**, e por isso podem usar `⌘`: a proibição do Adendo 2 fala de
sequestrar teclas pelo sistema inteiro, e estas valem só com a janela em foco. O modificador
segue a convenção de cada sistema (`⌘` no Mac, `Ctrl` fora), como o letreiro já fazia.

Nada roda com edição inline aberta — saltar de aba no meio de um nome sendo digitado
salvaria pelo blur e trocaria a tela no mesmo gesto. E o bloco de `⌘` recusa `Alt` junto: se
o registro do atalho global falhar, `⌃⌥T` chega ao webview como evento normal, e no Windows
ele passaria por "modificador de comando + T" — criando uma aba a cada tentativa de mostrar
a janela.

**`⌘Z` continua sendo o desfazer de TEXTO**, e não o do app. No macOS o menu padrão o
consome antes de o webview ver a tecla, então um desfazer de app ali funcionaria em dois
sistemas de três e falharia em silêncio no terceiro; e dentro do campo de nova tarefa o
desfazer de texto é o mais útil dos dois. O botão da faixa fica a **um** `Tab` do campo.

## Desfazer que não se perde

Duas correções de um mesmo problema: o gesto de volta era oferecido e tirado sem o usuário
ter feito nada.

- **Remoções seguidas viram um desfazer só.** A faixa é uma, e apagar duas tarefas trocava o
  aviso da primeira pelo da segunda — matando o desfazer dela em silêncio. Remoções da mesma
  aba se acumulam num lote enquanto o aviso segue na tela (`restore_todos` já recebe array, e
  o tudo-ou-nada vale igual para uma ou cinco). Chave nova: `undo.tasksRemoved`, plural.
- **O relógio de 6 segundos só corre com a janela em foco.** O ciclo do app é esconder e
  voltar dezenas de vezes por dia, e a contagem rodava com a janela escondida: apagar uma
  tarefa e apertar `⌃⌥T` gastava a janela inteira de desfazer sem ninguém olhando. Voltar ao
  foco reinicia a contagem — o aviso ainda não foi lido.

## Definição de pronto (adicional)

- Um `todos.json` ilegível **nunca** é sobrescrito: ele é movido para `todos.corrupt.json` e
  o fato aparece na tela num aviso que não se dispensa sozinho.
- Toda gravação passa por `sync_all` antes do `rename`.
- Nenhum caminho de fechamento destrói a janela.
- Toda escrita de estado depois de um `await` confere a aba em que o gesto começou.
- Todo gesto de aba tem tecla, e as teclas aparecem no `title` do controle.

---

# Adendo 9 — o atalho passa a ser escolha do usuário (2026-08-19)

Pedido do usuário: "gostaria que meu usuário pudesse escolher a tecla de atalho para
abrir e fechar as notas."

O Adendo 2 escolheu `⌃⌥T` por eliminação contra os atalhos do macOS, e a escolha
continua boa — **como padrão**. O que ela não pode ser é a única possível: um atalho
global vence o do aplicativo em foco no sistema inteiro, e quem sabe o que já está
ocupado na máquina é quem está sentado na frente dela. Era também a última decisão do
`CONTRACT.md` que valia para os três sistemas tendo sido raciocinada só em um.

## O que muda no modelo

A combinação deixa de ser constante e passa a ser **dado persistido**, em arquivo
próprio: `app_data_dir()/atalho.json`, `{"accelerator": "control+alt+KeyT"}`. Arquivo
próprio pela mesma razão de `janela.json` — um `todos.json` truncado não pode levar
junto o atalho, nem o contrário.

**Um `atalho.json` ilegível cai no padrão em silêncio**, ao contrário do `todos.json`
(preservado e relatado, Adendo 8). A diferença é o que se perde: ali é a lista do
usuário, aqui é uma preferência de uma linha que ele refaz em dois segundos. O que
não pode acontecer é o app subir sem atalho por causa de um arquivo torto.

## Formato: `event.code`, não `event.key`

O acelerador é escrito em códigos de tecla (`control+alt+KeyT`), que é a língua que o
parser do plugin de atalho global já fala e a que o `event.code` do teclado da webview
entrega. Não há tabela de conversão no meio dos dois lados.

`event.key` seria a letra **produzida**, que muda com o layout e com os modificadores
apertados: em ABNT, `⌥T` produz caractere diferente do que produz em ANSI, e o atalho
gravado dependeria do teclado que estava plugado na hora de escolher.

## Validação: uma regra só, e ela vale nos dois lados

**Pelo menos um de `⌃`, `⌥` ou `⌘`.** Uma tecla sozinha registrada globalmente
sequestra a digitação do sistema inteiro — apertar `T` em qualquer campo de qualquer
aplicativo mostraria o To-Do — e `⇧` com uma letra é a mesma coisa com maiúscula.

O frontend checa para poder dizer o que falta sem ir e voltar do backend; o backend
checa porque é ele que grava. Mesma relação que o `maxLength` do campo tem com o
limite de 200 caracteres do Adendo 1.

**`⌘` é aceito, e isto relaxa o Adendo 2.** A proibição continua escrita onde ela
nasceu: no argumento do **padrão**, e o teste que a prende passou a falar do padrão.
Uma combinação com `⌘` escolhida pelo usuário rouba do navegador em foco a tecla
equivalente — e a tela diz isso na hora, em vez de recusar. Quem decide o que vale
mais naquela máquina é ele.

## Comandos IPC novos

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `get_shortcut` | — | `GlobalShortcut` | `string` |
| `set_shortcut` | `{ accelerator: string }` | `GlobalShortcut` (o estado novo) | `string` se a combinação é inválida, não tem modificador, ou o sistema recusou o registro |
| `pause_shortcut` | `{ paused: boolean }` | `GlobalShortcut` (o estado depois) | — (nunca falha para cima) |

```ts
type GlobalShortcut = {
  accelerator: string;         // canônico: "control+alt+KeyT"
  label: string;               // para os olhos: "⌃⌥T" no Mac, "Ctrl+Alt+T" fora
  default_accelerator: string; // o padrão de fábrica
  active: boolean;             // o sistema aceitou o registro
  remembered: boolean;         // a escolha chegou ao disco
};
```

**A ordem de `set_shortcut` é registrar o novo e só depois soltar o antigo.** Se o
sistema recusar a combinação nova, o comando devolve erro e **o atalho anterior
continua registrado e funcionando** — soltar primeiro deixaria o usuário sem atalho
nenhum como preço de uma tentativa. A mensagem na tela diz o que continua valendo, e
não só o que falhou.

**`remembered: false` é o caso sutil**, e existe pela mesma razão que
`error.tabRemember`: o atalho vale nesta execução e a próxima abertura volta à
combinação anterior. Dizer "pronto" quando só metade valeu é falha silenciosa.

## O defeito da primeira versão: a captura escutava no elemento

**Relato do usuário: "não reconhece o que estou apertando."** O capturador era um
`button` com `onKeyDown`, o que amarra a captura ao foco de teclado — e **no WebKit do
macOS um clique num `button` não dá foco a ele** (é o motivo de existir o "acesso
completo por teclado" nas preferências do sistema). O painel abria, dizia "aperte as
teclas" e não via nenhuma: elas iam para o campo de nova tarefa, que continua montado
atrás do painel.

**A captura passou a escutar na janela, em fase de captura.** O painel vê a tecla antes
de qualquer campo, de qualquer lugar da interface, sem depender de foco nenhum — e isso
tira também o clique que era cobrado antes de apertar a combinação: com o painel aberto,
o primeiro modificador apertado já começa a captura. O anel de foco no capturador
continua sendo pedido no clique, mas só como indicador de onde o painel está ouvindo.

**Tecla sem modificador continua passando.** Só modificador (ou combinação com
`⌃`/`⌥`/`⌘`) começa a captura, então digitar letras com o painel aberto segue chegando
ao campo. O preço assumido é que um `⌘A` com o painel aberto vira escolha de atalho em
vez de "selecionar tudo" — o painel existe para pegar teclas, e sai com um `Escape`.

**A leitura do atalho não pode derrubar a lista, nem travar a engrenagem.** O
`get_shortcut` da carga inicial tem `catch` próprio: ele é a menos importante das quatro
leituras, e uma falha nele viraria "não foi possível carregar suas tarefas" com as
tarefas intactas no disco. Em troca, abrir o painel é a **segunda chance** da leitura —
sem isso, uma falha de IPC na abertura deixaria a engrenagem clicando sem fazer nada
pelo resto da execução, que é o defeito que ninguém reporta como defeito.

## `pause_shortcut` — o atalho engole as próprias teclas

**Um atalho global é consumido pelo sistema antes de chegar à webview.** Com `⌃⌥T`
registrado, apertar `⌃⌥T` no capturador **esconde a janela** em vez de escolher a
combinação — e reconfirmar a tecla que já vale é justamente o gesto de quem quer
testá-la. Sem suspender, a única combinação que o painel não conseguiria capturar
seria a que ele existe para mostrar.

Então o registro sai da mão do sistema enquanto o capturador escuta, e volta quando
ele para. Três regras que isso impõe:

- **A devolução vive na limpeza do efeito, não num handler.** Ela precisa acontecer em
  todo caminho de saída da captura, inclusive nos que ainda não existem: salvar,
  `Escape`, clicar fora, fechar o painel, a janela perder o foco, desmontar. Um
  caminho que esquecesse de devolver deixaria o usuário sem atalho até reiniciar o
  app — a pior falha possível nesta tela.
- **A janela perder o foco encerra a captura.** Senão o atalho ficaria suspenso com a
  janela escondida, que é o único estado em que a pessoa mais precisa dele. Durante a
  suspensão, o ícone da bandeja é a via de volta — o papel que ele tem desde o Adendo 2.
- **Suspenso não é "não está valendo".** São dois estados diferentes no backend:
  `active` continua `true` durante a suspensão, senão o aviso de "outro aplicativo
  tomou a combinação" apareceria por dois segundos a cada captura, dizendo uma coisa
  que não é verdade. Trocar a combinação encerra a suspensão junto — a nova já foi
  registrada, e devolver duas vezes o mesmo registro é o erro que a tela leria como
  combinação tomada.

**`active: false` é a falha da abertura, que antes só ia para o `stderr`.** A
combinação gravada pode ter sido tomada por outro aplicativo desde a última execução;
o app continua subindo (Adendo 2 não muda), mas agora a janela sabe e diz — uma tela
que ensina uma tecla morta é a pior versão deste app.

## O rótulo para os olhos nasce só no backend

Antes havia duas escritas da mesma frase: `ATALHO_VISIVEL` no Rust, para o tray, e
`TOGGLE_SHORTCUT` no TypeScript, para a janela. Eram duas constantes que alguém tinha
que lembrar de trocar juntas — e com a combinação virando dado, elas divergiriam no
primeiro atalho que não fosse o padrão: o menu do tray anunciaria uma tecla e a janela
outra.

Agora o backend descreve (`label`) e o frontend mostra o que recebeu. O `label` segue
a convenção do sistema: símbolos na ordem da Apple (`⌃⌥⇧⌘`) no macOS, palavras fora
dele — o que o Adendo 6 já estabeleceu, agora num lugar só.

**O item do menu do tray é reescrito a cada troca.** O handle do `MenuItem` fica no
estado do app: sem ele, o menu continuaria anunciando a tecla que valia quando o
ícone nasceu.

## Frontend — o painel

**Ocupa o lugar da lista, e não uma camada por cima dela.** O `DESIGN.md` não tem
modal, popover nem sombra interna, e uma janela de 360x480 não tem espaço para uma
segunda superfície flutuando dentro da primeira. O painel entra onde a lista estava,
como os dois estados vazios já entram: mesma área elástica, mesma animação de
chegada, zero altura permanente gasta.

- **Entrada:** engrenagem no cabeçalho, ao lado do botão de esconder — é o mesmo
  assunto, as duas teclas que fazem a janela ir e voltar. `aria-expanded`, porque é
  alternador de vista.
- **A captura é a interface.** Não há campo onde escrever "Ctrl+Alt+T" nem menus de
  modificador: o gesto é apertar a combinação que se quer. É o único gesto que não
  exige aprendizado, e o único que prova na hora que a tecla existe naquele teclado.
- **Prévia dos modificadores.** Enquanto a tecla principal não chega, o campo mostra
  o que já está apertado (`⌃⌥`). Sem isso, ele fica parado dizendo "aperte as teclas"
  enquanto a pessoa já está apertando.
- **Toda resposta é no painel**, e não na faixa de aviso lá em cima: as quatro
  respostas possíveis (aceita, já tomada, sem modificador, não será lembrada) são
  frases embaixo do campo, onde a pessoa está olhando.
- **O painel é a camada de fora do Escape:** com ele aberto, `Escape` fecha o painel
  e não a janela. As teclas de aba (`⌘T`, `⌘1`–`⌘9`, `Ctrl+Tab`) ficam desligadas
  enquanto ele está aberto, e a captura para a propagação do evento — `⌘T` não pode
  criar uma aba enquanto a pessoa está dizendo que quer usar `⌘T`.
- **O foco de janela não rouba o capturador:** o `onFocusChanged` que devolve o cursor
  ao campo de nova tarefa (Adendo 4) para de agir com o painel aberto, senão voltar ao
  app cancelaria a combinação sendo apertada.

Chaves novas no dicionário: `shortcut.*` (14, nas duas línguas). A regra da combinação
tem duas frases — `shortcut.needsModifierMac` e `...Other` — pela mesma decisão de
`tray.place*`: "⌃, ⌥ ou ⌘" numa tela de Windows não nomeia tecla nenhuma.

## Definição de pronto (adicional)

- `npm run build` passa sem erros; `cargo check` e `cargo test` continuam limpos.
- Trocar o atalho vale **na hora**, sem reiniciar o app, e o menu do tray passa a
  anunciar a combinação nova.
- A escolha atravessa o fechamento do app; um `atalho.json` ilegível cai no padrão.
- Uma combinação recusada pelo sistema **não** deixa o app sem atalho: o anterior
  continua valendo, e a tela diz qual é.
- Sair da captura por qualquer caminho devolve o atalho ao sistema. Nenhuma sequência
  de abrir painel, apertar teclas e desistir deixa o app sem atalho registrado.
- A combinação que já está valendo pode ser reconfirmada no capturador sem que a
  janela se esconda no meio do gesto.
- Nenhuma frase da interface anuncia uma combinação diferente da que está registrada
  — inclusive o menu do tray, inclusive depois de trocar.

---

# Adendo 10 — atualização pelo próprio app (2026-08-21)

Pedido do usuário: "como posso fazer um sistema de atualização interno no meu app,
não quero que o usuário precise baixar tudo do zero e instalar."

Até aqui atualizar era um processo manual de seis passos: abrir o navegador, achar a
release, escolher o arquivo da arquitetura certa, baixar, arrastar para
`/Applications`, repetir o `xattr`. Seis passos por versão, num app cuja tese é que
anotar uma tarefa não deve custar trocar de aplicativo.

**O que este adendo NÃO faz é entregar patch diferencial.** O pacote baixado é o
bundle inteiro da versão nova, e não a diferença entre ela e a instalada. O que
desaparece do caminho do usuário não é o download — são os outros cinco passos.
Delta de verdade exigiria servidor próprio e um formato de patch; para um bundle de
poucos megabytes, o download completo termina antes de a decisão valer a pena.

## Nenhuma verificação acontece sozinha

A consulta é a **única requisição de rede do app**, e ela sai de um clique explícito
no painel da engrenagem. Não há checagem na abertura, não há temporizador, não há
segundo plano.

Isto é requisito, e não preferência de implementação. O PRODUCT.md promete um app sem
conta, sem nuvem e sem telemetria, e a diferença entre "não coletamos nada" e "nada
sai desta máquina" é justamente a existência de uma requisição que o usuário não
pediu. A promessa passa a ser **mantida por construção**: sem gesto, não há pacote
saindo daqui nem chegando.

É também por isso que `update.explain` diz isso na tela. Uma garantia que só existe no
README é uma garantia que o usuário não pode conferir de onde ele está.

## A assinatura é o que torna isto seguro

O `plugins.updater.pubkey` do `tauri.conf.json` é a metade pública de um par minisign,
e o plugin recusa qualquer pacote que não tenha sido assinado com a metade privada
(dois secrets do repositório, usados pelo workflow de release).

O endpoint é HTTPS, mas é a **assinatura** — e não o TLS — que decide o que vira
`/Applications/NoCom.app`. Sem ela, um `latest.json` servido por um intermediário
seria execução remota de código com privilégio de usuário.

Consequência aceita: `bundle.createUpdaterArtifacts` fica ligado, então **um build sem
as chaves falha**. É de propósito. Publicar uma release sem os `.sig` deixaria quem já
instalou sem caminho de atualização, e um build vermelho é um jeito melhor de
descobrir isso do que um usuário reportando meses depois.

## Comandos IPC novos

- `check_update() -> Result<Option<Disponivel>, String>` — pergunta ao endpoint.
  `None` é a resposta boa e comum: o app já está na última. O `Disponivel` leva só
  `version` — as notas da release ficaram de fora porque o corpo é escrito pelo
  workflow e é o mesmo em toda versão.
- `install_update() -> Result<(), String>` — baixa a versão **já verificada**, valida
  a assinatura, substitui o app e reinicia.

`Disponivel` é espelhado em `lib/todos.ts` como `Update`. A versão instalada não é
comando: vem do `getVersion()` do `@tauri-apps/api/app`, coberto pelo `core:default`
que a capability da janela já concede. Um comando próprio seria a terceira cópia do
mesmo número.

## `install_update` instala o que o painel anunciou

O resultado da verificação fica guardado no backend (`atualizacao::Pendente`), e a
instalação **consome** esse resultado em vez de consultar o endpoint de novo.

A razão é o Princípio 5. O painel escreve "a 0.3.0 já está disponível" e oferece um
botão; se a instalação refizesse a consulta, uma release publicada entre os dois
cliques faria o app instalar algo que a tela não nomeou. Improvável, e ainda assim é
exatamente a classe de divergência que este contrato não deixa passar em silêncio.

Consequência: uma instalação que falha esvazia o guardado, e o gesto seguinte volta a
ser **verificar**, não tentar de novo. O painel acompanha isso — o botão volta a
dizer "Verificar se há versão nova", porque insistir em "Atualizar" receberia
"nenhuma atualização verificada nesta sessão".

## Não existe estado de sucesso na interface

No caminho bom, `install_update` **não responde**: o processo é trocado dentro da
chamada (`AppHandle::restart()`; no Windows quem encerra o app é o instalador), e a
Promise do lado do JS nunca resolve. O que o usuário vê é a janela sumir e voltar já
na versão nova.

O painel só tem, portanto, três coisas a desenhar: a versão instalada, a espera, e a
falha. Um estado de "atualizado com sucesso" seria código que nunca roda.

Falha, quando vem, **não deixa meio app instalado**: o pacote é baixado inteiro e a
assinatura conferida antes de qualquer escrita no lugar do app. É o que autoriza
`error.updateInstall` a dizer "o app continua na {version}, intacto".

## Onde isto vive na interface

Dentro do painel da engrenagem, embaixo do atalho, separado por uma linha. Não ganha
vista própria nem indicador permanente: a Regra do Custo de Altura vale aqui como em
todo o resto, e uma janela de 360x480 não gasta altura de tarefa para mostrar um
número de versão que ninguém precisa ver enquanto trabalha. O painel já era o único
lugar do app onde se olha quando a pergunta é sobre o app em vez de sobre a lista.

**O rótulo da engrenagem passa a nomear as duas coisas atrás dela** — de "Trocar o
atalho" para "Atalho e versão". Para quem usa leitor de tela, aquele rótulo é a única
descrição que existe do painel, e um botão que promete um assunto e abre dois é a
mesma classe de defeito que o `window.hide` corrigiu no Adendo 7. Continua sem
"preferências" e sem "opções": vocabulário de painel de controle para dois gestos
concretos seria a troca contrária.

O rodapé (`shortcut.done`) passa a ser do painel inteiro e fica sozinho na última
linha; "Restaurar padrão" sobe para a seção do atalho, que é o que ele restaura.

## Limites de plataforma, ditos e não escondidos

- **Linux: só AppImage.** `.deb` e `.rpm` não têm caminho de atualização pelo app, e
  a verificação neles falha na leitura do `latest.json`. Cai no mesmo
  `error.updateCheck` de "sem rede", porque a consequência é a mesma — nada mudou.
- **Windows: pelo `-setup.exe`, e nunca pelo `.msi`.** É o único sistema onde a
  instalação não é uma troca de arquivos: o plugin dispara o instalador e chama
  `exit(0)` na hora, porque um processo vivo não pode ser sobrescrito. Quem traz o app
  de volta é o instalador. Duas consequências que são requisito, não detalhe:
  - `updaterJsonPreferNsis: true` no workflow. O padrão da action é `false`, e com
    `targets: "all"` os dois bundles existem — sem a linha, o `latest.json` aponta
    para o MSI, que instala via `msiexec` com elevação. Seria um UAC por atualização,
    e nenhuma atualização possível para quem não administra a máquina. O NSIS em modo
    `currentUser` (o padrão do bundler) não pede elevação.
  - O `install_mode` do updater fica no padrão `passive`: barra de progresso e
    reinício automático (`/P /R`). `quiet` esconderia a janela do instalador, e um app
    que desaparece sem nada na tela por alguns segundos é indistinguível de um app que
    travou.
- **Homebrew:** atualizar de dentro do app deixa o cask desatualizado até o próximo
  `brew upgrade --cask nocom`, que reinstala a mesma versão. Nada quebra; as tarefas
  não estão em `/Applications`.
- **O workflow de release passa a ser serial** (`max-parallel: 1`). Os quatro jobs
  fazem merge da própria plataforma no mesmo `latest.json`; em paralelo, dois que leem
  a versão antiga do arquivo apagam a entrada um do outro, e o sintoma é uma
  plataforma que nunca acha atualização.

Chaves novas no dicionário: `update.*` (8) e `error.update*` (2), nas duas línguas.

## Definição de pronto (adicional)

- `npm run build` passa sem erros; `cargo check` e `cargo test` continuam limpos.
- O app **não faz requisição nenhuma** até o botão de verificar ser clicado.
- O painel nomeia a versão que o botão vai instalar, e instala essa.
- Verificar com o app já na última versão diz isso, e não fica em silêncio.
- Falha de verificação e falha de instalação são frases distintas, e as duas dizem o
  que aconteceu com o app — nas duas, nada.
- Uma instalação que falha devolve o painel ao gesto de verificar, e não a um botão
  de instalar que o backend recusaria.
- Fechar o painel no meio de uma verificação não escreve estado em componente
  desmontado.
- O rótulo da engrenagem descreve o painel inteiro, inclusive para leitor de tela.

---

# Adendo 11 — a data escrita no título (2026-08-21)

Ninguém pediu um campo de data, e ele não vai existir: a janela tem 360x480, e um
segundo campo permanente ao lado do de nova tarefa custaria altura que pertence à
lista (Regra do Custo de Altura). O que existe é o hábito de quem escreve tarefa
em papel — "pagar boleto 20/08" — e este adendo lê o que já estava escrito.

**Duas perguntas, e só elas: onde estão as datas deste título, e alguma delas é
hoje?** Toda data encontrada ganha uma pílula cinza; a de hoje ganha uma pílula
vermelha pastel. Uma data no fim do título é levada para a **direita da linha**,
numa coluna.

Não há campo de data, não há ordenação por data, não há prazo, não há vencido nem
atrasado. O escopo é estreito de propósito, e o estreitamento é o que paga a
feature: sem a noção de prazo não há vencimento a calcular, sem vencimento não há
estado a persistir, e sem estado persistido nada aqui pode corromper um
`todos.json`.

**A primeira versão só marcava hoje** e deixava toda outra data passar em branco.
Isso foi trocado por pedido direto do usuário: a data devia ser sempre
identificada, sempre destacada em cinza, sempre à direita, e vermelha no dia. As
seções abaixo dizem o que cada metade da troca custou.

## Isto não é prazo, e a linha é esta

O PRODUCT.md e o README dizem que o app **não tem prazos**, e continuam certos. A
distinção não é retórica, e ela é o teste de qualquer trabalho futuro nesta área:

- **O app lê** uma data que você escreveu, no meio do texto que você escreveu, e
  diz "é hoje" no dia em que for.
- **O app não gerencia** vencimento: não ordena por data, não avisa quando passa,
  não pinta de vermelho no dia seguinte, não tem campo "para quando", e não sabe a
  diferença entre uma tarefa com data e uma sem.

A prova de que a segunda metade é verdade é estrutural, e não uma promessa: a data
**não existe no modelo de dados**. Não há campo novo em `Todo`, não há comando
novo que a receba, não há nada em disco. O que existe é uma leitura do `title`
feita na renderização e descartada no mesmo quadro. Um "atrasado" exigiria guardar
a data ou reinterpretá-la todo dia contra um calendário — os dois entram no
contrato antes do código, e nenhum dos dois é este adendo.

Consequência que confirma a linha: uma tarefa escrita hoje com `21/08` simplesmente
**volta ao cinza amanhã**, e nada mais acontece. Não vira pendência, não sobe na
lista, não ganha aviso.

**A linha ficou mais fina com esta versão, e vale dizer em voz alta.** Uma coluna
de datas alinhada à direita, com o dia de hoje em vermelho, é visualmente muito
próxima de uma coluna de prazos — e vermelho é, em quase todo app de tarefas, a cor
de *atrasado*. As duas diferenças que sustentam o não-objetivo são exatamente estas,
e nenhuma delas é cosmética:

1. **A cor marca coincidência, não urgência.** Vermelho quer dizer "a data que você
   escreveu é a de hoje", e ontem não é vermelho — é cinza, igual a amanhã e igual a
   outubro. Um app de prazo pinta o passado, não o presente.
2. **Nada é derivado além da igualdade.** Não há "faltam 3 dias", não há ordenação,
   não há contagem. A única operação sobre a data é comparar com hoje.

O teste para trabalho futuro é o mesmo, e agora é mais fácil de errar: **se uma data
passada começar a parecer diferente de uma futura, o app virou gerenciador de prazo**
— e isso volta ao PRODUCT.md antes de voltar ao código.

## O formato aceito

`dia/mês`, com o ano opcional: `20/08`, `20/08/26`, `20/08/2026`.

- **Um ou dois dígitos em cada campo.** `6/9` vale o mesmo que `06/09`, e as
  formas misturadas (`6/09`, `06/9`) também. Exigir dois dígitos faria o destaque
  funcionar para umas pessoas e não para outras, sem nada na tela explicando por
  quê.
- **Ano de dois ou de quatro dígitos.** `26` é 2026: o século é assumido, não
  adivinhado, porque uma lista de tarefas fala de dias por vir e de dias que
  acabaram de passar, nunca de 1926. Sem ano, a data é a **ocorrência mais
  próxima** de hoje — ver o Adendo 18, que moveu esta regra.
- **Só a barra.** `20-08` também é data para muita gente, mas `20-08` também é
  intervalo, placar e código de peça; a barra é a única forma que quase não tem
  segundo significado. `20.08` fica de fora pela mesma razão, agravada por ser
  também o fim de uma frase.
- **Ordem ISO não é reconhecida.** `2026/08/20` não casa, e é decisão: a forma que
  este módulo lê é a que se escreve à mão numa lista, e ninguém anota "pagar
  boleto 2026/08/20".

Duas guardas cercam a data para que ela não seja pedaço de outra coisa. Em
`1/2/3/4` **não há data nenhuma** (a guarda da direita recusa o que sobraria), e
em `20/08/2026` a captura é a data inteira, com ano, e **não** `20/08` seguido de
resto. `1220/08` também não é data: o número maior à esquerda desqualifica.

**O preço aceito subiu, e é o principal custo desta versão.** Aceitar um dígito faz
`3/4` em "beber 3/4 de litro" ser lido como data. Antes o preço era cobrado **num
dia por ano** — o destaque só acendia em 3 de abril. Agora que toda data é marcada,
a pílula é **permanente**, e junto dela vêm "capítulo 5/7", "1/2 litro" e placar
"3/1".

Foi decisão explícita, com as alternativas na mesa: exigir dois dígitos mataria as
frações e também o `6/9`, que é forma legítima e diária; validar calendário não
ajuda, porque `3/4` é um 3 de abril perfeitamente válido. O que limita o dano é a
extração conservadora — uma fração no meio de uma frase fica **inline**, com o texto
intacto, e não é promovida à coluna da direita. "beber 3/4 de litro" continua legível
palavra por palavra; só "beber 3/4" ganha badge.

## A ordem de dia e mês **não pode ser lida na webview**

`20/08` é 20 de agosto ou 20 do mês 20? A primeira versão perguntou ao `Intl` com
o `navigator.language`, e estava errada. Duas medições nesta máquina, forçando
idioma e região por argumento de processo, explicam por quê — e as duas são a razão
de existir `src-tauri/src/formato.rs`:

**1. `navigator.language` é o idioma da interface, não a região.**

| macOS: idioma / região | `navigator.language` | ordem lida | o que a pessoa digita |
|---|---|---|---|
| pt-BR / Brasil | `pt-BR` | dia-primeiro | `20/08` — certo |
| **en / Brasil** | `en-US` | mês-primeiro | `20/08` — **errado** |
| **pt-BR / EUA** | `pt-BR` | dia-primeiro | `08/20` — **errado** |

A webview responde a preferência de **idioma** (`AppleLanguages`), resolvida para
uma região padrão, e nunca a configuração de **formato regional** (`AppleLocale`).
Não é um caso de borda exótico: é todo mundo que roda o sistema numa língua e mora
em outro lugar.

**2. Nem entregando a etiqueta certa o `Intl` resolveria.** Ele escolhe a ordem
pela **língua** e ignora a região — `Intl.DateTimeFormat("en-BR")` devolve
mês-primeiro. A extensão `-u-rg-brzzzz`, que existe no BCP-47 justamente para
dizer "inglês com os formatos do Brasil", é ignorada pelo motor. Medido nos dois:
`en-u-rg-gbzzzz` devolve mês-primeiro, quando o Reino Unido escreve o dia na
frente.

O que sobra é perguntar ao sistema operacional o **padrão de data curta que ele
mesmo usa** e ler a ordem dali. É código nativo em toda plataforma:

| Sistema | O que é lido | Exemplo |
|---|---|---|
| macOS | `CFDateFormatter` de estilo curto sobre `CFLocaleCopyCurrent` | `dd/MM/y`, `M/d/yy` |
| Windows | `LOCALE_SSHORTDATE` do locale do **usuário** (o "Formato regional", separado do idioma de exibição) | `dd/MM/yyyy` |
| Linux | `nl_langinfo(D_FMT)` depois de `setlocale(LC_TIME, "")` | `%d/%m/%Y` |

**É o mesmo argumento do Adendo 6, aplicado a outra pergunta.** Ali `idioma.rs`
passou a ler o sistema porque o tray é desenhado antes de a webview existir; aqui
`formato.rs` lê porque a webview **nunca** teve a informação. Nos dois casos a
leitura é do Rust e o que atravessa a fronteira é a decisão, já tomada.

**Duas gramáticas, e trocá-las é o erro a não cometer.** macOS e Windows devolvem
padrão do ICU/CLDR, onde a letra é o campo e o que está entre apóstrofos é
literal. O Linux devolve padrão do `strftime`, onde o campo é o `%` mais a letra e
as letras soltas são texto. Ler `%d de %m` com a gramática do ICU acharia o `d` de
"de" antes do mês. Só a ordem relativa de dia e mês importa: o japonês escreve
`y/MM/dd`, e entre os dois campos que lemos o mês vem primeiro — que é a resposta
certa para quem digita `08/20`.

**O fallback de toda falha de leitura é dia-primeiro**, e a escolha é assimétrica
de propósito. Sob dia-primeiro, um `08/20` procura o mês 20 e nunca casa: a pessoa
fica sem destaque, que é o estado de qualquer tarefa sem data. Sob mês-primeiro,
um `12/05` casaria no dia errado. **Errar para o lado que cala é melhor que errar
para o lado que afirma** — é o Princípio 5 na escala desta feature.

## Comando IPC novo

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `date_day_first` | — | `boolean` | — |

**Não falha, e é decisão.** Uma leitura que não dá certo cai em dia-primeiro no
próprio backend. Não há erro a mostrar porque não há nada a contar: nenhum dado do
usuário foi tocado, e não existe gesto dele para tentar de novo. A regra de que
mensagem de erro diz o que falhou **e** o que aconteceu com os dados não tem o que
dizer aqui, e uma faixa vermelha sobre um destaque que não acendeu seria pior que
o silêncio.

Chamado **uma vez, na abertura**, junto das abas, da aba ativa, do resgate e do
atalho, com o mesmo `catch` local: a ordem de dia e mês é a menos importante das
cinco leituras, e uma falha nela não pode derrubar as três que trazem a lista do
usuário para a tela. O frontend começa com dia-primeiro e corrige quando a
resposta chega — nunca espera por ela para desenhar a lista, porque o ciclo do
produto é `⌃⌥T → digitar → Enter → ⌃⌥T` e um quadro de espera no caminho de abrir
a janela é latência com outro nome.

Resolvido uma vez por execução nos dois lados (`OnceLock` no Rust, estado na
janela): ninguém troca a região do sistema com o app aberto, e isso é a mesma
aposta que `idioma::atual()` já faz.

## Nenhuma data é validada — e o argumento que dava isso de graça morreu

Enquanto a pergunta era só "é hoje?", não validar saía de graça: **`31/02` nunca é
igual a hoje**, em nenhum dia do ano, então o calendário podia não existir e nada
aparecia na tela. O mês de 30 dias e o ano bissexto ficavam de fora sem custar um
caso de uso.

**Com toda data destacada, esse argumento acabou.** `31/02` e `00/00` passam a ganhar
pílula cinza — o app agora afirma, na tela, que aquilo é uma data. Não validar deixou
de ser consequência e passou a ser **escolha**, e ela foi feita: o custo de carregar
um calendário para desmentir quem digitou é maior que o de mostrar uma pílula em cima
de uma data impossível. Quem escreve `31/02` numa lista de tarefas provavelmente
errou o dedo, e o app não é o lugar de corrigir isso — ele não corrige ortografia
tampouco.

O que a decisão **não** faz é afetar a cor: `31/02` nunca fica vermelho, porque
nunca é igual a hoje. O erro possível é sempre o mais barato dos dois.

Se um dia isto for reaberto, o teste é o de sempre: validar precisa tirar mais atrito
do que acrescenta. Um `29/02/2027` marcado como data incomoda menos que um `29/02`
legítimo recusado num ano bissexto por um cálculo errado.

## A data vai para a direita, e a extração é conservadora

Uma data no fim do título sai do texto e é desenhada numa **coluna à direita da
linha**, entre o título e o `×`. O texto fica à esquerda, a data alinhada com as
datas das outras linhas.

**Três condições, todas necessárias:** o título tem *exatamente uma* data, ela
termina no *fim* do texto, e *sobra texto* antes dela. Cada uma paga por si:

- **Exatamente uma.** "de 19/10 a 25/10" tem duas, e levar a última para a direita
  deixaria "de 19/10 a" pendurado — o app teria reescrito a frase da pessoa para
  dizer menos do que ela dizia. Qualquer regra mais esperta precisaria entender
  português, e este módulo lê caracteres.
- **No fim.** "reunião 19/10 com o time" viraria "reunião com o time" com um 19/10
  do outro lado: a data sai de onde qualificava algo e o texto fica com um buraco
  que ninguém escreveu.
- **Sobra texto.** Um título que é só "21/08" ficaria com a esquerda vazia e um badge
  solto na direita — uma linha que parece não ter conteúdo.

**O que não é extraído não é perdido:** continua inline, no lugar exato onde estava,
com a mesma pílula. A diferença entre **mover** e **apagar** é o que garante que o
texto da linha é sempre o mesmo texto que o editor inline abre no duplo clique — se
os dois divergissem, renomear mostraria uma tarefa que a lista não mostra.

Requisitos de layout que não são estéticos:

- A data **não empurra nada no hover**. O `×` já ocupa largura fixa em repouso e só
  troca de opacidade, então a coluna da data é estável — a Regra do Movimento que se
  Paga proíbe layout que se mexe quando o mouse chega.
- Quem cede largura é o **título** (`min-w-0 flex-1`, que já trunca em duas linhas), e
  nunca a data (`shrink-0`, `whitespace-nowrap`): uma data pela metade não é uma data.
- `tabular-nums`, porque agora números se empilham numa coluna e dígitos de larguras
  diferentes desalinham as barras.

## As duas cores da pílula

**Toda data ganha pílula; só a de hoje muda de cor.**

| Estado | Fundo | Significado |
|---|---|---|
| Qualquer data | `foreground/10` (croma `0`) | "aqui tem uma data" |
| Data de hoje | `today` (vermelho pastel, croma `0.045`) | "e ela é hoje" |

Isto **reabre a Regra do Pigmento Único**, que dizia "cor reporta falha, e nada mais".
O app passa a ter dois valores cromáticos, e eles são a **mesma matiz em intensidades
distantes**: o erro em croma `0.245`, hoje em `0.045` — 5,4x menos. A troca está
registrada no DESIGN.md com o argumento inteiro; o resumo é que "é hoje" passou o
mesmo teste que o erro passou (informação passageira, não-decorativa, sem um segundo
jeito de ser dita — cinza já significa "aqui tem uma data"), e que uma pílula pastel
de 40px dentro de uma linha não se confunde com texto saturado numa faixa de largura
inteira.

Dois requisitos que vêm com a cor, e nenhum é opcional:

- **A cor nunca é o único sinal.** A pílula está lá em cinza de todo modo, com o mesmo
  peso 500. Quem não distingue vermelho de cinza continua vendo a data destacada e
  perde apenas o "é hoje", que o leitor de tela recebe por escrito (`task.today`).
  Informação que só existe em cor é falha de acessibilidade, e o Adendo 7 é o piso.
- **Contraste medido, não estimado** (Adendo 7). Texto sobre a pílula: 6.64:1 no claro,
  7.09:1 no escuro. A pílula contra o cartão: 1.27:1 e 1.90:1 — nos dois casos acima
  da pílula cinza (1.10 e 1.05), porque hoje precisa ser **mais** presente que uma data
  qualquer, nunca menos. Os números e as razões estão em `index.css`, junto dos tokens.

## Tarefa concluída não destaca

Pela Regra do Desbotamento, concluída é estado com menos contraste. Uma pílula acesa
dentro de uma linha riscada diria as duas coisas opostas na mesma linha, e a data de
algo que já foi feito não é mais informação — é história. A linha concluída não chega
nem a ser varrida.

**E não extrai.** Marcar uma tarefa devolveria a data ao texto no mesmo instante em
que o título desbota e a linha viaja para o fim da lista — o texto mudaria de forma
debaixo do olho de quem acabou de clicar. A Regra da Batida em Três Tempos existe para
não empilhar consequências nesse gesto, e uma quarta não entra.

## A meia-noite vira sozinha

Este app **não é uma página que alguém abre e fecha**: ele mora na bandeja e fica
semanas com o mesmo processo de pé. Sem virada, a data destacada seria a de quando
a janela abriu, e depois da meia-noite o destaque passaria a **afirmar que ontem é
hoje**. Um destaque errado é pior que nenhum: nenhum não diz nada, errado diz uma
mentira.

Dois despertadores, pela mesma razão pela qual o app tem duas vias de volta:

1. **Um timer até a meia-noite**, reagendado a cada virada — nunca um intervalo
   fixo, que acumularia deriva. Com um segundo de folga, porque um `setTimeout`
   pode ser servido alguns milissegundos **antes** do instante pedido, recalcular
   o mesmo dia e reagendar para zero.
2. **O foco da janela.** A máquina que dorme com o app aberto suspende o timer
   junto, e ele é servido atrasado no retorno. O gesto de trazer a janela de volta
   é a chance de o dia já estar certo quando a lista aparece.

O dia é uma **string** (`2026-08-21`), e não um `Date`: a comparação com o que foi
digitado vira igualdade de texto — sem fuso, sem hora — e o valor atravessa o
`memo` da linha como primitivo. Dois `Date` do mesmo dia são props diferentes e
re-renderizariam a lista inteira. Um só `useToday` serve a lista toda, e não um
relógio por linha: relógios independentes dariam leituras diferentes na mesma tela
se a virada caísse no meio de um render.

## Os testes do frontend começam aqui

O backend tinha 124 testes e o frontend não tinha runner nenhum. Este adendo abre
um, e escolhe o que **não** acrescenta dependência: `node --test`, com o Node
apagando os tipos sozinho. O par natural do Vite seria o vitest, e ele não entrou
porque não precisou — `lib/dates.ts` não importa nada, nem alias, nem React, nem
DOM. O dia em que um teste precisar de DOM é o dia de reabrir a conversa.

    npm test        # node --test "src/**/*.test.ts"

A divisão de quem testa o quê segue a fronteira do IPC, e não a conveniência:

- **`formato.rs`** testa o que se faz com o padrão depois de recebê-lo — as duas
  gramáticas, o literal entre apóstrofos, o `%%`, os modificadores do POSIX, o ano
  na frente, o `D` que é dia do ano e não do mês. A leitura do sistema em si não
  tem teste de valor, porque o valor depende da máquina; o que ela tem é um teste
  de que não entra em pânico e devolve algo que o parser entende.
- **`dates.test.ts`** testa as três condições da extração, o fatiamento inline, as
  guardas da regex, o ano, as duas ordens, e as invariantes que fecham todas de uma
  vez: **os segmentos remontam exatamente o texto da esquerda**, **`rest` mais a data
  extraída cobrem o título** (só espaço em branco pode desaparecer), **nenhum segmento
  é vazio**, e **`rest` nunca é vazio quando houve extração**. A ordem entra por
  parâmetro, e há um teste que arranca o `navigator` do global e confirma que o módulo
  continua respondendo o mesmo — é o que impede a volta do defeito que abriu esta
  seção.

  A invariante de reconstrução é a mais importante desta versão: mover a data é a
  única operação do módulo que **muda o texto que a pessoa vê**, e um erro de índice
  ali apagaria um pedaço do título sem quebrar nada.

## Definição de pronto (adicional)

- `npm run build`, `npm test`, `cargo check` e `cargo test` passam limpos.
- **Toda** data escrita num título aparece com pílula cinza, em qualquer dia.
- A data de hoje aparece com pílula vermelha pastel, e volta ao cinza amanhã sozinha.
- Uma data passada é visualmente **idêntica** a uma futura. Se as duas se distinguirem,
  o não-objetivo "sem prazos" foi rompido.
- Data única no fim do título vai para a coluna da direita; data no meio da frase, ou
  duas datas no mesmo título, ficam inline com o texto intacto.
- **Nenhum caractere do título desaparece.** O texto da linha mais a data extraída
  remontam o que foi digitado, e o editor inline abre exatamente o mesmo texto.
- A coluna da data não empurra nem desloca nada quando o mouse entra na linha.
- A cor não é o único sinal de "hoje": a pílula existe nos dois estados, e a palavra
  chega a leitor de tela.
- Contraste da pílula medido nos dois temas, e registrado junto dos tokens.
- **A ordem segue a região do sistema, e não o idioma da interface.** Um sistema
  com interface em português e formato regional dos Estados Unidos destaca `08/21`
  e não `21/08` — e o inverso também vale.
- Uma falha de leitura da ordem não mostra erro nenhum e não impede a lista de
  carregar; o app fica em dia-primeiro.
- `31/02` não é destacado em nenhum dia, e nenhum caminho valida calendário.
- Tarefa concluída não destaca data.
- Com o app aberto atravessando a meia-noite, o destaque muda de dia sozinho — por
  timer e ao devolver o foco à janela.
- Título sem data destacada renderiza exatamente o DOM que já renderizava, sem
  elemento a mais em volta do texto.
- Nada é gravado em disco por causa desta feature, e `Todo` continua com os quatro
  campos que sempre teve.
- A palavra "hoje" chega a leitor de tela junto do trecho, e não da linha inteira.

**O que não foi verificado, e como saberemos.** As leituras de Windows e de Linux
foram escritas a partir da documentação de cada plataforma e **não são compiladas
nesta máquina** — o `cfg` do macOS é o único que o `cargo check` daqui alcança. A
do macOS foi medida com o código que vai para produção, em cinco combinações de
idioma e região. O workflow de release compila os quatro alvos, então um erro de
compilação aparece lá; um erro de *valor* nas outras duas plataformas não aparece
em lugar nenhum até alguém digitar uma data. Um job de CI que rode `cargo check` e
`npm test` nos três sistemas a cada push fecharia a primeira metade — e ele passou
a existir com o Adendo 12 (`.github/workflows/ci.yml`); a metade de *valor* segue
aberta.

# Adendo 12 — a degradação por sistema deixa de ser silenciosa (2026-08-23)

Uma auditoria de usabilidade mediu o produto contra a promessa "fluida em todos os
sistemas" e encontrou a fratura onde o PRODUCT.md já apontava: **as decisões foram
raciocinadas em macOS, e no Linux os dois pilares quebram ao mesmo tempo.** O
atalho global não funciona em sessões Wayland (padrão em GNOME/Fedora/Ubuntu
modernos); o clique esquerdo da bandeja não é entregue via libappindicator (sobra
só o menu de contexto); em GNOME sem a extensão AppIndicator não há ícone nenhum; e
`skipTaskbar: true` removia a última rede de segurança. Um usuário de Fedora que
apertasse `Escape` confiando no que o estado vazio ensinou ficava com o app
inalcançável — o pior desfecho que este contrato conhece. Pior: `Ctrl+Alt+T`, o
padrão de fábrica, é o atalho canônico de "abrir terminal" em GNOME, KDE e Ubuntu,
então no Linux o estado vazio ensinava com peso 500 uma tecla garantidamente morta.

A resposta não é fingir a mesma forma nos três sistemas: é **degradar
explicitamente onde o sistema não sustenta a forma**, e a tela dizer a verdade
sobre o que está valendo.

## O que muda no Linux (e só nele)

- **A janela entra na barra de tarefas.** `skipTaskbar: false`, via
  `src-tauri/tauri.linux.conf.json` (o mecanismo de configuração por plataforma do
  Tauri v2 — o `tauri.conf.json` principal continua valendo para macOS e Windows).
  Onde nem o atalho nem a bandeja são garantidos, a taskbar é a única via de volta
  que o sistema sempre oferece. O custo assumido: a janela aparece no alternador
  de janelas do Linux, o que "sempre visível por cima" já tornava meio verdade.
- **O padrão de fábrica vira `Ctrl+Alt+Space`.** O argumento de eliminação do
  Adendo 2 continua sendo o método; o que muda é o resultado dele por plataforma,
  porque a lista de teclas ocupadas é outra: `Ctrl+Alt+T` abre terminal em
  GNOME/KDE/Ubuntu há mais de uma década. `Ctrl+Alt+Space` não é reservado por
  nenhum dos grandes ambientes. macOS (`⌃⌥T`) e Windows (`Ctrl+Alt+T`) não mudam.
  Os dois lados da fronteira acompanham: `PADRAO` em `atalho.rs` ganha `cfg` de
  Linux, e `DEFAULT_SHORTCUT_LABEL` em `lib/shortcut.ts` ganha o mesmo ramo.

## Segunda instância mostra a janela (os três sistemas)

Relançar o app pelo launcher/menu iniciar/Dock é o gesto de quem perdeu a janela.
Com o plugin `single-instance` (primeiro plugin do builder, como o plugin exige), a
segunda instância não sobe: ela manda a primeira mostrar e focar a janela. Não é
comando IPC novo — nada muda na tabela de comandos.

## A tela para de ensinar atalho morto

`Descricao.active` já atravessava o IPC e só o painel da engrenagem o lia. Passam a
consultá-lo, sem comando novo:

- **Os dois estados vazios.** Com `active: false`, a hierarquia inverte: a via
  ensinada em tinta e peso 500 passa a ser o ícone da bandeja, e a frase em névoa
  diz que a combinação está ocupada e aponta a engrenagem.
- **A faixa da primeira tarefa** ensina a bandeja em vez da tecla morta.
- **O rodapé em "Tudo em dia"** (ver abaixo) só anuncia o atalho quando ele vale.

## O limite de título passa a ser contado com a mesma régua nos dois lados

O backend conta `chars().count()` (pontos de código); o `maxLength` do input conta
unidades UTF-16 — um emoji vale 2, o campo parava antes do limite do contrato e o
contador "restam N" mentia por fator 2. O frontend passa a cortar em **200 pontos
de código**, no `onChange`, e o `maxLength` nativo sai dos dois campos. Colar texto
que passa do limite deixa de ser truncamento silencioso: a faixa de aviso diz que o
texto foi cortado (sem substituir um erro nem uma oferta de desfazer que estejam na
faixa). O limite em si não muda: 200 continua sendo 200, agora igual dos dois lados.

## Descobribilidade que sobrevive ao primeiro dia (só frontend)

- **O rodapé "Tudo em dia" ganha o atalho** ("Tudo em dia — ⌃⌥T esconde"): custo de
  altura zero numa região viva que já existia, e o único lugar permanente onde a
  combinação fica legível depois que a faixa de 6 segundos passou.
- **`⌘Z`/`Ctrl+Z` aciona o desfazer** enquanto a oferta está na faixa (fora de
  edição inline e do painel). O botão continua; a tecla é um segundo caminho.
- **O detalhe cru do erro sai do `title`**: a faixa de erro ganha um botão
  "Detalhes" (`aria-expanded`) que mostra a frase crua do backend no corpo da
  faixa. O `title` continua, mas deixa de ser o único canal — leitor de tela e
  teclado alcançam o caminho do arquivo resgatado.
- **`aria-keyshortcuts`** nos chips de aba (`Control+1`/`Meta+1`…) e no botão de
  nova aba: o `title` era o único canal dos atalhos de aba, e `title` é mouse-only.
- **`dir="auto"`** no título da tarefa, nos campos e no nome da aba: um título em
  árabe/hebraico renderiza na direção dele em vez de embaralhar com a pílula.

## A vista que troca vale também para o mouse (segunda rodada da auditoria)

A Regra da Vista que Troca desligava os atalhos de aba e punha o campo em `inert`
com o painel aberto — mas a faixa de abas continuava clicável pelo mouse: dava
para criar, fechar e renomear uma aba com a lista fora da tela, disparando undo e
aviso sobre conteúdo que ninguém estava vendo. A faixa agora fica `inert` junto
com o campo. Ela não é região de arrasto, então nada de mover a janela se perde.

## A captura de atalho precisa estar armada para salvar

Com o painel aberto, qualquer `modificador+tecla` salvava o atalho global na hora
— um `⌘C` de memória muscular rebindava a única configuração do app. Um combo que
fecha a **menos de 300ms** de uma captura armada pelo teclado é engolido: a
captura fica de pé, a prévia mostra os modificadores, e repetir a tecla (com o
modificador ainda seguro) salva. O clique no capturador continua salvando de
primeira — clicar é intenção explícita.

## A verificação de versão diz quando não há canal

`.deb` e `.rpm` não têm canal de atualização — o plugin só atua no AppImage, que
se anuncia pela variável de ambiente `APPIMAGE`. Sem ela, `check_update` rejeita
com a marca estável `sem-canal-de-atualizacao` (**é contrato**: o frontend a
reconhece pelo texto), e o painel mostra uma frase permanente em névoa — atualiza
pelo gerenciador de pacotes — com o botão desligado, em vez de um erro com cara
de rede que convida a tentar de novo para sempre.

## CI nos três sistemas

`.github/workflows/ci.yml` roda `npm test`, `npm run build`, `cargo check` e
`cargo test` em macOS, Ubuntu e Windows a cada push — é a metade da dívida dos
Adendos 11 e 12 que dava para fechar sem máquina real. Um erro de **compilação**
num `cfg` de Windows/Linux agora aparece num push, e não na release.

## Definição de pronto (adicional)

- `npm run build`, `npm test`, `cargo check` e `cargo test` passam limpos.
- No Linux, a janela aparece na barra de tarefas; nos outros dois, não.
- Relançar o app com a janela escondida mostra e foca a janela existente.
- Com `active: false`, nenhuma superfície ensina a combinação como se valesse:
  os dois estados vazios, a faixa da primeira tarefa e o rodapé falam da volta
  que existe ou omitem a tecla — e no Linux as frases citam a barra de tarefas,
  porque a bandeja pode nem existir lá (GNOME sem extensão).
- Uma tarefa de 200 emojis é aceita inteira; o contador chega a 0 exatamente
  quando o campo para de aceitar; colar 400 caracteres avisa na faixa.
- O detalhe do erro é alcançável por teclado e lido por leitor de tela.
- Com o painel aberto, a faixa de abas não responde a clique nem a tecla.
- `⌘C` com o painel aberto não troca o atalho; segurar o modificador e apertar a
  tecla de novo troca.
- Num `.deb`/`.rpm`, "Verificar" responde a frase do gerenciador de pacotes, em
  névoa, uma vez — e o botão desliga, porque a condição é permanente.
- **O que não foi verificado nesta máquina:** o comportamento real em
  Wayland/GNOME/KDE continua sem medição de campo — os `cfg` de Linux não compilam
  aqui. O CI compila e testa nos três; o **comportamento** só se confirma com o
  app rodando lá. A metade de valor da dívida do Adendo 11 continua aberta.

---

# Adendo 13 — menu de contexto, recorrência, mover entre abas, contagem por aba, ⌘W, iniciar com o sistema e exportar/importar (2026-08-23)

Sete mudanças pedidas pelo usuário na mesma rodada. Três atravessam a fronteira
IPC (recorrência, mover, contagens, exportar/importar — com comandos novos), duas
são só do frontend (⌘W e o tooltip do chip), e uma entra por plugin (iniciar com
o sistema). Este adendo registra o modelo, os comandos e as decisões — inclusive
as duas que mexem em linha que o PRODUCT.md tinha traçado, e que voltam lá.

## O menu de contexto — a primeira superfície flutuante do app

Clique direito numa linha de tarefa abre um menu (Radix ContextMenu via shadcn),
com duas entradas hoje: **Mover para** (as outras abas) e **Repetir** (nunca /
todo dia / toda semana / todo mês). O menu foi desenhado para receber opções
futuras — é o lugar canônico de "ação sobre esta tarefa que não merece um botão
permanente na linha".

O DESIGN.md dizia "o app não tem modal nem popover", e este menu é a exceção
declarada, com o argumento: ele aparece **sob o cursor, por gesto explícito**,
some ao primeiro clique fora, e custa **zero de altura permanente** — que é
exatamente o que a Regra do Custo de Altura protege. Pelo teclado, `Shift+F10`
(ou a tecla de menu) com o foco na linha abre o mesmo menu — gesto nativo do
navegador, nada a ensinar.

Linha otimista (`pending`) não abre menu: não dá para mover nem repetir o que o
backend ainda não confirmou.

## Modelo de dados — dois campos novos em `Todo`

```rust
pub struct Todo {
    // ... campos existentes intactos ...
    /// Recorrência escolhida no menu. `none` é o padrão e o estado de sempre.
    #[serde(default)]
    pub repeat: Recorrencia, // "none" | "daily" | "weekly" | "monthly"
    /// Quando a tarefa foi concluída (epoch millis), ou null. Carimbado pelo
    /// backend no toggle para done; limpo no toggle de volta e na reativação.
    #[serde(default)]
    pub done_at: Option<i64>,
}
```

Os dois têm `serde(default)` pela mesma razão de sempre: um `todos.json` de
versão anterior não pode falhar a leitura por campo que falta. Arquivo antigo lê
como `repeat: none, done_at: null`, que é exatamente o comportamento antigo.

## Semântica da recorrência — o que ela É e o que ela NÃO é

Uma tarefa com recorrência, quando concluída, **volta sozinha a pendente** no
início do período seguinte:

- **diária**: na primeira meia-noite local depois de `done_at`;
- **semanal**: na meia-noite 7 dias depois do dia de `done_at`;
- **mensal**: na meia-noite do mesmo dia do mês seguinte (dia 31 num mês de 30
  cai no último dia do mês — a mesma régua do `Date` do JS, fixada em teste).

O que ela **não** faz, e é a linha do PRODUCT.md: não notifica, não conta
atraso, não ordena, não marca "vencida". A tarefa simplesmente reaparece
pendente, desbotada de volta ao normal, como se o usuário a tivesse desmarcado.
A cor continua marcando só erro e hoje.

**Quem decide "quando é meia-noite" é o frontend.** O calendário local já mora
lá (`useToday`, Adendo 11), e o backend não tem relógio de fuso sem uma crate
nova. A divisão: o frontend lê `list_recurring` (todas as abas), calcula quais
concluídas venceram o período (`src/lib/recurrence.ts`, com testes em
`node --test`) e chama `revive_todos(ids)`; o backend só executa a mutação —
`done = false`, `done_at = null` — dentro da transação de sempre. Roda na carga
inicial e na virada da meia-noite (o mesmo despertador do `useToday`).

`set_repeat` numa tarefa **já concluída e sem `done_at`** (concluída antes desta
versão) carimba `done_at = agora`: sem isso ela nunca teria base de cálculo e
nunca voltaria.

## "Limpar concluídas" preserva as recorrentes

Uma recorrente concluída não está "encerrada" — está esperando o período. Limpar
as concluídas as levaria junto e cancelaria em silêncio uma recorrência que o
usuário configurou de propósito. Então `clear_completed` passa a remover só as
concluídas **sem** recorrência, e o frontend conta o botão pela mesma régua (o
"Limpar concluídas" desabilita quando as únicas concluídas são recorrentes).
Remover uma recorrente continua possível — pelo `×` da linha, gesto explícito
sobre ela, com o desfazer de sempre.

## Comandos IPC novos

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `set_repeat` | `{ id, repeat }` | `Todo` (estado novo) | `string` se id não existe ou `repeat` inválido |
| `move_todo` | `{ id, tabId }` | `Todo` (já na aba nova) | `string` se id ou aba não existem |
| `list_recurring` | — | `Todo[]` (todas as abas, só `repeat != none`) | `string` |
| `revive_todos` | `{ ids: string[] }` | `Todo[]` (as reativadas) | `string` se algum id não existe (tudo-ou-nada) |
| `list_pending_counts` | — | `{ tab_id, pending }[]` | `string` |
| `export_data` | `{ path }` | `void` | `string` |
| `import_data` | `{ path }` | `{ tabs, todos }` (quantos entraram) | `string` |

Todos passam por `mutar` (os que mutam) — tray e contagens continuam com um funil
só. `move_todo` **preserva `created_at`**: a tarefa entra na ordem canônica da
aba nova pela idade real dela, não como se fosse nova. `revive_todos` é
tudo-ou-nada como `restore_todos`, e um lote vazio é `Err` pela mesma razão do
Esclarecimento 5.3 (não é gesto que a interface produza).

## Contagem de pendentes por aba

`list_pending_counts` existe para o tooltip do chip: `"Casa — 3 pendentes"` no
`title` que o chip já tinha por causa do truncamento. Custo de altura zero, e a
informação que evita trocar de aba só para olhar. O frontend relê depois de cada
mutação que pode mudar contagem (a releitura é uma varredura em memória do outro
lado do IPC — barata de propósito).

## ⌘W fecha a aba ativa

O quarto idioma de navegador que faltava na faixa (`⌘T`, `⌘1–9`, `Ctrl+Tab` já
existiam). Só do frontend, no mesmo efeito das outras teclas de aba, com as
mesmas guardas (edição inline e painel aberto desligam). Com uma aba só, a tecla
é engolida (`preventDefault`) e não faz nada — o mesmo motivo de o `×` sumir. O
desfazer de fechar aba já existia e é o que paga o risco do gesto. A tecla fica
descobrível no `title` do `×` da aba ativa.

## Iniciar com o sistema (`tauri-plugin-autostart`)

A promessa inteira do app é `⌃⌥T` a qualquer momento — e ela quebra em silêncio
no primeiro reinício da máquina, porque nada garante que o processo esteja de
pé. O plugin `autostart` entra (LaunchAgent no macOS, registro no Windows,
`.desktop` autostart no Linux), com um interruptor no painel da engrenagem.

É a **segunda configuração do app**, e passa no teste do Adendo 9 pela mesma
porta do atalho: é uma decisão sobre a máquina do usuário que o app não pode
tomar sozinho (registrar-se no login sem perguntar seria abuso; não oferecer
deixa a promessa quebrar). O painel deixa de se chamar "Atalho e versão" — com
quatro assuntos, enumerar parou de escalar — e o rótulo da engrenagem passa a
"Configurações". O PRODUCT.md é atualizado junto.

O frontend fala com o plugin direto (`@tauri-apps/plugin-autostart`), sem
comando nosso: seria uma terceira cópia da mesma função. As permissões entram na
capability da janela.

## Exportar e importar (`export_data` / `import_data`)

O caso de uso é levar tudo de um computador para outro sem nuvem — a resposta
compatível com "zero conta, zero sync". Dois botões no painel, com os diálogos
de arquivo do sistema (`tauri-plugin-dialog`; o caminho escolhido vai ao
backend, que é quem lê e grava).

- **Exportar** grava o estado inteiro (abas, tarefas, aba ativa) no formato
  exato do `todos.json`, pela mesma `persistencia::gravar` (atômica). Um arquivo
  exportado é um `todos.json` válido por construção.
- **Importar MESCLA, nunca substitui.** Aba ou tarefa cujo id já existe é
  pulada; o que não existe entra. Nenhum caminho de importação remove nada — é a
  regra inaceitável do PRODUCT.md valendo também para a porta nova. Tarefa
  importada cuja aba não veio no arquivo é adotada pela primeira aba (a mesma
  regra do `normalizar`). O retorno diz quantos entraram, e o painel mostra.
  O formato antigo (array sem abas) também é aceito na importação, pela mesma
  leitura da migração.

## Definição de pronto (adicional)

- `npm run build`, `npm test`, `cargo check` e `cargo test` passam limpos.
- Um `todos.json` da versão anterior abre sem perda, com `repeat: none` em tudo.
- Concluir uma diária hoje e mudar o relógio do teste para amanhã a devolve a
  pendente (fixado em teste de `recurrence.ts`, sem relógio real).
- "Limpar concluídas" com uma recorrente concluída na lista: a recorrente fica,
  as outras saem, e o desfazer repõe só as que saíram.
- Mover uma tarefa para outra aba a coloca lá **na posição da idade dela**, e o
  desfazer da faixa a traz de volta.
- Importar o próprio export em cima de si mesmo entra com `{ tabs: 0, todos: 0 }`
  e não muda nada.
- `⌘W` com uma aba só não fecha janela nenhuma e não faz nada.

# Adendo 14 — lembretes do sistema (2026-08-25)

Pedido pelo usuário nestas palavras: *"caso haja uma data, o usuário pode clicar
com botão direito e pedir pra lembrar na data, um dia antes e na data, uma semana
antes."*

Uma mudança só, e ela **atravessa uma linha que o PRODUCT.md tinha traçado com
todas as letras** ("não notifica", "não avisa quando passa"). O registro dessa
linha movida está lá, e este adendo registra o modelo, o comando e as decisões —
inclusive as que existem só para manter a linha nova o mais estreita possível.

## O que é, em uma frase

Clique direito numa tarefa cujo título tem uma data → **Lembrar** → *na data*, *um
dia antes*, *uma semana antes*. Às **9h** do dia calculado, o sistema mostra uma
notificação nativa com o título da tarefa.

## O que impede isto de virar prazo

O não-objetivo do PRODUCT.md não some — ele fica **mais estreito**, e são cinco
condições concretas que o sustentam:

1. **Nada é agendado sem gesto explícito.** Ter data no título não dá lembrete a
   tarefa nenhuma. A única forma de armar um é escolher o período no menu.
2. **Nada na tela é derivado do lembrete.** Não há ordenação por aviso, não há
   "atrasada", não há contagem de dias. O sino da linha diz *que* vai avisar e
   *quando* — no `title` —, e mais nada.
3. **A data continua morando no título.** O que é persistido é o INSTANTE do
   alarme, não a data: a data continua sendo lida do título a cada renderização e
   descartada no mesmo quadro, como no Adendo 11. Renomear a tarefa move o
   alarme junto; apagar a data do título cancela o lembrete.
4. **O corpo da notificação repete o período escolhido, não conta dias.** "É em
   uma semana", nunca "faltam 7 dias" — o app devolve o eco do gesto, e não um
   cálculo novo. Há teste em `idioma.rs` que falha se um dígito aparecer ali.
5. **O aviso não sobrevive ao dia dele.** Um alarme com mais de 12 horas de
   atraso é engolido em silêncio — ver a tolerância, abaixo.

O teste para trabalho futuro é o mesmo dos adendos 11 e 13: se uma tarefa com
lembrete começar a parecer *diferente* de uma sem — mais alta na lista, em outra
cor, com um contador —, o app virou gerenciador de prazo, e isso volta ao
PRODUCT.md antes de voltar ao código.

## Modelo de dados — dois campos novos em `Todo`

```rust
pub struct Todo {
    // ... campos existentes intactos ...
    /// O período escolhido no menu. `none` é o padrão e o estado de sempre.
    #[serde(default)]
    pub reminder: Lembrete, // "none" | "on_date" | "day_before" | "week_before"
    /// QUANDO avisar (epoch millis), ou null. Calculado pelo frontend.
    #[serde(default)]
    pub remind_at: Option<i64>,
}
```

Os dois têm `serde(default)` pela razão de sempre: um `todos.json` de versão
anterior não pode falhar a leitura por campo que falta. Arquivo antigo lê como
`reminder: none, remind_at: null` — **ninguém ganha aviso por atualizar o app**.

**Por que dois campos, e não um.** `remind_at` sozinho não diria *qual* período
está marcado depois de o alarme disparar (o menu precisa mostrar o radio certo, e
o corpo da notificação precisa da palavra). `reminder` sozinho obrigaria o backend
a fazer calendário, que é o que a divisão de trabalho abaixo existe para evitar.

**`remind_at: null` com `reminder != none` quer dizer "já disparou".** O alarme é
consumido quando toca; a escolha fica. É esse par que o sino lê para trocar o
`title` de "avisa na data" para "o aviso já foi dado" — um sino que continua
prometendo depois de ter tocado afirma um futuro que não existe.

## Quem calcula o quê

A mesma divisão do Adendo 13, pelo mesmo motivo:

| | onde | por quê |
|---|---|---|
| Ler a data do título | frontend (`soleDate`, em `lib/dates.ts`) | é a leitura do Adendo 11, já pronta |
| Calcular o instante do alarme | frontend (`lib/reminders.ts`) | calendário e fuso locais só existem na webview |
| Guardar o instante | backend (`set_reminder`) | é a `Store`, com a transação de sempre |
| Comparar com o relógio e notificar | backend (vigia em `lib.rs`) | precisa rodar com a janela escondida |

O Rust não tem calendário de fuso sem uma crate nova, e um alarme calculado em
UTC dispararia na hora errada para todo mundo fora de Londres.

## A hora é 9h, fixa

A data escrita no título **não tem hora** ("pagar boleto 20/08"), então a hora tem
que sair de algum lugar. As três candidatas eram uma constante, um ajuste no
painel e um seletor por tarefa; as duas últimas custam altura ou um diálogo numa
janela de 360x480 (Regra do Custo de Altura) e cobram uma configuração de quem só
queria ser lembrado.

Nove da manhã porque um lembrete existe para chegar **antes** de o dia começar a
gastar a atenção de quem o recebe. Meia-noite é tecnicamente o início do dia e
praticamente um alarme no meio do sono; o fim da tarde chega depois de o dia já
ter sido decidido. A hora aparece escrita no `title` do sino, na convenção do
sistema (`09:00` no Brasil, `9:00 AM` nos Estados Unidos) — é o único lugar da
interface onde ela existe, e sem ele o usuário só descobriria a hora quando o
aviso chegasse.

## Quando o submenu abre, e quando cada item abre

Duas perguntas diferentes, e é a diferença entre elas que faz o menu não trancar
ninguém para fora:

- **O submenu "Lembrar"** abre quando há uma data única e ainda por vir no título
  **ou** quando já existe um lembrete marcado. A segunda metade é o que mantém o
  cancelamento alcançável depois de a data ter passado ou ter sido apagada.
- **Os três períodos** desabilitam quando não há data válida por vir. **"Não
  lembrar" nunca desabilita.**

Desabilitar em vez de sumir é a régua do "Mover para" do Adendo 13, e aqui ela
vale duas vezes: o item some justamente para quem ainda não descobriu que basta
escrever uma data no título, e é o item cinza que conta isso.

**A régua de "ainda por vir" é o DIA, e não o alarme.** Às 14h do próprio 20/08 as
9h já passaram, e "lembrar na data" continua sendo uma coisa sensata de pedir — o
alarme sai atrasado no próximo tique do vigia, dizendo "é hoje", que é verdade.
Se a régua fosse o alarme, o submenu fecharia no meio do dia de que ele fala.

## Três casos em que `soleDate` recusa a data

`soleDate` é a mesma leitura de `splitTitle` devolvendo números em vez de posições
no texto. Ela devolve `null` — e o submenu não abre — em três casos:

- **Nenhuma data no título.** Não há o que lembrar.
- **Mais de uma data.** "de 19/10 a 25/10" tem duas, e escolher uma seria o app
  decidindo qual metade do que a pessoa escreveu é a que importa. Mesma condição
  de `splitTitle`, mesmo motivo: o módulo lê caracteres, não português.
- **Data que não existe no calendário.** `31/02` continua ganhando pílula (o
  Adendo 11 decidiu não validar, e isso não muda), mas **não ganha lembrete**:
  `new Date(2026, 1, 31)` transborda em silêncio para 3 de março, isto é,
  avisaria num dia que ninguém escreveu. A validação não desmente quem digitou —
  a pílula fica; o que acontece é só o submenu não abrir.

Sem ano, a data é a **ocorrência mais próxima** de hoje (Adendo 18). A primeira
versão deste adendo usava o ano corrente, e a consequência era que `20/08`
escrito em dezembro era lido como passado e o lembrete não era oferecido; a regra
da ocorrência mais próxima corrige isso, e é ela que vale.

## O lembrete segue a data do título

Renomear "pagar boleto 20/08" para "pagar boleto 21/08" **move o aviso junto**;
apagar a data do título **cancela** o lembrete, em vez de deixar um sino avisando
de um dia que não está mais escrito em lugar nenhum.

**O recálculo só acontece quando a data muda, e a condição é correção e não
economia.** Um lembrete que já disparou tem `remind_at` nulo; recalcular por causa
de um acento corrigido no mesmo dia o rearmaria para um instante já passado, e o
vigia tocaria o mesmo aviso uma segunda vez no tique seguinte. É o que `sameDate`
existe para impedir.

O ajuste falha em silêncio de propósito: o renomear já está gravado e já está na
tela, e levantar a faixa vermelha diria "não foi possível renomear" sobre uma
renomeação que aconteceu.

## O vigia, e por que ele é uma thread do Rust

Uma thread do sistema acorda **a cada 30 segundos**, pede à `Store` os alarmes
vencidos e mostra uma notificação por tarefa.

- **Não é um `setTimeout` na webview.** A janela deste app passa a maior parte do
  tempo escondida, e webview escondida tem os temporizadores estrangulados pelo
  sistema — no macOS eles chegam a parar em bateria. Um lembrete que só toca com
  a janela aberta é um lembrete que só avisa quem já estava olhando.
- **Não é uma tarefa do runtime async.** O que ela faz é dormir e varrer uma
  lista; declarar o tokio como dependência direta para isso seria trocar uma
  thread ociosa por um agendador inteiro.
- **Meio minuto é folga que ninguém percebe**, porque o que o aviso anuncia é um
  DIA. Em troca, o processo passa quase todo o tempo dormindo: sem nada vencido,
  `lembretes_vencidos` sai numa varredura em memória **sem tocar no disco** — uma
  gravação por tique acordaria o disco a cada trinta segundos para não mudar nada.
- **A primeira volta acontece antes do primeiro sono**, porque o app pode ter
  passado a noite fechado e os alarmes da madrugada estão esperando na abertura.

## Consumir e avisar são coisas diferentes

Todo alarme vencido é consumido (`remind_at = None`), toque ele ou não — senão o
vigia reencontraria o mesmo alarme no tique seguinte e notificaria em laço. Mas
dois não tocam:

- **A tarefa já está concluída.** Avisar sobre algo terminado é ruído sobre
  trabalho feito. A escolha continua gravada (o sino fica na linha).
- **O alarme tem mais de 12 horas de atraso.** E **o número não é arbitrário**: o
  alarme dispara às 9h e o corpo afirma uma distância até a data. Doze horas
  depois das 9h ainda é o mesmo dia (21h), então **as três frases continuam
  verdadeiras**. Uma tolerância maior deixaria a notificação atravessar a
  meia-noite e dizer "é amanhã" no próprio dia — uma data errada num aviso é pior
  que aviso nenhum.

O que a tolerância cobre: a máquina que passou a noite desligada e acorda às 10h
recebe o aviso das 9h, atrasado e correto. O que ela recusa: a máquina desligada
por uma semana despejando avisos de dias que já passaram no primeiro minuto de
uso.

## O texto da notificação

**Título** = o título da tarefa. É ele que diz do que se trata, e o sistema já põe
o nome do app no cabeçalho. **Corpo** = a distância até a data, que o título
sozinho não dá:

| período | pt | en |
|---|---|---|
| `on_date` | É hoje. | It's today. |
| `day_before` | É amanhã. | It's tomorrow. |
| `week_before` | É em uma semana. | It's in a week. |

Nasce no Rust (`idioma::corpo_do_lembrete`) e não no `i18n.ts`, pela mesma razão
do tooltip do tray: o disparo vem do vigia do backend, que roda com a janela
escondida e a webview possivelmente adormecida — não há a quem perguntar do outro
lado do IPC no instante em que o texto é montado.

## Comando IPC novo

| Comando | Args (JS) | Retorno | Erro |
|---|---|---|---|
| `set_reminder` | `{ id, reminder, remindAt }` | `Todo` (estado novo) | `string` se id não existe, `reminder` inválido, ou período **sem** instante |

Passa por `mutar` como toda mutação — o tooltip não muda com um lembrete, mas
"toda mutação funila por aqui" é a regra que se mantém certa sozinha.

**`reminder: "none"` limpa o `remind_at` junto**, qualquer que seja o valor
enviado: desmarcar no menu é o gesto de cancelar, e um alarme órfão avisaria
depois de o usuário ter dito que não queria.

**Um período sem instante é recusado**, e não normalizado. Não é um estado que a
interface produza (ela só oferece os períodos quando há data válida), então é bug
de quem chamou — mesma régua do lote vazio de `revive_todos` no Esclarecimento
5.3. Gravar `reminder` sem `remind_at` criaria uma tarefa que mostra o sino e
nunca avisa: exatamente a falha que ninguém vê.

## A notificação do macOS **não** passa pelo plugin do Tauri

**Foi medido, e custou uma rodada inteira de depuração.** A primeira versão desta
mudança usava `tauri-plugin-notification` nos três sistemas, e no macOS **ela não
entregava nada** — nem sequer fazia o app aparecer em Ajustes do Sistema ›
Notificações.

O caminho do plugin, lido no código dele: `NotificationBuilder::show` →
`notify-rust` → `mac-notification-sys` → **`NSUserNotification`**, a API que a
Apple aposentou. Num macOS 27 ela aceita a chamada, devolve `Ok`, e descarta em
silêncio.

Três medições, nesta ordem, cada uma matando uma hipótese:

1. **Os alarmes chegavam ao fim do funil.** As tarefas do teste ficaram com
   `reminder` marcado e `remind_at` nulo — e `remind_at` só vira nulo dentro de
   `lembretes_vencidos`. O agendamento estava certo; falhava a última linha.
2. **`mac_notification_sys::set_application` + `send_notification`, chamados
   direto, devolveram `Ok` nos dois** — e o `com.nocom.app` continuou fora da
   lista de apps do Notification Center. "Ok" ali quer dizer "a chamada foi
   aceita", não "alguém entregou".
3. **A mesma notificação pelo `UNUserNotificationCenter`**, de um `.app` assinado
   com o mesmo bundle identifier, **apareceu na tela**.

O sintoma que fecha o argumento: um app só entra naquela lista de Ajustes quando
pede autorização pela API corrente, e a API antiga não pede nada.

**A divisão que ficou** (`src-tauri/src/aviso.rs`, o único lugar do backend que
sabe que existe mais de um sistema operacional):

| sistema | como | por quê |
|---|---|---|
| macOS | `UNUserNotificationCenter` via `objc2` | a API corrente; a do plugin está morta |
| Windows | `tauri-plugin-notification` → WinRT | API corrente, já funciona |
| Linux | `tauri-plugin-notification` → D-Bus | API corrente, já funciona |

O plugin **não entra na compilação do macOS**, e os quatro crates de interop
(`objc2`, `block2`, `objc2-foundation`, `objc2-user-notifications`) só entram
nela. Trocar o que funciona no Windows e no Linux por interop escrita à mão seria
custo sem ganho.

**Um identificador único por aviso.** Reaproveitar um identificador **substitui** a
notificação anterior em vez de somar — duas tarefas vencendo no mesmo tique
virariam um aviso só, e a segunda sumiria sem nunca ter sido vista.

**Sem gatilho de data no `UNNotificationRequest`** (`trigger: None` = entregue
agora). O agendamento é do vigia; passar um gatilho ao sistema seria um segundo
agendador competindo com quem já decide a hora.

## A autorização, e onde ela é pedida

**O `UNUserNotificationCenter` tem estado de autorização de verdade**, e é a
diferença que o plugin não dava: `request_permission` dele devolve `Granted` sem
consultar nada — está no código, sem ramo nenhum. Com a API corrente, o sistema
responde se concedeu, e uma recusa vira uma linha no stderr em vez de silêncio.

**O pedido é preguiçoso, e são dois gatilhos:**

1. **Armar um lembrete.** É o gesto que quer dizer "sim, me avise", e é o instante
   certo para o sistema perguntar. O pedido vem **depois** da mutação: um diálogo
   de permissão antes de a escolha estar gravada perguntaria sobre algo que ainda
   podia falhar. Desarmar não pede nada — cancelar não é pedir aviso.
2. **Abrir o app com algum lembrete já armado** de uma execução anterior
   (`tem_lembrete_armado`). Sem este segundo gatilho, quem armou um lembrete numa
   versão anterior nunca veria o diálogo, e os avisos continuariam sem aparecer.

**Não roda na abertura de quem nunca armou nada.** Um diálogo de permissão vindo
de um aplicativo de lista de tarefas que a pessoa nem usa para lembretes é cobrar
configuração de quem não pediu — o que este app evita em toda outra decisão.

`tem_lembrete_armado` conta a **escolha**, e não o alarme: um lembrete que já
disparou tem `remind_at` nulo e continua sendo um lembrete que o usuário quis.
Olhar para `remind_at` faria a autorização deixar de ser pedida justamente para
quem já usa a funcionalidade.

## Limites de plataforma, ditos e não escondidos

**Nenhuma falha é engolida em silêncio.** Foi o silêncio — um `let _ =` em cima do
resultado — que fez a primeira versão parecer funcionar enquanto não entregava
nada. Recusa de autorização e recusa de entrega vão as duas para o stderr.

**No Windows e no Linux não há autorização a pedir.** Quem decide se a notificação
aparece é o assistente de foco e o daemon de notificação, e nenhum dos dois tem
uma porta para o app bater antes. Ali o app continua sem saber se o aviso chegou.

**Nenhum pacote npm entra nisto.** O disparo é inteiramente do lado do Rust — a
webview não participa. O `@tauri-apps/plugin-notification` foi instalado, medido e
removido.

O que a interface promete é só o que ela controla: o sino diz que o lembrete está
armado, e o `title` dele diz para quando.

**Notificação não é clicável.** Clicar nela não traz a janela de volta — as vias
de volta continuam sendo as três de sempre (atalho global, ícone da bandeja,
relançar o app). O suporte a clique em notificação de desktop é irregular entre
os três sistemas, e uma via de volta que funciona em um deles e falha em silêncio
nos outros é pior que a ausência dela.

**No macOS a notificação exige o app empacotado e assinado.** O
`UNUserNotificationCenter` se identifica pelo bundle, e `cargo tauri dev` roda o
binário fora do `.app`. O teste do lembrete se faz na build empacotada — foi assim
que a medição das três hipóteses acima foi feita.

**E o app precisa SABER disso, senão ele morre.** Esta linha custou uma segunda
rodada: `+[UNUserNotificationCenter currentNotificationCenter]` não devolve erro
sem bundle, ele **lança** `NSInternalInconsistencyException`
("bundleProxyForCurrentProcess is nil") — e exceção de Objective-C atravessando
Rust é `abort`. O app morria na abertura, antes da janela, em todo `tauri dev`.

A guarda pergunta ao **bundle**, e não ao perfil de compilação: `NSBundle`
`mainBundle().bundleIdentifier()` sendo `None` é o mesmo que o framework foi
buscar e não achou. Um `cfg!(debug_assertions)` ou o `tauri::is_dev()` cobririam o
`tauri dev` e continuariam derrubando quem roda `target/release/nocom` direto — o
mesmo problema com outro nome. Sem bundle, `preparar` e `mostrar` não fazem nada e
uma única linha vai ao stderr (uma por execução, não uma por lembrete: o vigia
repetiria o recado a cada aviso vencido).

## Definição de pronto (adicional)

- `npm run build`, `npm test`, `cargo check` e `cargo test` passam limpos.
- Um `todos.json` da versão anterior abre sem perda, com `reminder: none` e
  `remind_at: null` em tudo (fixado em teste).
- Uma tarefa sem data no título tem o submenu "Lembrar" **cinza**, e não ausente.
- Uma tarefa com `31/02` no título mostra a pílula e tem o submenu cinza.
- Marcar "na data" numa tarefa datada de hoje, depois das 9h, faz a notificação
  chegar em até 30 segundos — é o caminho de teste ponta a ponta do vigia, e ele
  **tem que ser feito na build empacotada** (ver os limites de plataforma).
- **`tauri dev` sobe e roda normalmente**, com uma linha no stderr dizendo que os
  lembretes não vão aparecer sem o app empacotado. Este item existe porque a
  primeira versão da interop derrubava o `dev` na abertura.
- No macOS, o app aparece em **Ajustes do Sistema › Notificações** depois de o
  primeiro lembrete ser armado. Se não aparecer, a notificação não vai chegar — é
  o sintoma que denunciou a API morta, e vale como verificação permanente.
- O mesmo lembrete **não toca duas vezes** (fixado em teste da `Store`).
- Renomear a tarefa trocando `20/08` por `21/08` move o alarme; apagar a data do
  título apaga o lembrete e o sino some.
- Renomear a tarefa **sem** mexer na data não rearma um lembrete já disparado.
- Concluir uma tarefa antes da hora do aviso a faz não notificar.

# Adendo 15 — pendentes com data sobem pela data do título (2026-09-14)

Pedido pelo usuário nestas palavras: *"fazer os itens com data ficarem na ordem
da data"*, com a data mais próxima no topo e o resto como está.

Uma mudança só, e ela **atravessa outra linha que o PRODUCT.md tinha traçado
com todas as letras** ("não ordena por data", Adendo 11). Como no Adendo 14, o
registro da linha movida está lá, e este adendo registra a regra e as decisões —
inclusive as que existem para manter a linha nova o mais estreita possível.

## A regra

Regra **de exibição, no frontend** — o estado continua na ordem canônica
(`created_at` crescente) e o backend não muda:

1. Pendentes COM data única e válida, em ordem **crescente de data** — a mais
   próxima no topo.
2. Pendentes SEM data, por `created_at` crescente (a ordem de sempre).
3. Concluídas, por `created_at` crescente (a ordem de sempre).

Concluída não reordena por data: resolvido é estado com menos contraste, e uma
posição derivada da data ali diria "isto ainda exige ação" numa linha riscada.

## O que conta como "ter data"

O `soleDate` de `lib/dates.ts` — a mesma régua do lembrete, pelo mesmo motivo.
Uma data única e válida no calendário conta; duas datas ("de 19/10 a 25/10")
ou uma impossível (`31/02`) contam como sem data. Empate de data desempatada
por `created_at`.

**Sobe vencida, por construção.** Crescente põe o passado antes do futuro,
então uma data de ontem fica acima de uma de amanhã — é o preço assumido da
ordem pedida, e está dito em voz alta porque o Adendo 11 prometia o contrário
("uma data passada fica igual a uma futura"). A promessa que continua valendo
é a da tinta: a cor segue cinza igual, ontem e amanhã.

**Sem ano, a data é a ocorrência mais próxima** (Adendo 18): o ano corrente ou o
seguinte, o que deixar `dia/mês` mais perto de hoje. Então uma data do passado
**recente** (ontem) sobe ao topo, mas uma do passado **distante** (janeiro escrito
em agosto é o janeiro que vem) não sobe. E uma tarefa que **repete** não ordena
pela data — ela fica por criação, junto das sem data (Adendo 18).

## Onde mora

`src/lib/order.ts`, puro e sem `@/` — `dateKey` (a data como `ano * 10000 +
mês * 100 + dia), `withDates` + `compareDated` (o caminho da lista) e
`byDisplayOrder` (o atalho de uma comparação, reexportado por `lib/todos.ts`
para nenhum importador mudar). Testes em `order.test.ts`, no padrão dos de
`dates.ts`.

A lista resolve as chaves UMA vez por tarefa: o comparador roda O(n log n)
vezes, e cada leitura é uma regex no título. `today` e `dayFirst` são
dependências do `useMemo` porque a chave depende deles — a lista reordena
junto na meia-noite, sem gesto. A viagem FLIP existente cobre a troca de
posição sem código novo.

## O que impede isto de virar prazo

O não-objetivo não some — ele fica **mais estreito**, e são quatro condições
concretas que o sustentam:

1. **Nada é derivado além da posição.** Não há "atrasada", não há contagem de
   dias, não há aviso quando passa, não há campo "para quando".
2. **A data continua fora do modelo de dados.** Nenhum campo novo em `Todo`,
   nenhum comando novo: a data é lida do título na renderização e descartada
   no mesmo quadro, como desde o Adendo 11.
3. **Concluir desliga a data.** A linha concluída nem destaca (`TodoRow`, Regra
   do Desbotamento) nem reordena por ela — as duas metades da mesma decisão.
4. **Sem data válida, sem posição especial.** Intervalo e data impossível ficam
   com as sem data, por criação: o app continua sem adivinhar intenção.

O teste para trabalho futuro é o mesmo dos adendos 11, 13 e 14: se uma tarefa
com data começar a parecer *resolvida de outro jeito* — cor de atraso,
contador, aviso não pedido —, o app virou gerenciador de prazo, e isso volta
ao PRODUCT.md antes de voltar ao código.

## Definição de pronto (adicional)

- `npm run build` e `npm test` passam limpos.
- Pendente com `19/10` acima de pendente com `25/10`; sem data abaixo das duas,
  por criação; concluída com data de hoje no fim, por criação (fixado em teste).
- `31/02` e "de 19/10 a 25/10" contam como sem data (fixado em teste).
- Renomear trocando a data move a linha com a viagem FLIP, sem salto seco.
- À meia-noite, com o app aberto, a lista reordena sozinha junto das pílulas.

# Adendo 16 — links escritos no título (`palavra::endereço`) (2026-10-14)

Pedido pelo usuário nestas palavras: *"adicionar links em uma palavra … algo
como `google::google.com`"*. A sintaxe sugerida foi aceita como estava.

É a **mesma família do Adendo 11**: não existe campo de link, nem coluna nova,
nem nada no `todos.json`. O que existe é o que a pessoa escreveu no título, e o
frontend só LÊ. `palavra::endereço` faz a palavra virar o link e o endereço sair
da tela — ele volta no `title` da linha e inteiro na edição inline.

## A sintaxe, e por que `::`

`rótulo::endereço`, com o rótulo **colado** no `::` e espaço opcional depois.
`google::google.com` vira o link *google*, e abre `https://google.com`.

- **`::`, e não `[texto](url)` nem `texto -> url`.** `::` é barato de digitar, não
  tem segundo significado na língua e não exige memorizar colchetes. O `//` de
  `://` quebra o par em dois, o que separa a leitura sem ambiguidade.
- **Espaço antes do `::` não vale.** `google :: x.com` continua sendo texto: a
  colagem é o que distingue a sintaxe de pontuação solta. Depois do `::` o espaço
  é tolerado (`google:: google.com`).
- **O rótulo é UMA palavra** — letras (com acento), números, `_` e `-`. O resto da
  frase fica onde está: em "meu site::site.com" o link é o *site*.

## O que é link, e o que não é

Duas guardas, e é nelas que mora a diferença entre um atalho útil e um app que
reescreve o que a pessoa escreveu:

1. **O rótulo tem que começar um token.** A guarda da esquerda recusa rótulo
   encostado em letra, número, `_`, `-` ou `:` — a mesma ideia da guarda de
   `dates.ts`. Sem ela, `meu-atalho::x.com` seria o link do "atalho".
2. **O endereço tem que PARECER um endereço.** Sem esquema, ganha `https://`; com
   esquema, só `http` e `https` passam (o resto é recusado antes de qualquer
   clique, inclusive `javascript:` e `file:`); o host precisa ter um PONTO; e o
   que tenha `usuário@host` é recusado.

**O ponto no host é a guarda contra código, e é o teste que justifica o resto.**
Numa lista de tarefas de quem programa, o segundo significado de `palavra::palavra`
é `std::vector`, `Foo::bar`. Sem o ponto, `std::vector` daria um link para
`https://vector/` — a regex aceitaria e o `new URL` também. Um host sem ponto é
válido (uma intranet, um `localhost`), e é justamente por ser válido que a recusa
precisa ser explícita. **Na dúvida, não mexer no texto.**

A pontuação que a frase cola no fim (`google.com.`, `(google.com)`) fica de fora
do endereço: ela é da frase, não do domínio.

## A tela, e o que ela custa

- **Sublinhado, e nunca cor.** O app é monocromático (Regra do Pigmento Único na
  forma do DESIGN.md); uma cor de link seria uma terceira tinta. O sublinhado é a
  única pista de que é clicável — e ele herda a cor da linha, então a Regra do
  Desbotamento vale sozinha: na concluída o link esmaece junto (e continua
  clicável; um endereço não expira porque a tarefa foi feita).
- **O endereço sai da tela e volta no `title`.** A linha mostra só a palavra; o
  endereço aparece no tooltip, e **inteiro** na edição inline — como a data, mover
  nunca pode virar apagar.
- **`<a href>` de verdade**, com o `default` sempre prevenido e `e.detail > 1`
  ignorado: quem abre é o sistema, não a webview; sem o `preventDefault` a janela
  de 360px viraria a página, e sem a guarda do `detail` o duplo clique no link
  abriria o navegador duas vezes.
- **A divisão de gestos continua de três.** Um clique no link abre; o duplo clique
  no link é dele (não edita), e **editar fica com o `F2`** da linha — ou com o
  duplo clique em qualquer trecho do título que não seja o link. Não é gesto novo
  empilhado em gesto antigo; é o mesmo gesto do título, que o link intercepta só
  sobre si mesmo.
- **Custo de altura: zero.** O link mora dentro de uma linha que já existia.

## Onde mora

`src/lib/links.ts`, puro e sem `@/` — `linkHref` (normaliza e valida um endereço)
e `segmentLinks` (reparte o texto em trechos comuns e rótulos de link), testados
em `links.test.ts`, no padrão de `dates.ts`. A renderização é o `LinkText`/`Link`
do `TodoRow`; o gesto sobe para o `App` (`handleOpenLink`) porque a falha precisa
da faixa de aviso, e a ponte é `openLink` em `lib/todos.ts`.

## Abrir o endereço (`tauri-plugin-opener`)

A abertura passa pelo **plugin oficial `opener`** do Tauri (registrado em
`lib.rs`, permissão `opener:default` na capability da janela), que cobre as três
plataformas — inclusive o `start` do Windows, onde uma URL com `&` numa chamada
de shell é a aresta que ninguém lembra de escapar.

**Não é uma requisição de rede do app**, e a promessa do `SECURITY.md` segue de
pé: quem acessa a rede é o navegador, e o app só entrega ao sistema operacional o
endereço que a pessoa escreveu e clicou. A validação de esquema e host acontece
**antes do IPC**, em `lib/links.ts`; a capability recusa o resto, como o backend
recusa por cima do `maxLength` — a mesma defesa em duas camadas.

## O que NÃO muda

- **Modelo de dados e comandos:** nenhum campo em `Todo`, nenhum comando nosso no
  `CONTRACT.md`. O endereço é lido do título na renderização e descartado no mesmo
  quadro, como a data.
- **Ordem:** links não entram na ordenação do Adendo 15.
- **Busca:** filtra pelo título cru, então acha tanto o rótulo quanto o endereço.
- **Limite de 200:** o `palavra::endereço` inteiro conta, porque é o que está
  gravado. Um link longo come o orçamento de texto como qualquer outra palavra.

## Limites conhecidos, ditos e não escondidos

- **`mailto:`/`tel:` não são suportados.** Se um dia fizerem falta, entram com
  validação própria — e não colados nesta.
- **Data dentro de URL por query.** `site::x.com?d=21/08` ainda faz o `dates.ts`
  enxergar `21/08` (o `=` é guarda válida à esquerda) e ganhar pílula/lembrete. Um
  caminho (`x.com/21/08`) **não**: a barra não é guarda válida, então a regex de
  data já não casa ali. É raro e a pílula não reescreve nada; fica registrado.

## Definição de pronto (adicional)

- `npm run build` e `npm test` passam limpos (25 testes novos em `links.test.ts`).
- `google::google.com` mostra *google* sublinhado e abre `https://google.com`.
- `std::vector`, `google :: x.com` e `x::javascript:alert(1)` continuam texto puro
  (fixado em teste).
- Sem esquema, ganha `https://`; `http`/`https` explícitos são preservados
  (fixado em teste).
- Clique abre pelo navegador do sistema; falha vira aviso na faixa, sem mexer em
  nenhum dado.
- `cargo check` limpo com o plugin novo.

# Adendo 17 — a tela de novidades ao atualizar (2026-10-14)

Pedido pelo usuário nestas palavras: *"crie uma tela de novidades ao atualizar o
app"*. É a primeira superfície do app que fala dele mesmo depois de uma mudança
de versão.

## Quando aparece

Comparação de **texto exato** entre a versão instalada e a última que esta pessoa
viu:

- **Instalação nova não anuncia.** Sem "antes" com que comparar, e o estado vazio
  de primeira execução já apresenta o app; "novidades" para quem nunca teve o
  velho seriam novidade nenhuma.
- **Versão diferente anuncia.** Inclusive uma reinstalação de uma versão ANTIGA —
  a comparação é de igualdade, não de ordem. Um `>` silenciaria o downgrade sem
  que ninguém soubesse que era esperado (fixado em teste).
- **A versão só é gravada no GESTO de fechar** (`dismissWhatsNew`), nunca no
  instante em que a tela aparece: quem fecha a janela sem ler precisa reencontrar
  a nota na próxima abertura. Uma versão nova **sem nota** aqui é gravada na hora —
  o app não guarda a promessa de contar o que não tem, e sem gravar a comparação se
  repetiria em toda abertura.

## Onde mora o que é "visto"

`localStorage`, chave `nocom.lastSeenVersion` — a mesma decisão de
`lib/onboarding.ts`, pela mesma razão: é estado da TELA, não do produto, e não vale
reabrir o contrato do `todos.json` por ele. **Falha para o lado de não anunciar:**
uma webview com armazenamento bloqueado faz `localStorage` lançar, e tratar isso
como "primeira vez" mostraria a tela em toda abertura, para sempre. Não anunciar é
recuperável uma vez; repetir a mesma tela toda vez não é.

## Onde mora o texto

`src/lib/releases.ts` — um `Release` por versão (`version`, `date`, `copy` nos dois
idiomas, com manchete e tópicos), da mais nova para a mais antiga. É puro e testável
sob `node --test`; as funções de armazenamento vivem no mesmo módulo, guardadas por
`try/catch`, e o teste importa só as puras.

**Por que um módulo, e não o `CHANGELOG.md` lido direto.** Dois motivos decisivos: o
`CHANGELOG.md` é markdown e é português, enquanto a interface é bilíngue
(PRODUCT.md) — o mesmo motivo de o resto da cópia viver no dicionário. O que mora
aqui é a versão de LEITURA RÁPIDA da mesma nota; o `CHANGELOG.md` continua sendo o
texto da release, e é ele que este módulo acompanha quando uma versão sai. As duas
escritas são mantidas em sincronia à mão, e o teste guarda a integridade do dado
(dois idiomas, sem texto vazio, sem versão repetida, ordem decrescente).

A versão instalada chega pelo `currentVersion()` (`@tauri-apps/api/app`, o mesmo do
painel), lido junto das outras no `Promise.all` da carga inicial, com `catch` local:
uma falha ali custa uma tela que não aparece, e não as tarefas do usuário.

## A tela (`WhatsNew`)

- **Ocupa o lugar da lista**, como o painel da engrenagem e os estados vazios, com a
  animação `arrive`; zero de altura permanente (Regra do Custo de Altura).
- **Não trava o trabalho.** Ao contrário do painel do atalho, o campo de nova tarefa
  NÃO fica `inert` — a tela é só informação. **Escrever dispensa a tela**
  (`handleAdd` chama `dismissWhatsNew`): deixá-la aberta esconderia a tarefa que
  acabou de entrar, no gesto mais frequente do app.
- **Trocar de aba também dispensa** (correção): a nota ocupa a área da lista, e
  mantê-la aberta por cima da aba nova fazia a troca parecer que não funcionou.
  `handleSelectTab`, `handleCreateTab` e `handleCloseTab` chamam `dismissWhatsNew` —
  a mesma classe de gesto que escrever, que já dispensava. Pela mesma régua do
  `⌘F`, `Ctrl+Tab` e `⌘1`–`9` (que passam por `handleSelectTab`) dispensam igual.
- **Escape a fecha** em vez de esconder a janela (a mesma camada do painel e da
  busca) e devolve o foco ao campo.
- **A busca tem passagem:** `isSearching` é avaliado antes dela na cadeia de vistas,
  então `⌘F` mostra os resultados por cima da nota.
- **Peso e cinza, sem tinta nova:** manchete em tinta e peso 500, tópicos em névoa
  com marcador `foreground/40` — uma cor a mais seria a terceira tinta que a Regra
  do Pigmento Único proíbe. `role="region"` com `aria-labelledby` na manchete.

## O que NÃO muda

- Nenhum campo novo em `Todo`, nenhum comando novo no `CONTRACT.md`. Estado da tela
  mora no `localStorage`, como o onboarding.
- A versão NÃO é alterada por este adendo: a nota de uma versão que ainda não saiu
  fica em `releases.ts` à espera de o `package.json` alcançá-la.

## Limites, ditos e não escondidos

- **Versão sem nota passa em silêncio.** Uma atualização para uma versão que a tela
  não conhece não anuncia nada — e grava a versão, para não reavaliar toda abertura.
- **Armazenamento bloqueado nunca anuncia**, e é o lado escolhido: nunca é melhor
  que sempre quando o "sempre" é uma tela impossível de dispensar.
- **Duas cópias da mesma nota** (aqui e no `CHANGELOG.md`), mantidas à mão. É o preço
  de a tela ser bilíngue e lida de dados, e o teste cobre a forma, não o conteúdo.

## Definição de pronto (adicional)

- `npm run build` e `npm test` passam limpos (10 testes novos em `releases.test.ts`).
- Instalação nova NÃO mostra a tela; versão diferente da vista mostra (fixado em teste).
- Escrever uma tarefa, apertar Escape ou clicar em "Entendi" dispensa a tela e grava
  a versão; fechar a janela sem dispensar a faz voltar na próxima abertura.
- `⌘F` mostra a busca por cima da nota; fechada a busca, a nota continua.
- Nenhuma requisição de rede nova: a versão instalada é o número embutido no binário.

---

# Adendo 18 — a data sem ano vira a ocorrência mais próxima, e a recorrência sai da ordem (2026-10-16)

Duas correções que a análise de outubro encontrou no cruzamento das features de
data, ordem, lembrete e recorrência. As duas **movem linhas que os Adendos 11, 14
e 15 tinham traçado**, e o registro é honesto: o que dizia "sem ano, a data é
deste ano" e "a recorrência não ordena" fica mais estreito, e as seções abaixo
dizem por quê.

## 1. Data sem ano é a ocorrência mais próxima, não sempre o ano corrente

**O defeito.** `soleDate` assumia o ano de hoje para toda data escrita sem ano.
Em setembro–dezembro isso lia `10/01` como **janeiro que passou há onze meses** —
e duas coisas saíam erradas de uma vez: pela ordem do Adendo 15 a tarefa subia ao
topo (data vencida), e o submenu "Lembrar" ficava cinza (`stillAhead` falso),
como se a data já tivesse acabado. Quem escrevia "comprar passagens 10/01" em
dezembro queria o janeiro que vem.

**A regra.** Sem ano, a data é a **ocorrência mais próxima** de hoje: entre o ano
corrente e o seguinte, a que deixar `dia/mês` mais perto.

| hoje | título | antes | agora |
|---|---|---|---|
| 21/08/2026 | `pagar 20/08` | 20/08/2026 (ontem) | 20/08/2026 — **igual**, é ontem |
| 20/12/2026 | `comprar 10/01` | 10/01/2026 (há 11 meses) | 10/01/2027 (em 3 semanas) |

O passado **recente** continua este ano — é o que impede o preço da regra de ser
cobrado de quem escreveu uma data de ontem. O que ela conserta é o passado
**distante**, que era lido como vencido quando quase sempre queria dizer o ano que
vem.

**O destaque não muda.** `matchesToday` (a pílula vermelha) já só comparava dia e
mês quando não há ano, então `20/08` acende em todo 20 de agosto, em qualquer ano.
O que a ocorrência decide é a **ordem** e o **lembrete**.

Definido por `ocorrenciaMaisProxima` em `src/lib/dates.ts`. Dois anos bastam (o
corrente cobre o passado recente e o futuro do ano; o seguinte, o começo de ano
por vir); não se olha `anoHoje - 1` porque uma data do ano passado nunca é a mais
próxima quando a do ano corrente existe. `29/02` num par de anos não bissextos
continua `null` — a mesma recusa de calendário do Adendo 11.

## 2. A recorrência não ordena nem lembra pela data do título

**O defeito.** Uma tarefa podia ter recorrência **e** uma data fixa no título. Ao
voltar a pendente, o título continuava com a data antiga — e ela, agora vencida,
prendia a tarefa no topo para sempre pela ordem do Adendo 15, com um sino que só
sabia dizer "o aviso já foi dado".

**A regra.** Uma tarefa que **repete** conta como **sem data**, em dois lugares e
pela mesma razão — a data escrita não avança com a recorrência, então tratá-la
como a próxima ocorrência seria uma promessa que o período não cumpre:

- **ordem** (`src/lib/order.ts`): a recorrente fica por criação, junto das sem
  data, e não pela data do título;
- **lembrete** (`TodoRow.tsx`, `handleSetReminder`): o submenu "Lembrar" fica
  cinza nela, como numa tarefa sem data. Um lembrete **herdado** (armado antes de
  a tarefa passar a repetir) continua cancelável — "Não lembrar" nunca desabilita.

A pílula da data **continua na linha**: nada é apagado do título, e a data segue
visível. O que muda é que ela deixa de ordenar e de agendar. É a linha do
PRODUCT.md (a recorrência não ordena) ficando literal.

## Definição de pronto (adicional)

- `npm run build` e `npm test` passam limpos.
- `10/01` escrito em 20/12 é lido como o janeiro que vem; `20/08` escrito em 21/08
  continua sendo ontem (fixado em `dates.test.ts`).
- Uma tarefa avulsa com `01/08` sobe ao topo; a MESMA data numa recorrente não
  sobe — fica por criação (fixado em `order.test.ts`).
- O submenu "Lembrar" fica cinza numa tarefa que repete, e continua abrindo para
  cancelar um lembrete herdado.
- Nada disto muda o modelo de dados: nenhum campo novo em `Todo`, nenhum comando
  novo, e a data continua sendo lida do título a cada renderização.

# Adendo 19 — organização e histórico (2026-12-15)

A ordem automática do Adendo 18 continua como padrão. A webview guarda somente
IDs e preferências de apresentação em `nocom.layout.v1`. A ordenação manual
é independente por aba e não altera `created_at`. Os grupos, na ordem, são
pendentes fixadas, demais pendentes e concluídas. Novas tarefas sem posição
entram depois das que já têm posição no mesmo grupo. Ao restaurar a ordem
automática, as fixações ficam. A busca não grava ordem manual.

O comando `clear_completed` mantém até 200 tarefas limpas em `history` no
`todos.json`. A ausência do campo significa histórico vazio. A recorrência
continua protegida da limpeza. Exportar e importar incluem o histórico e a
mesclagem dá precedência ao ID de uma tarefa ativa. Desfazer a limpeza remove
as cópias correspondentes do histórico. A remoção pelo × não arquiva.

- `list_history() → Todo[]` devolve só as arquivadas. A visão de histórico também
  inclui as concluídas que continuam nas listas.
- `reopen_todo({ id }) → Todo` reabre em uma transação, limpa `done_at` e
  preserva o ID. Se a aba original foi fechada, usa a aba ativa. Repetir
  a chamada não conclui a tarefa de novo.

# Adendo 20 — aparência, tamanho e movimento (2026-12-15)

- A janela é redimensionável. O padrão permanece 360 × 480. Os limites são
  360 × 420 e 820 × 1000 em pixels lógicos. A posição física continua em
  `janela.json` e o tamanho passa a ser salvo em `tamanho.json`.
- `resize_window({ largura, altura })` limita o pedido à área útil e reposiciona
  a janela para manter os controles acessíveis. O painel mede o tamanho efetivo.
- A webview guarda a escolha local de tema em `nocom.theme`. O padrão é
  `system`, com opções `light` e `dark`. A preferência é independente dos backups.
- Movimento reduzido desativa as viagens de linhas e abas, a compressão do
  checkbox e as transições espaciais entre lista e painéis.
