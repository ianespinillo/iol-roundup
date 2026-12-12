import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Brand } from "./brand";

function RoundupExample() {
  return (
    <div className="mt-10 max-w-sm rounded-lg border border-border bg-card p-5 shadow-[var(--shadow-lift)]">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs text-muted-foreground">Compra de ejemplo</p>
          <p className="fig mt-1 text-lg">Supermercado</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Pagás</p>
          <p className="fig mt-1 text-lg">$ 4.850,00</p>
        </div>
      </div>
      <div className="flex items-center justify-between py-4 text-sm">
        <span className="flex items-center gap-2 text-muted-foreground">
          <ArrowRight className="size-4" aria-hidden />
          Redondeo al millar
        </span>
        <span className="fig">$ 150,00</span>
      </div>
      <div className="rounded-md bg-primary px-4 py-3 text-primary-foreground">
        <p className="text-xs text-primary-foreground/70">Va a tu cuenta IOL</p>
        <p className="fig mt-1 text-2xl">$ 150,00</p>
      </div>
    </div>
  );
}

/** The split login/registro frame: the promise on paper, the form on the right. */
export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-paper-2 p-10 lg:flex xl:p-14">
        <Brand />
        <div className="max-w-lg">
          <h1 className="text-4xl font-semibold leading-[1.04] tracking-[-0.035em] text-ink xl:text-[3.4rem]">
            Invertí el vuelto de cada compra.
          </h1>
          <p className="mt-4 max-w-sm leading-relaxed text-muted-foreground">
            Redondeá lo que gastás con la tarjeta y llevá la diferencia a tu cuenta IOL. Sin
            planillas y sin pensarlo.
          </p>
          <RoundupExample />
        </div>
        <p className="text-xs text-muted-foreground">
          Tarjeta simulada para la demo. La cuenta de IOL es real.
        </p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-ink">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </main>
  );
}
