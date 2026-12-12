"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  CreditCard,
  Home,
  LogOut,
  Menu,
  PieChart,
  ShoppingBag,
  SlidersHorizontal,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMe } from "@/lib/api/hooks";
import { clearToken, readToken, subscribeToken } from "@/lib/session";
import { Brand } from "./brand";
import { Loading } from "./feedback";

const LINKS = [
  { href: "/dashboard", label: "Inicio", icon: Home },
  { href: "/compras", label: "Hacer compras", icon: ShoppingBag },
  { href: "/rutas", label: "Rutas", icon: Workflow },
  { href: "/movimientos", label: "Movimientos", icon: ArrowLeftRight },
  { href: "/portafolio", label: "Portafolio", icon: PieChart },
  { href: "/tarjeta", label: "Tarjeta", icon: CreditCard },
  { href: "/estrategia", label: "Estrategia", icon: SlidersHorizontal },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const me = useMe();

  return (
    <nav aria-label="Secciones" className="flex flex-col gap-1">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted/70 hover:text-ink"
            }`}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
      {me.data?.user.role === "ADMIN" && (
        <Link
          href="/admin"
          aria-current={isActive(pathname, "/admin") ? "page" : undefined}
          onClick={onNavigate}
          className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
            isActive(pathname, "/admin")
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted/70 hover:text-ink"
          }`}
        >
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
          Administración
        </Link>
      )}
    </nav>
  );
}

function Account({ onDone }: { onDone?: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const initial = me.data?.user.firstName?.[0]?.toUpperCase() ?? "?";

  return (
    <div className="mt-auto border-t border-border px-4 py-4">
      <div className="flex items-center gap-3 px-1 pb-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">
            {me.data ? me.data.user.firstName : "Tu cuenta"}
          </p>
          <p className="truncate text-xs text-muted-foreground">Cuenta IOL</p>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full justify-start"
        onClick={() => {
          clearToken();
          client.clear();
          onDone?.();
          router.replace("/login");
        }}
      >
        <LogOut className="size-4" aria-hidden />
        Salir
      </Button>
    </div>
  );
}

/** Frame of every private screen. Nothing renders until a token is known. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  // `undefined` while prerendering and hydrating, `null` when signed out.
  const token = useSyncExternalStore<string | null | undefined>(
    subscribeToken,
    readToken,
    () => undefined,
  );

  useEffect(() => {
    if (token === null) router.replace("/login");
  }, [token, router]);

  if (!token) return <Loading />;

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-sidebar lg:flex">
        <div className="px-6 pt-7 pb-8">
          <Brand />
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Invertí el vuelto de cada compra.
          </p>
        </div>
        <div className="px-3">
          <NavList />
        </div>
        <Account />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-background px-4 py-3 lg:hidden">
          <Brand compact />
          <Button
            variant="outline"
            size="icon"
            aria-label="Abrir menú"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="size-5" aria-hidden />
          </Button>
        </header>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-72 bg-sidebar p-0">
            <SheetHeader className="px-6 pt-7 pb-6">
              <SheetTitle className="sr-only">Menú</SheetTitle>
              <Brand />
            </SheetHeader>
            <div className="px-3">
              <NavList onNavigate={() => setMenuOpen(false)} />
            </div>
            <div className="mt-auto">
              <Account onDone={() => setMenuOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
