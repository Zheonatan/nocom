import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, title, children }: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className="empty-state arrive mx-auto flex max-w-72 flex-col items-center px-3 text-center text-balance">
      <span aria-hidden="true" className="empty-symbol">
        <Icon className="size-5" strokeWidth={1.6} />
      </span>
      <p className="mt-3 text-body font-semibold tracking-tight text-foreground">{title}</p>
      <div className="mt-1.5 text-xs leading-5 wrap-anywhere text-muted-foreground">{children}</div>
    </div>
  );
}
