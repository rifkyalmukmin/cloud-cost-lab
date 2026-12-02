import type { ReactNode } from "react";

export function PageFrame({
  kicker,
  title,
  description,
  children,
}: {
  kicker?: string;
  title?: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {title ? (
        <header className="mb-6">
          {kicker ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
              {kicker}
            </p>
          ) : null}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          ) : null}
        </header>
      ) : null}
      {children}
    </main>
  );
}
