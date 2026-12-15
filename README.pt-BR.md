<div align="center">

<img src="assets/marca/nocom.svg" alt="" width="96" height="96">

# NoCom

**Uma lista de tarefas que vive por cima do seu trabalho.**

Aparece com um atalho de teclado, some com `Escape`, e guarda tudo no seu
computador. Sem conta, sem nuvem, sem sincronização.

[English](README.md) · **Português**

[![Download](https://img.shields.io/github/v/release/Zheonatan/nocom?label=download&style=for-the-badge)](https://github.com/Zheonatan/nocom/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Zheonatan/nocom/ci.yml?style=for-the-badge&label=CI)](https://github.com/Zheonatan/nocom/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/github/license/Zheonatan/nocom?style=for-the-badge&label=licen%C3%A7a)](LICENSE)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Apoiar-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/zheos)

<!-- Duas fotos da mesma janela, uma por tema, e o GitHub escolhe pela
     `prefers-color-scheme` de quem está lendo -- o app segue o tema do sistema, e
     uma foto clara num README escuro anunciaria um app que ele não é. O PNG tem
     fundo transparente, então o canto arredondado da janela assenta nos dois. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/telas/janela-escura.png">
  <img src="assets/telas/janela-clara.png" width="420"
       alt="A janela do NoCom: as abas Trabalho e Casa, um campo de nova tarefa e
            sete tarefas. Duas têm a data numa coluna à direita, e a de hoje está
            destacada em vermelho.">
</picture>

</div>

---

## O problema

Você está no meio de outra coisa — código, planilha, reunião — e lembra de uma
tarefa. Anotar não deveria custar trocar de aplicativo, esperar carregamento e
perder o fio da meada.

O NoCom existe para esse instante. O ciclo completo é:

```
⌃⌥T  →  digitar  →  Enter  →  ⌃⌥T
```

Dois segundos, a mão nunca sai do teclado.

## Baixar

### macOS — pelo Homebrew (recomendado)

```sh
brew tap Zheonatan/tap
brew trust --cask Zheonatan/tap/nocom
brew install --cask nocom
```

Atualizar depois é só `brew upgrade --cask nocom`.

**Uma ressalva antes de instalar:** o `brew` carimba quarentena em tudo que
instala, então na primeira abertura o macOS vai bloquear o NoCom e oferecer
"Mover para o Lixo". Não clique nesse botão — a explicação e o comando de uma
linha que resolve estão em
[Primeira execução](#primeira-execução-o-aviso-do-sistema).

**Por que o `brew trust`?** Sem ele o `brew` recusa a instalação com
*"Refusing to load cask from untrusted tap"*. Não é sinal de problema com o
NoCom: desde o Homebrew 6 qualquer repositório que não seja oficial exige que
você diga explicitamente que confia nele, uma vez, antes do primeiro uso. O
comando acima confia **apenas neste cask** — nada mais que eu publicar no tap
entra de carona.

### Windows — pelo winget (recomendado)

```sh
winget install Zheonatan.NoCom
```

Atualizar depois é só `winget upgrade Zheonatan.NoCom`.

**Por aqui o SmartScreen não aparece.** O aviso *"o Windows protegeu seu PC"* vem
de uma marca que o **navegador** carimba em todo arquivo baixado; o winget baixa
e executa o instalador por fora do navegador, conferindo o `sha256` publicado no
manifesto. Baixando o `.exe` na mão o aviso continua — e a causa é a mesma de
sempre: o instalador ainda não é assinado. Veja
[Primeira execução](#primeira-execução-o-aviso-do-sistema).

### Download direto

| Sistema | Arquivo |
| --- | --- |
| **macOS** (Apple Silicon) | [NoCom_0.8.0_aarch64.dmg](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom_0.8.0_aarch64.dmg) |
| **macOS** (Intel) | [NoCom_0.8.0_x64.dmg](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom_0.8.0_x64.dmg) |
| **Windows** | [NoCom_0.8.0_x64-setup.exe](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom_0.8.0_x64-setup.exe) |
| **Linux** (.deb) | [NoCom_0.8.0_amd64.deb](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom_0.8.0_amd64.deb) |
| **Linux** (.rpm) | [NoCom-0.8.0-1.x86_64.rpm](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom-0.8.0-1.x86_64.rpm) |
| **Linux** (AppImage) | [NoCom_0.8.0_amd64.AppImage](https://github.com/Zheonatan/nocom/releases/download/v0.8.0/NoCom_0.8.0_amd64.AppImage) |

Todas as versões estão sempre em [Releases](https://github.com/Zheonatan/nocom/releases).

### Primeira execução: o aviso do sistema

O app **não é assinado com um certificado de desenvolvedor pago**, e no macOS
também não é notarizado pela Apple, então seu sistema vai avisar que não
conhece o programa. É esperado. No Windows acontece uma vez só; no macOS, uma
vez por instalação pelo `brew` — o porquê está logo abaixo.

<details>
<summary><b>macOS</b> — o sistema bloqueia a primeira abertura</summary>

> **Não foi possível abrir o "NoCom" — a Apple não consegue verificar se ele
> está livre de malware.**
>
> ou, nas versões anteriores:
>
> **"NoCom" está danificado e não pode ser aberto. Você deve movê-lo para o
> Lixo.**

**Nunca clique em "Mover para o Lixo"** — esse botão apaga o app.

O NoCom sai do build com uma assinatura *ad-hoc*: ela é válida e sela o pacote,
mas não tem um certificado de desenvolvedor por trás, e o app não é notarizado
pela Apple. O Gatekeeper então bloqueia a primeira abertura. Um comando resolve,
tirando a marca de quarentena que o download deixou:

```sh
xattr -dr com.apple.quarantine "/Applications/NoCom.app"
```

Depois disso ele abre normalmente. Sem terminal também dá: em **Ajustes do
Sistema › Privacidade e Segurança**, role até o fim e clique em **Abrir Mesmo
Assim** no aviso sobre o NoCom, uma vez por instalação.

**Sobre a segunda mensagem:** o app não estava danificado, nem o download vinha
corrompido. O build saía com uma assinatura incompleta, que o Gatekeeper
reprovava antes mesmo de avaliar a política — e "danificado" é a frase que o
macOS usa nesse caso. O `xattr` acima resolve os dois.

**Instalando pelo Homebrew, repita esse comando a cada `brew upgrade`.** Quem
carimba a quarentena é o próprio `brew`, em toda instalação, e desde o Homebrew
6 não há como desligar: o `--no-quarantine` foi removido e não tem substituto.
Atualizar de dentro do app não passa por isso — o app troca o próprio pacote
sem carimbar nada, e é por isso que ele é o caminho mais liso no macOS.
</details>

<details>
<summary><b>Windows</b> — "o Windows protegeu seu PC"</summary>

Clique em **Mais informações** e depois em **Executar assim mesmo**.

Quem avisa é o SmartScreen, e ele avisa porque o instalador não é assinado com
um certificado Authenticode — uma assinatura que custa por ano e que o projeto
ainda não tem. Não é um defeito do arquivo nem sinal de que algo foi detectado:
é o Windows dizendo que não conhece quem assinou, e ninguém assinou.

Para pular o aviso de vez, instale
[pelo winget](#windows--pelo-winget-recomendado).
</details>

## Atualizar

Abra a engrenagem dentro do app e clique em **Verificar se há versão nova**. Se
houver, o botão passa a oferecer **Atualizar e reiniciar**: o app baixa a versão
nova, confere a assinatura, se substitui e volta sozinho. Você não precisa achar
a release, escolher o arquivo da sua arquitetura, arrastar para `/Applications`
nem repetir o `xattr`.

Não há verificação automática, de propósito — ver
[Suas tarefas ficam com você](#suas-tarefas-ficam-com-você).

No Windows há um passo visível a mais: o app fecha, o instalador aparece com uma
barra de progresso por alguns segundos e o app volta sozinho. É assim porque um
programa em execução não pode se sobrescrever no Windows — não pede senha nem
confirmação, e não passa pelo aviso do SmartScreen.

Duas ressalvas honestas:

- **No Linux só o AppImage se atualiza.** Quem instalou pelo `.deb` ou pelo
  `.rpm` continua atualizando pelo gerenciador de pacotes: o botão vai dizer que
  não conseguiu verificar, e nada no app é alterado.
- **Pelo Homebrew, os dois caminhos funcionam, mas não custam o mesmo.**
  Atualizar de dentro do app deixa o `brew` achando que você está na versão
  anterior até o próximo `brew upgrade --cask nocom`, que apenas reinstala a
  mesma versão. Nada quebra, e suas tarefas não estão em `/Applications`. Só
  que **todo `brew upgrade` recarimba a quarentena**, e aí o macOS volta a
  bloquear o app até você repetir o `xattr -dr com.apple.quarantine`. Pelo
  botão de dentro do app isso não acontece.
- **Pelo winget vale o mesmo.** Atualizar de dentro do app deixa o
  `winget upgrade` achando que há uma versão nova por instalar até você rodá-lo
  uma vez. Ele reinstala a mesma versão, e nada se perde.

## Usando

Abra o app uma vez. A partir daí ele fica em segundo plano, no ícone da bandeja.

| Ação | Como |
| --- | --- |
| Mostrar / esconder a janela | `⌃⌥T` no macOS, `Ctrl+Alt+T` no Windows e Linux |
| Esconder a janela | `Escape` |
| Criar tarefa | digite e `Enter` |
| Concluir tarefa | clique no círculo |
| Trazer de volta sem o teclado | clique no ícone da bandeja |
| Ver quantas faltam sem abrir | passe o mouse no ícone da bandeja |
| Trocar o atalho | engrenagem, dentro do app |
| Anotar uma data | escreva no título: `pagar boleto 20/08` |

### Abas são contextos

Trabalho, casa, um projeto específico. Cada aba é uma lista separada, criada e
nomeada no mesmo gesto — sem diálogo, sem tela nova. A aba em que você estava
continua aberta na próxima vez.

### A data que você escreveu

Escreva a data no meio do texto, como faria num papel: **pagar boleto 20/08**. O app
reconhece a data, destaca ela e — quando ela está no fim do título — leva para uma
**coluna à direita**, deixando o texto à esquerda:

```
☐ pagar boleto              20/08
☐ TESTE                     19/10
☐ reuniao 19/10 com o time
```

Toda data fica com um destaque cinza. **No dia dela, o destaque fica vermelho pastel** —
e volta ao cinza no dia seguinte, sozinho, mesmo com o app semanas aberto.

**Tarefas com data sobem na lista.** Entre as pendentes, as que têm data ficam acima
das que não têm, da mais próxima para a mais distante — concluídas continuam no fim,
na ordem em que foram criadas.

A data só vai para a direita quando o título tem **uma** data e ela está no **fim**. Data
no meio de uma frase, ou duas datas na mesma tarefa ("de 19/10 a 25/10"), ficam onde
estão, com o texto intacto — o app nunca reescreve o que você digitou.

Vale `20/08`, `20/08/26` e `20/08/2026`, com um ou dois dígitos (`6/9` funciona). A ordem
de dia e mês é a do **formato regional do seu sistema**, não a do idioma: quem usa o
sistema em inglês morando no Brasil continua escrevendo `20/08`.

Sem ano, o app entende a **data mais próxima**: `10/01` escrito em dezembro é o janeiro
que vem, e não o que já passou.

Duas coisas que ele **não** faz: não avisa quando a data passa, e a data de ontem tem a
mesma cor da de amanhã — a cor marca coincidência, não atraso. Não é prazo — ver
[O que ele não é](#o-que-ele-não-é).

### Nada se perde por acidente

Todo gesto destrutivo — remover tarefa, fechar aba, limpar concluídas — pode ser
desfeito na hora. Nunca há caixa de confirmação no caminho.

### Organização e histórico

- Arraste abas e tarefas para mudar a ordem. Com foco na aba, use **Alt + ←/→**.
  Com foco na tarefa, use **Alt + ↑/↓**. No Mac, Alt é Option.
- A primeira mudança de posição ativa a ordem manual daquela aba. Use o botão de
  ordenação ao lado de **+** para voltar à ordem automática por data. A busca
  mantém a ordem da aba e desativa o arrasto de tarefas.
- No menu de contexto da tarefa, escolha **Fixar no topo** ou use **Alt + P**.
  Arraste dentro de cada grupo de fixadas, demais pendentes ou concluídas.
- Solte uma tarefa sobre outra aba para transferi-la. Use **Esc** durante o
  arraste para cancelar ou **Desfazer** depois de soltar. A lista rola nas bordas.
- A barra sob **Desfazer** mostra o tempo restante. Passe o mouse sobre o
  aviso ou leve o foco até ele para pausar a contagem. Os detalhes de um erro
  permanecem abertos até você fechá-los.
- O anel no rodapé mostra a proporção de tarefas concluídas da aba atual.
  Com uma tarefa em foco, use **Home** e **End** para ir à primeira ou à
  última tarefa visível.
- O número em cada aba indica as pendências. Clique em **Concluídas** para
  recolher ou expandir esse grupo. Cada aba lembra sua escolha.
- **Configurações → Notificações** reúne os lembretes futuros de todas as abas.
  Selecione um lembrete para abrir a tarefa.
- Em **Configurações → Aparência**, escolha caixas de seleção circulares.
  Ative **Modo compacto** para reduzir o espaço entre linhas.
  O dispositivo guarda a ordem, as fixações e a densidade fora do arquivo exportado.
- O ícone de camadas abre **Todas as abas**. Selecione uma pendência para ir até ela.
  Em **Histórico**, clique em **Reabrir** para devolver a tarefa às pendências.

**Limpar concluídas** guarda até 200 tarefas limpas, além das concluídas ainda
nas listas. O histórico acompanha as exportações e os backups. Se a aba de origem
foi fechada, a tarefa reabre na aba ativa. A remoção individual pelo **×** não
adiciona itens ao histórico. Tarefas limpas antes desta versão não são recuperadas
automaticamente.

## O que ele não é

Um não-objetivo é tão parte do produto quanto uma funcionalidade. O NoCom
não tem prazos, prioridades, subtarefas, etiquetas, anexos, colaboração nem
sincronização. Ele não vai virar um gerenciador de projetos.

**"Sem prazos" continua valendo mesmo com a coluna de datas.** O app **lê** a data que
você escreveu e diz "é hoje" no dia certo. Ele não **gerencia** vencimento: não avisa
quando passa, não conta os dias que faltam e não tem campo "para quando". O que ele faz
com a data, além de mostrar, é **ordenar a exibição**: pendente com data fica acima das
sem data, da mais próxima para a mais distante.

O vermelho marca **coincidência, não urgência** — é o dia da data, não "atrasado". Uma
data de ontem fica cinza, igual a uma de amanhã, porque o app não guarda data nenhuma
para poder comparar depois.

## Suas tarefas ficam com você

O arquivo principal fica no seu computador.

| Sistema | Onde |
| --- | --- |
| macOS | `~/Library/Application Support/com.nocom.app/todos.json` |
| Windows | `%APPDATA%\com.nocom.app\todos.json` |
| Linux | `~/.local/share/com.nocom.app/todos.json` |

O NoCom guarda até **sete versões locais** em JSON na pasta `backups` ao lado de
`todos.json`. Uma alteração salva de tarefas ou abas gera uma cópia. Trocar a
aba ativa não gera outra. Para recuperar uma exclusão, abra **Configurações →
Dados e backups → Backups…** e escolha uma cópia anterior. O número maior indica a mais recente.
A importação acrescenta itens ausentes e não sobrescreve os que têm o mesmo ID.
As cópias podem conter tarefas apagadas. Para se proteger de perda do disco,
use **Exportar…** e guarde o arquivo em outro dispositivo.

Cada aba mantém seus rascunhos na memória até o encerramento do app. Se o
salvamento falhar enquanto você escreve, use **Alternar rascunho** para acessar
os textos pendentes. Os rascunhos não entram nos backups.

Sem telemetria e sem conta. A **única** requisição de rede que o app faz é a
verificação de atualização, e ela sai de um clique seu dentro da engrenagem —
nunca na abertura, nunca por temporizador, nunca em segundo plano. Sem esse
clique, nada sai desta máquina.

Para levar suas tarefas para outra máquina, copie esse arquivo.

### Aparência e tamanho

Em **Configurações → Aparência**, escolha **Sistema**, **Claro** ou **Escuro**.
A opção Sistema acompanha as mudanças do computador. O idioma continua automático.
A janela abre com 360 × 480 por padrão. Escolha uma das três medidas ou arraste
o canto inferior direito para ajustar livremente. O NoCom lembra o tamanho
e a posição, separados das tarefas. As animações respeitam a preferência
de movimento reduzido do sistema.

## Para desenvolvedores

Tauri v2 (Rust) + React 19 + TypeScript + Tailwind + shadcn/ui.

```sh
npm install
npm run tauri dev
```

O resto — pré-requisitos, testes, o pipeline de imagens e como uma versão é
publicada — está no [`DEVELOPMENT.md`](DEVELOPMENT.md). Documentos do projeto:
[`PRODUCT.md`](PRODUCT.md) (o que o produto é e por quê),
[`CONTRACT.md`](CONTRACT.md) (comportamento normativo e fronteira IPC),
[`DESIGN.md`](DESIGN.md) (decisões de interface) e o
[`CHANGELOG.md`](CHANGELOG.md) (o que cada versão mudou). Como contribuir está
no [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Estado do projeto

Versão 0.8.0 — funcional e em uso, mas ainda não assinado pela Apple nem pela
Microsoft, e o ícone empacotado é provisório. Encontrou algo estranho?
[Abra uma issue](https://github.com/Zheonatan/nocom/issues).

## Apoiar

O NoCom é gratuito, sem conta, sem nuvem e sem telemetria — e vai continuar
assim. Se ele te economiza alguns segundos por dia e você quiser retribuir —
por Pix no LivePix, ou por cartão no Ko-fi:

<a href="https://livepix.gg/zheo">
  <img alt="Apoiar via LivePix" src="https://img.shields.io/badge/LivePix-Apoiar%20o%20projeto-14539A?style=for-the-badge&logo=pix&logoColor=white" />
</a>
<a href="https://ko-fi.com/zheos">
  <img alt="Apoiar via Ko-fi" src="https://img.shields.io/badge/Ko--fi-Apoiar%20o%20projeto-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white" />
</a>

Contribuir com código, relatar um bug ou só contar como você usa o app vale o
mesmo. Nada aqui é atrás de paywall.
