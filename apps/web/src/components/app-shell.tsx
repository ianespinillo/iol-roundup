"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/api/hooks";
import { clearToken, readToken, subscribeToken } from "@/lib/session";
import { Loading } from "./feedback";

const LINKS = [
  ["/dashboard", "Inicio"],
  ["/compras", "Hacer compras"],
  ["/rutas", "Rutas"],
  ["/movimientos", "Movimientos"],
  ["/portafolio", "Portafolio"],
  ["/tarjeta", "Tarjeta"],
  ["/estrategia", "Estrategia"],
  ["/operar", "Operar"],
] as const;

function Nav() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();

  return (
    <header className="flex flex-wrap items-center gap-1 border-b px-4 py-2">
      <span className="mr-3 font-semibold">IOL Roundup</span>
      <nav className="flex flex-wrap gap-1">
        {LINKS.map(([href, label]) => (
          <Button key={href} variant="ghost" size="sm" nativeButton={false} render={<Link href={href} />}>
            {label}
          </Button>
        ))}
        {me.data?.user.role === "ADMIN" && (
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/admin" />}>
            Administración
          </Button>
        )}
      </nav>
      <div className="ml-auto flex items-center gap-2 text-sm">
        {me.data && <span className="text-muted-foreground">{me.data.user.firstName}</span>}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            clearToken();
            client.clear();
            router.replace("/login");
          }}
        >
          Salir
        </Button>
      </div>
    </header>
  );
}

/** Frame of every private screen. Nothing renders until a token is known. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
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
    <>
      <Nav />
      <main className="flex min-h-0 flex-1 flex-col">{children}</main>
    </>
  );
}
