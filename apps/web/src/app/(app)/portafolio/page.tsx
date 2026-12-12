"use client";

import type { Earmark, Position } from "@iol-roundup/shared";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useEarmarks,
  usePortfolio,
  useQuote,
  useReleaseEarmark,
  useRoutes,
} from "@/lib/api/hooks";
import { formatCents } from "@/lib/money";
import { actualShares, compareWithRoute, unitProgress } from "@/lib/portfolio-math";

const percent = (basisPoints: number) =>
  `${(basisPoints / 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })} %`;

export default function PortfolioPage() {
  const portfolio = usePortfolio();

  return (
    <Page title="Portafolio">
      {portfolio.isError && <ErrorNote error={portfolio.error} />}
      {portfolio.isPending && <Loading />}
      {portfolio.data && (
        <>
          <p>
            Valor actual: <strong>{formatCents(portfolio.data.totalValueCents)}</strong> · Costo:{" "}
            {formatCents(portfolio.data.totalCostCents)}
          </p>
          <Positions positions={portfolio.data.positions} />
          <Distribution positions={portfolio.data.positions} />
          <RouteComparison positions={portfolio.data.positions} />
        </>
      )}
      <Earmarks />
    </Page>
  );
}

function Positions({ positions }: { positions: Position[] }) {
  const money = (cents: bigint | null) => (cents === null ? "Sin cotización" : formatCents(cents));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Símbolo</TableHead>
          <TableHead>Nominales</TableHead>
          <TableHead>Costo</TableHead>
          <TableHead>Valuación actual</TableHead>
          <TableHead>Resultado</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((position) => (
          <TableRow key={`${position.market}:${position.symbol}`}>
            <TableCell>{position.symbol}</TableCell>
            <TableCell>{position.quantity}</TableCell>
            <TableCell>{formatCents(position.costBasisCents)}</TableCell>
            <TableCell>{money(position.marketValueCents)}</TableCell>
            <TableCell>{money(position.resultCents)}</TableCell>
          </TableRow>
        ))}
        {positions.length === 0 && (
          <TableRow>
            <TableCell colSpan={5}>Todavía no tenés posiciones.</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function Distribution({ positions }: { positions: Position[] }) {
  if (positions.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Distribución por instrumento</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {[...actualShares(positions)].map(([symbol, share]) => (
          <div key={symbol} className="flex items-center gap-3">
            <span className="w-24">{symbol}</span>
            <Progress aria-label={symbol} value={share / 100} className="flex-1" />
            <span className="w-20 text-right">{percent(share)}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function RouteComparison({ positions }: { positions: Position[] }) {
  const routes = useRoutes();
  const active = routes.data?.items.find((route) => route.isActive);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Distribución real vs ruta activa</CardTitle>
      </CardHeader>
      <CardContent>
        {routes.isError && <ErrorNote error={routes.error} />}
        {routes.data && !active && <p>No tenés una ruta activa.</p>}
        {active && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Símbolo</TableHead>
                <TableHead>Real</TableHead>
                <TableHead>{active.name}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {compareWithRoute(positions, active.graph).map((row) => (
                <TableRow key={row.symbol}>
                  <TableCell>{row.symbol}</TableCell>
                  <TableCell>{percent(row.actual)}</TableCell>
                  <TableCell>{percent(row.target)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function Earmarks() {
  const earmarks = useEarmarks();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Saldos reservados</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {earmarks.isError && <ErrorNote error={earmarks.error} />}
        {earmarks.data?.items.length === 0 && <p>No hay saldos reservados.</p>}
        {earmarks.data?.items.map((earmark) => (
          <EarmarkRow key={earmark.id} earmark={earmark} />
        ))}
      </CardContent>
    </Card>
  );
}

function EarmarkRow({ earmark }: { earmark: Earmark }) {
  const quote = useQuote(earmark.symbol);
  const routes = useRoutes();
  const release = useReleaseEarmark();
  const price = quote.data ? (quote.data.askCents ?? quote.data.lastCents) : null;
  const source = routes.data?.items.find((route) => route.id === earmark.sourceRouteId);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-medium">{earmark.symbol}</span>
        <span>{formatCents(earmark.amountCents)}</span>
        {source && <span className="text-muted-foreground">Ruta: {source.name}</span>}
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={release.isPending}
          onClick={() => release.mutate(earmark.id)}
        >
          Liberar
        </Button>
      </div>
      {price === null ? (
        <p className="text-sm text-muted-foreground">
          {quote.isError ? "Sin cotización." : "Consultando cotización…"}
        </p>
      ) : (
        <>
          <Progress
            aria-label={`Progreso hacia 1 nominal de ${earmark.symbol}`}
            value={unitProgress(earmark.amountCents, price)}
          />
          <p className="text-sm text-muted-foreground">
            1 nominal cuesta aproximadamente {formatCents(price)}
          </p>
        </>
      )}
    </div>
  );
}
