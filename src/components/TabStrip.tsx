import { useReorder, type Move } from "@/hooks/use-reorder";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownWideNarrow, Plus, X } from "lucide-react";
import { InlineEdit } from "@/components/InlineEdit";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import {
  CLOSE_TAB_ARIA_SHORTCUT,
  CLOSE_TAB_SHORTCUT,
  NEW_TAB_ARIA_SHORTCUT,
  NEW_TAB_SHORTCUT,
  TAB_NAME_MAX_LENGTH,
  TAB_SHORTCUT_LIMIT,
  tabAriaShortcut,
  tabShortcut,
  type Tab,
} from "@/lib/todos";

type TabStripProps = {
  tabs: Tab[];
  onReorder: Move;
  onReset?: () => void;
  /**
   * Pendentes por aba (Adendo 13), para o `title` do chip: "Casa (⌘2) — 3
   * pendentes" responde sem trocar de aba a pergunta que fazia trocar. Pode
   * estar vazio (a leitura chega depois das abas, ou falhou): o chip então diz
   * só o nome, que é o que ele sempre disse — contagem é carona, não requisito.
   */
  counts: Record<string, number>;
  activeTabId: string | null;
  /** Id da aba em edição de nome, ou null. Vive no App: criar já entra em edição. */
  editingTabId: string | null;
  hidden?: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onClose: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onRename: (id: string, name: string) => void;
};

/**
 * Faixa de abas: uma linha só, ~28px de altura, logo abaixo da barra de título.
 *
 * A regra de layout que manda em tudo aqui é a do Adendo 1/5: **nada pode vazar
 * dos limites da janela**. Daí a divisão em duas partes — os chips ficam num
 * contêiner que rola na horizontal (`min-w-0` para ele poder ser menor que o
 * conteúdo), e o "+" fica FORA dele, fixo à direita. Com o "+" dentro da rolagem,
 * seis abas de nome longo o empurrariam para fora da vista, e criar uma aba
 * exigiria rolar até achar o botão.
 */
