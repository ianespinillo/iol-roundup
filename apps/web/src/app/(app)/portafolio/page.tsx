"use client";

import type { IolPosition, Position } from "@iol-roundup/shared";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useIolAccount, useRoutes } from "@/lib/api/hooks";
import { formatCents, formatUsdCents } from "@/lib/money";
import { actualShares, compareWithRoute } from "@/lib/portfolio-math";

const percent = (value: number) =>
  `${value.toLocaleString("es-AR", { maximumFractionDigits: 2 })} %`;

const money = (cents: bigint, currency: string) =>
  currency === "USD" ? formatUsdCents(cents) : formatCents(cents);

const quantity = (value: number) =>
  value.toLocaleString("es-AR", { maximumFractionDigits: 4 });

/** Positions of the real IOL account, adapted to the shared `Position` shape. */
const asPosition = (position: IolPosition): Position => ({
  symbol: position.symbol,
  market: "bCBA",
  quantity: Math.round(position.quantity),
  costBasisCents: position.totalCostCents,
  marketPriceCents: position.currentPriceCents,
  marketValueCents: position.marketValueCents,
  resultCents: position.unrealizedPlCents,
});

export default function PortfolioPage() {
  const account = useIolAccount();

  return (
    <Page title="Portafolio">
      <p className="text-sm text-muted-foreground">
        Tenencias reales de tu cuenta IOL.
      </p>
      {account.isError && <ErrorNote error={account.error} />}
      {account.isPending && <Loading />}
      {account.data && (
        <>
          <p>
            Valor actual en IOL:{" "}
            <strong>{formatCents(account.data.totalMarketValueCents)}</strong> ·
            Posiciones: {account.data.positionsCount}
          </p>
          <Positions positions={account.data.positions} />
          <Distribution positions={account.data.positions} />
          <RouteComparison positions={account.data.positions} />
        </>
      )}
    </Page>
  );
}

function Positions({ positions }: { positions: IolPosition[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Símbolo</TableHead>
          <TableHead>Nombre</TableHead>
          <TableHead>Nominales</TableHead>
          <TableHead>Costo</TableHead>
          <TableHead>Precio</TableHead>
          <TableHead>Valuación</TableHead>
          <TableHead>Resultado</TableHead>
          <TableHead>Peso</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((position) => (
          <TableRow key={`${position.currency}:${position.symbol}`}>
            <TableCell className="font-medium">{position.symbol}</TableCell>
            <TableCell>{position.name}</TableCell>
            <TableCell>{quantity(position.quantity)}</TableCell>
            <TableCell>{money(position.totalCostCents, position.currency)}</TableCell>
            <TableCell>{money(position.currentPriceCents, position.currency)}</TableCell>
            <TableCell>{money(position.marketValueCents, position.currency)}</TableCell>
            <TableCell
              className={position.unrealizedPlCents < 0n ? "text-destructive" : undefined}
            >
              {money(position.unrealizedPlCents, position.currency)} (
              {percent(position.unrealizedPlPercent)})
            </TableCell>
            <TableCell>{percent(position.portfolioWeightPercent)}</TableCell>
          </TableRow>
        ))}
        {positions.length === 0 && (
          <TableRow>
            <TableCell colSpan={8}>
              No tenés posiciones en tu cuenta IOL.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function Distribution({ positions }: { positions: IolPosition[] }) {
  if (positions.length === 0) return null;
  const shares = actualShares(positions.map(asPosition));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Distribución por instrumento</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {[...shares].map(([symbol, share]) => (
          <div key={symbol} className="flex items-center gap-3">
            <span className="w-24">{symbol}</span>
            <Progress aria-label={symbol} value={share / 100} className="flex-1" />
            <span className="w-20 text-right">{percent(share / 100)}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function RouteComparison({ positions }: { positions: IolPosition[] }) {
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
              {compareWithRoute(positions.map(asPosition), active.graph).map((row) => (
                <TableRow key={row.symbol}>
                  <TableCell>{row.symbol}</TableCell>
                  <TableCell>{percent(row.actual / 100)}</TableCell>
                  <TableCell>{percent(row.target / 100)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
