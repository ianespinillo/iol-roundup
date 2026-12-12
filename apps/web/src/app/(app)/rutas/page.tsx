"use client";

import type { Route } from "@iol-roundup/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useActivateRoute, useDeleteRoute, useRoutes, useSaveRoute } from "@/lib/api/hooks";
import { formatDateTime, residualLabel } from "@/lib/labels";

export default function RoutesPage() {
  const router = useRouter();
  const routes = useRoutes();
  const activate = useActivateRoute();
  const remove = useDeleteRoute();
  const save = useSaveRoute();
  const [deleting, setDeleting] = useState<Route | null>(null);

  const duplicate = ({ name, source, status, graph, residual, canvasState }: Route) =>
    save.mutate({
      route: {
        name: `${name} (copia)`.slice(0, 80),
        source,
        status,
        graph,
        residual,
        canvasState,
      },
    });

  return (
    <Page
      title="Rutas"
      description="Tus estrategias de asignación: la activa recibe el redondeo de cada compra."
      actions={
        <Button nativeButton={false} render={<Link href="/rutas/nueva" />}>
          Nueva ruta
        </Button>
      }
    >
      {routes.isError && <ErrorNote error={routes.error} />}
      {routes.isPending && <Loading />}
      {routes.data && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Origen</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Activa</TableHead>
                <TableHead>Hojas</TableHead>
                <TableHead>Saldo restante</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {routes.data.items.map((route) => (
                <TableRow key={route.id}>
                  <TableCell>
                    <Link
                      href={`/rutas/${route.id}`}
                      className="font-medium text-clay-deep underline underline-offset-4 hover:text-ink"
                    >
                      {route.name}
                    </Link>
                  </TableCell>
                  <TableCell>{route.source === "CHAT" ? "Chat" : "Manual"}</TableCell>
                  <TableCell>{formatDateTime(route.createdAt)}</TableCell>
                  <TableCell>{route.isActive ? <Badge>Activa</Badge> : "—"}</TableCell>
                  <TableCell className="fig">
                    {route.graph.nodes.filter((node) => node.type === "instrument").length}
                  </TableCell>
                  <TableCell>{residualLabel(route.residual)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                        Acciones
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => router.push(`/rutas/${route.id}`)}>
                          Abrir
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => duplicate(route)}>Duplicar</DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={route.isActive}
                          onClick={() => activate.mutate(route.id)}
                        >
                          Activar
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(route)}>
                          Borrar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {routes.data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7}>Todavía no tenés rutas.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar la ruta?</AlertDialogTitle>
            <AlertDialogDescription>
              Se va a borrar &quot;{deleting?.name}&quot;. Los movimientos anteriores no cambian.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) remove.mutate(deleting.id);
                setDeleting(null);
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
