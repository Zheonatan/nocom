import { useEffect, useState } from "react";
import { Laptop, Moon, Sun } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "@/lib/i18n";
import { readTheme, saveTheme, type Theme } from "@/lib/theme";
import { Checkbox } from "@/components/ui/checkbox";

const themes = [
  ["system", Laptop],
  ["light", Sun],
  ["dark", Moon],
] as const;

const sizes = [[360, 480], [420, 560], [500, 680]] as const;

function measure() {
  const root = document.getElementById("root")!;
  return [root.clientWidth, root.clientHeight] as const;
}

export function Appearance({ round, onRound, compact, onCompact }: { round: boolean; onRound: () => void; compact: boolean; onCompact: () => void }) {
  const [theme, setTheme] = useState(readTheme);
  const [[width, height], setSize] = useState(measure);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(() => setSize(measure()));
    observer.observe(document.getElementById("root")!);
    return () => observer.disconnect();
  }, []);

  function choose(next: Theme) {
    try {
      saveTheme(next);
      setTheme(next);
      setError("");
    } catch {
      setError(t("view.storage"));
    }
  }

  async function resize(largura: number, altura: number) {
    setBusy(true);
    setError("");
    try {
      await invoke("resize_window", { largura, altura });
    } catch {
      setError(t("look.resizeError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="appearance" aria-labelledby="appearance-heading">
      <div className="flex items-center gap-2">
        <h2 id="appearance-heading" className="sr-only">{t("look.title")}</h2>
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={compact} onCheckedChange={onCompact} />
          {t("view.compact")}
        </label>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs">
        <Checkbox checked={round} onCheckedChange={onRound} />
        {t("prefs.round")}
      </label>
      <fieldset className="mt-2 grid grid-cols-3 gap-1.5">
        <legend className="sr-only">{t("look.theme")}</legend>
        {themes.map(([mode, Icon]) => (
          <label key={mode} className="theme-choice">
            <input type="radio" className="sr-only" name="theme"
              checked={theme === mode} onChange={() => choose(mode)} />
            <span className={`theme-sample sample-${mode}`} aria-hidden="true">
              <span /><span /><span />
            </span>
            <span className="flex items-center justify-center gap-1.5 text-xs font-medium">
              <Icon aria-hidden="true" className="size-3.5" />{t(`look.${mode}`)}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex items-center justify-between text-xs">
        <span id="window-size" className="font-medium">{t("look.size")}</span>
        <span className="text-micro tabular-nums text-muted-foreground">{width} × {height}</span>
      </div>
      <div role="group" aria-labelledby="window-size" className="size-choices mt-1.5 grid grid-cols-3 gap-1">
        {sizes.map(([w, h]) => (
          <button type="button" key={w} disabled={busy}
            aria-pressed={width === w && height === h}
            onClick={() => void resize(w, h)}>
            {w} × {h}
          </button>
        ))}
      </div>
      <p className="mt-1 text-micro text-muted-foreground">{t("look.drag")}</p>
      {error && <p role="alert" className="mt-1 text-micro text-destructive">{error}</p>}
    </section>
  );
}
