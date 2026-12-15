import { Inbox, ListPlus } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { t } from "@/lib/i18n";
import { isLinux, TRAY_PLACE } from "@/lib/todos";

/**
 * No Linux, a via de volta que o sistema garante é a barra de tarefas (Adendo
 * 12: `skipTaskbar: false` lá) — a bandeja pode nem existir (GNOME sem a
 * extensão AppIndicator). As três frases de volta trocam de chave por
 * plataforma, resolvido uma vez na carga do módulo como `TRAY_PLACE` faz.
 */
const LINUX = isLinux();

/**
 * A lista vazia — o único lugar da janela com espaço de sobra, e o único que pode
 * gastar os 24px de respiro que o resto da interface não tem.
 *
 * **São dois estados vazios, não um.** A diferença não é cosmética: eles falam
 * com pessoas que sabem coisas diferentes.
 *
 * - `firstRun`: acabou de instalar e não leu nada sobre o app. Precisa sair
 *   daqui sabendo as duas vias de volta, porque a janela vive escondida e uma
 *   janela sem decoração, fora da taskbar, é irrecuperável para quem não sabe
 *   trazê-la de volta.
 * - Depois: limpou a lista, ou criou uma aba. Já acrescentou tarefa antes, então
 *   repetir "escreva acima e aperte Enter" seria explicar o óbvio. Fica só o
 *   atalho, que é a única coisa que ainda vale ser lembrada.
 *
 * **E cada um tem uma segunda forma, para quando o atalho está morto (Adendo
 * 12).** `shortcutActive: false` significa que o sistema recusou a combinação —
 * outro aplicativo a tomou, ou a sessão não registra atalho global. Ensinar a
 * tecla em tinta e peso 500 nesse estado seria ensinar exatamente a instrução
 * que falha no primeiro Escape. A hierarquia inverte: a via em tinta passa a ser
 * o ícone da bandeja, e a frase em névoa diz o que houve e aponta a engrenagem.
 *
 * **Nada aqui ocupa altura permanente.** O bloco inteiro desaparece na primeira
 * tarefa, e é essa a razão de o ensino da volta continuar na faixa de aviso
 * (`onboarding.roundTrip`): a instrução tem que sobreviver ao instante em que
 * este componente sai da tela.
 *
 * `arrive` nos dois ramos: este bloco entra no lugar exato de onde a última
 * tarefa acabou de sair, e é a mesma animação com que uma linha nova aparece
 * (`useFlipRows`) e com que a lista de outra aba se instala. Tudo que passa a
 * ocupar a área da lista chega igual — ver o bloco MOVIMENTO em index.css.
 */
/**
 * `shortcut` chega por prop, e não de uma constante importada: a combinação é
 * escolha do usuário desde o Adendo 9, e quem a conhece é o `App` (que a pediu ao
 * backend na carga inicial). Uma constante aqui voltaria a prometer `⌃⌥T` a quem
 * trocou a tecla — e é justamente esta a tela que ensina a via de volta.
 * `shortcutActive` vem da mesma leitura, pela mesma razão.
 */
export function EmptyList({
  firstRun,
  shortcut,
  shortcutActive,
}: {
  firstRun: boolean;
  shortcut: string;
  shortcutActive: boolean;
}) {
  return (
    <EmptyState icon={firstRun ? ListPlus : Inbox}
      title={t(firstRun ? "look.welcome" : "look.empty")}>
      <p>{t(firstRun ? "empty.firstRunAction" : "look.prompt")}</p>
      {shortcutActive ? (
        <>
          <p className="mt-3 text-foreground">
            {t(firstRun ? "empty.wayBackShortcut" : "empty.hint", { shortcut })}
          </p>
          {firstRun && <p className="mt-1">
            {t(LINUX ? "empty.wayBackTrayLinux" : "empty.wayBackTray", { place: TRAY_PLACE })}
          </p>}
        </>
      ) : (
        <>
          <p className="mt-3 text-foreground">
            {t(LINUX ? "empty.wayBackTrayPrimaryLinux" : "empty.wayBackTrayPrimary", { place: TRAY_PLACE })}
          </p>
          <p>{t("empty.shortcutTaken", { shortcut })}</p>
        </>
      )}
    </EmptyState>
  );
}
