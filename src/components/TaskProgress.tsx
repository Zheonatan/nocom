import { t } from "@/lib/i18n";

export function TaskProgress({ done, total }: { done: number; total: number }) {
  const label = t("footer.progress", { done, total });
  return (
    <span className="task-progress" title={label} data-finished={total > 0 && done === total}>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true">
        <circle cx="10" cy="10" r="8" opacity=".22" />
        <circle cx="10" cy="10" r="8" pathLength="100" strokeDasharray="100"
          strokeDashoffset={total ? 100 * (1 - done / total) : 100} transform="rotate(-90 10 10)" />
        <path d="m6.5 10 2.4 2.4 4.7-5" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
