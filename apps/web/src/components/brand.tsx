import Link from "next/link";

/** The one wordmark. `compact` for the mobile top bar. */
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/dashboard"
      className="inline-flex items-baseline gap-2 outline-none"
      aria-label="Redondeo, ir al inicio"
    >
      <span
        className={
          compact
            ? "font-heading text-xl font-semibold tracking-[-0.03em] text-ink"
            : "font-heading text-2xl font-semibold tracking-[-0.03em] text-ink"
        }
      >
        Redondeo
      </span>
      <span className="rounded-full border border-rule-strong px-2 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
        IOL
      </span>
    </Link>
  );
}
