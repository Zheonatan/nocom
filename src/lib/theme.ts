export type Theme = "system" | "light" | "dark";

const key = "nocom.theme";
const system = window.matchMedia("(prefers-color-scheme: dark)");

export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(key);
    if (value === "light" || value === "dark") return value;
  } catch { /* Sem preferências persistentes, acompanhar o sistema. */ }
  return "system";
}

function apply(theme: Theme) {
  const resolved = theme === "system" ? (system.matches ? "dark" : "light") : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(key, theme);
  apply(theme);
}

export function initializeTheme() {
  const sync = () => apply(readTheme());
  sync();
  system.addEventListener("change", sync);
  if (import.meta.hot) import.meta.hot.dispose(() => system.removeEventListener("change", sync));
}