export function TabStrip({
  tabs,
  onReorder,
  onReset,
  counts,
  activeTabId,
  editingTabId,
  hidden,
  onSelect,
  onCreate,
  onClose,
  onStartEdit,
  onCancelEdit,
  onRename,
}: TabStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  /**
   * De que lados a faixa continua além da vista: `""`, `"start"`, `"end"` ou
   * `"both"`.
   *
   * **Abas invisíveis sem nenhuma pista era um defeito de descobribilidade, não de
   * estética.** O scroller tem ~306px úteis e um chip vai até 136px: com três ou
   * quatro abas de nome longo, as outras existem, respondem por atalho e por
   * clique — e nada na tela diz que elas estão lá. A barra de rolagem foi tirada de
   * propósito (ela comeria a altura do texto do chip numa faixa de 28px), então o
   * lugar dela precisava ser ocupado por outra coisa.
   *
   * O que ocupa é um esmaecimento nas beiradas (`mask-image` em index.css): sem
   * cor, sem sombra, sem borda e sem um pixel de altura a mais — as três coisas
   * que o DESIGN.md não deixa gastar aqui. Um chip cortado ao meio pelo degradê é
   * exatamente a leitura que se quer: "a faixa continua".
   */
  const [overflow, setOverflow] = useState("");

  // Fechar é escondido quando só há uma aba: o backend recusa fechar a última, e
  // oferecer um gesto que sempre falha é pior do que não oferecer.
  const closable = tabs.length > 1;

  /**
   * Mede o transbordo. Chamado no scroll, na troca de abas e no redimensionamento.
   *
   * A folga de 1px absorve a fração de pixel que a rolagem deixa no fim em telas
   * com escala não inteira: sem ela, uma faixa rolada até o limite ficaria com um
   * degradê à direita prometendo um chip que não existe.
   */
  const measure = useCallback(() => {
    const box = scrollerRef.current;
    if (!box) return;
    const start = box.scrollLeft > 1;
    const end = box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
    setOverflow(start && end ? "both" : start ? "start" : end ? "end" : "");
  }, []);

  // `tabs` inteiro nas dependências, e não só o tamanho: renomear uma aba muda a
  // largura do chip, e com ela se a faixa transborda ou não.
  useEffect(measure, [measure, tabs, editingTabId]);

  useEffect(() => {
    const box = scrollerRef.current;
    if (!box) return;
    // A faixa também muda de largura ao mostrar o controle de ordenação.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [measure]);

  // A aba ativa pode estar fora da parte visível da faixa — ao trocar pelo
  // teclado, e principalmente ao criar, que já entra em edição do nome: um campo
  // com foco fora da vista deixaria a digitação sem destino visível.
  useEffect(() => {
    if (activeTabId === null) return;
    const chip = scrollerRef.current?.querySelector<HTMLElement>(
      `[data-tab-id="${CSS.escape(activeTabId)}"]`,
    );
    chip?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // Rolar até a aba ativa muda de que lados a faixa continua.
    measure();
  }, [activeTabId, editingTabId, tabs.length, measure]);

  // A criação abre o editor imediatamente. Animar o contêiner mantém
  // a seleção do nome mesmo se o usuário começar a digitar durante a entrada.
  const knownTabs = useRef(new Set(tabs.map(tab => tab.id)));
  useLayoutEffect(() => {
    const created = editingTabId && !knownTabs.current.has(editingTabId);
    knownTabs.current = new Set(tabs.map(tab => tab.id));
    if (!created || hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const chip = scrollerRef.current?.querySelector<HTMLElement>(
      `[data-tab-id="${CSS.escape(editingTabId)}"]`,
    );
    chip?.animate([
      { opacity: 0, transform: "translateX(-6px) scale(.94)" },
      { opacity: 1, transform: "none" },
    ], { duration: 210, easing: "cubic-bezier(.2,.8,.25,1)" });
  }, [tabs, editingTabId, hidden]);

  // Só a tinta viaja. Texto, foco e alvos mudam imediatamente para a aba nova.
  const lastTab = useRef(activeTabId);
  useLayoutEffect(() => {
    const previous = lastTab.current;
    lastTab.current = activeTabId;
    if (!previous || previous === activeTabId || hidden || editingTabId ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = scrollerRef.current;
    const from = box?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(previous)}"]`);
    const fill = box?.querySelector<HTMLElement>(".tab-fill");
    if (!from || !fill) return;
    const a = from.getBoundingClientRect();
    const b = fill.getBoundingClientRect();
    if (!b.width || Math.abs(a.left - b.left) > 180) return;
    const slide = fill.animate([
      { transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` },
      { transform: "none" },
    ], { duration: 155, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" });
    return () => slide.cancel();
  }, [activeTabId, hidden, editingTabId]);

  const reorder = useReorder(tabs.map((tab) => tab.id), onReorder, true);
  return (
    <div className={hidden ? "hidden" : "flex h-7 shrink-0 items-center gap-1 px-3"}>
      {/* `no-scrollbar`: rola sem barra visível — uma barra numa faixa de 28px
          roubaria a altura do texto do chip; a rolagem acontece por gesto de
          trackpad ou pelo `scrollIntoView` acima.

          `role="group"`, e não `role="tablist"`: o padrão ARIA de abas promete
          navegação por setas e um painel associado, e prometer isso sem cumprir é
          pior para quem usa leitor de tela do que um grupo de botões honesto —
          que o Tab do teclado já percorre. */}
      <div
        {...reorder}
        ref={scrollerRef}
        role="group"
        aria-label={t("tabs.label")}
        data-overflow={overflow || undefined}
        onScroll={measure}
        // `h-full py-0.5`: o scroller ocupa os 28px da faixa e reserva 2px
        // acima e abaixo do chip de 24px. Não é estética — `overflow-x: auto`
        // faz o `overflow-y` computar como `auto` junto, e um scroller com a
        // altura exata do chip RECORTA o anel de foco, que é desenhado 2px por
        // fora da caixa. O anel existia no CSS e nunca aparecia na faixa de
        // abas; agora ele cabe dentro da área que rola.
        className="tab-scroller no-scrollbar flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5"
      >
        {tabs.map((tab, index) => {
          const active = tab.id === activeTabId;
          const editing = tab.id === editingTabId;
          // A tecla que salta até esta aba, se ela estiver entre as nove
          // primeiras. Vai para o `title` do chip: o atalho existe desde que a
          // faixa tem teclado, e um atalho que não aparece em lugar nenhum é um
          // atalho que só quem escreveu conhece.
          const shortcut =
            index < TAB_SHORTCUT_LIMIT ? tabShortcut(index + 1) : null;
          // O `title` do chip por inteiro: nome (com a tecla, nas nove
          // primeiras) e a contagem de pendentes quando ela já chegou. O
          // travessão é composição de código, como o `\n\n` da faixa de erro —
          // as duas metades continuam sendo frases do dicionário.
          const base =
            shortcut === null
              ? tab.name
              : t("tabs.withShortcut", { name: tab.name, shortcut });
          const pendentes = counts[tab.id];
          const chipTitle =
            pendentes === undefined
              ? base
              : `${base} — ${t("pending.count", { n: pendentes })}`;

          return (
            // `data-tab-id` também no ramo de edição: é a âncora do
            // `scrollIntoView`, e é justamente ao criar (que entra em edição) que
            // a aba precisa ser trazida à vista.
            <div
              key={tab.id}
              draggable={!editing && tabs.length > 1}
              data-sort-id={editing ? undefined : tab.id}
              data-tab-id={tab.id}
              className={
                editing
                  ? "shrink-0"
                  : [
                      "group/tab relative isolate flex h-6 max-w-[8.5rem] shrink-0 items-center rounded-md pl-2 text-xs transition-colors",
                      closable ? "pr-1.5" : "pr-2",
                      active
                        ? "font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/50",
                    ].join(" ")
              }
            >
              {active && !editing && <span className="tab-fill" aria-hidden="true" />}
              {editing ? (
                // Mesmo componente da edição de tarefa: Enter confirma, Escape
                // cancela, blur confirma, texto já selecionado.
                <InlineEdit
                  key={tab.id}
                  initial={tab.name}
                  maxLength={TAB_NAME_MAX_LENGTH}
                  label={t("tabs.rename")}
                  onCommit={(name) => onRename(tab.id, name)}
                  onCancel={onCancelEdit}
                  className="h-6 w-32 px-1.5 text-xs"
                />
              ) : (
                <>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => onSelect(tab.id)}
                    onDoubleClick={() => onStartEdit(tab.id)}
                    // F2 é o duplo clique do teclado. Sem isto, renomear uma aba
                    // era gesto exclusivo de mouse — o mesmo que o DESIGN.md
                    // proíbe ("esconder é permitido; tornar exclusivo de mouse,
                    // nunca"). `Enter` não serve aqui: ele já ativa o `onClick`
                    // que troca de aba.
                    onKeyDown={(e) => {
                      if (e.key === "F2") {
                        e.preventDefault();
                        onStartEdit(tab.id);
                      }
                    }}
                    // Nome inteiro no `title`: o chip trunca com reticências, e
                    // sem isto um nome de 40 caracteres ficaria ilegível. O atalho
                    // e a contagem de pendentes (Adendo 13) pegam carona no mesmo
                    // lugar — o `title` já tinha que existir, e é onde alguém
                    // procura quando quer saber o que é um chip.
                    title={chipTitle}
                    // O `title` acima é mouse-only; isto é o mesmo atalho na
                    // grafia da ARIA (`Meta+1`/`Control+1`), que o leitor de
                    // tela anuncia sem soletrar glifo (Adendo 12).
                    aria-keyshortcuts={
                      shortcut === null ? undefined : tabAriaShortcut(index + 1)
                    }
                    // Nome de aba é texto do usuário: renderiza na direção dele.
                    dir="auto"
                    // `h-full`: o botão ocupa a altura inteira do chip. Antes
                    // ele media só a altura do texto (16px) dentro de um chip de
                    // 24px, e os 4px de cima e de baixo eram zona morta — clicar
                    // na borda visível da aba não fazia nada. Inverte a Regra do
                    // Alvo Maior que o Desenho, que o resto do app cumpre.
                    className="flex h-full min-w-0 items-center truncate rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate">{tab.name}</span>
                    {pendentes !== undefined && (
                      <span aria-hidden className="ms-1 shrink-0 rounded-full bg-current/10 px-1 text-[10px] font-medium tabular-nums">{pendentes}</span>
                    )}
                  </button>
                  {closable && (
                    // Sempre visível na ativa; nas outras, no hover ou com foco
                    // de teclado — senão fechar viraria gesto só de mouse.
                    <button
                      type="button"
                      aria-label={t("tabs.close", { name: tab.name })}
                      // A aba ATIVA anuncia o `⌘W` (Adendo 13): é ela que a tecla
                      // fecha. Nas outras, a tecla não vale — anunciá-la ali
                      // ensinaria um atalho que faria outra coisa.
                      title={
                        active
                          ? t("tabs.closeHint", {
                              name: tab.name,
                              shortcut: CLOSE_TAB_SHORTCUT,
                            })
                          : t("tabs.close", { name: tab.name })
                      }
                      aria-keyshortcuts={
                        active ? CLOSE_TAB_ARIA_SHORTCUT : undefined
                      }
                      onClick={() => onClose(tab.id)}
                      className={[
                        // 16px DESENHADOS, 24px de alvo pelo pseudo-elemento —
                        // o mesmo recurso do checkbox, e o que a Regra do Alvo
                        // Maior que o Desenho manda. Com `size-6` o botão media
                        // os 24px inteiros do chip, então o fundo do hover
                        // cobria a altura toda da aba e o `×` parecia um bloco.
                        //
                        // `ml-1` (4px) e não `ml-0.5`: é a folga que o alvo
                        // invisível consome à esquerda. Com 2px, ele avançaria
                        // 2px sobre o botão do nome, e clicar na beirada direita
                        // do nome fecharia a aba em vez de selecioná-la.
                        //
                        // O hover pintava o token `background` a 60%, e trocou para
                        // `foreground/10`: o `background` não é a superfície onde este
                        // botão mora — ela é o `card` —, e os dois só são a mesma cor
                        // no tema claro. No escuro o `background` é MAIS escuro que o
                        // cartão, então o mesmo hover clareava num tema e escurecia no
                        // outro. Este
                        // `×` vive dentro de um chip que já é `muted`, que é o caso
                        // exato da Regra do Destaque que Sobrevive ao Fundo: a saída
                        // é densidade, e `foreground/10` é o valor que ela indica.
                        //
                        // `rounded-[4px]` e não `rounded-md`: é o raio do CHECKBOX, e
                        // é ele que vale aqui porque o desenho tem os mesmos 16px.
                        // Os 8px que a Regra do Raio Decrescente dá a "botões
                        // pequenos e ícones" são dimensionados para os 24px do
                        // `icon-xs`; em 16px eles consomem metade da caixa e o `×`
                        // passa a se ler como círculo — o mesmo motivo pelo qual o
                        // checkbox não usa um raio maior. Escrito com o valor à
                        // mostra, e não como o `rounded` pelado do Tailwind, que
                        // acerta os 4px por coincidência do padrão dele.
                        "relative ml-1 flex size-4 shrink-0 items-center justify-center rounded-[4px] outline-none transition-opacity after:absolute after:-inset-1 hover:bg-foreground/10 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "opacity-50 hover:opacity-100"
                          : "opacity-0 group-hover/tab:opacity-70 group-hover/tab:hover:opacity-100",
                      ].join(" ")}
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {onReset && (
        <Button type="button" variant="ghost" size="icon-xs" onClick={onReset}
          aria-label={t("view.reset")} title={t("view.reset")}>
          <ArrowDownWideNarrow className="size-3.5" />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        // O `aria-label` continua sendo só a ação; o atalho vive no `title`, que é
        // dica visual. Um nome acessível com a combinação dentro faria o leitor de
        // tela soletrar "⌘T" a cada passada de foco pelo botão.
        aria-label={t("tabs.new")}
        title={t("tabs.newHint", { shortcut: NEW_TAB_SHORTCUT })}
        // A grafia da ARIA para o mesmo atalho do `title` — ver o chip acima.
        aria-keyshortcuts={NEW_TAB_ARIA_SHORTCUT}
        onClick={onCreate}
        className="shrink-0"
      >
        <Plus className="size-3.5" />
      </Button>
    </div>
  );
}
