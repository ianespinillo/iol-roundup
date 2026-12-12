"use client";

import type { IolPosition, Position } from "@iol-roundup/shared";
import { Amount, Data, ErrorNote, Loading, Page } from "@/components/feedback";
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
import {
  useEarmarks,
  useIolAccount,
  useRoutes,
  useWalletBalances,
} from "@/lib/api/hooks";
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
  const balances = useWalletBalances();
  const earmarks = useEarmarks();

  const invested = account.data?.totalMarketValueCents ?? 0n;
  const accumulated = balances.data
    ? balances.data.investableCents +
      balances.data.reservedCents +
      balances.data.carryOverCents +
      balances.data.earmarkedCents
    : null;

  return (
    <Page
      title="Portafolio"
      description="Lo invertido en tu cuenta IOL y el redondeo que todavía está acumulado."
    >
      {account.isError && <ErrorNote error={account.error} />}
      {balances.isError && <ErrorNote error={balances.error} />}
      {(account.isPending || balances.isPending) && <Loading />}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">Invertido</CardTitle>
          </CardHeader>
          <CardContent>
            <Amount>{formatCents(invested)}</Amount>
            <p className="mt-1 text-sm text-muted-foreground">
              Valor de mercado de las posiciones de IOL.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Acumulado para invertir
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Amount>{accumulated === null ? "…" : formatCents(accumulated)}</Amount>
            <p className="mt-1 text-sm text-muted-foreground">
              Redondeo que todavía no está en una posición.
            </p>
          </CardContent>
        </Card>
        <Card className="border-clay/30 bg-clay/5">
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle>
          </CardHeader>
          <CardContent>
            <Amount className="text-clay-deep">
              {formatCents(invested + (accumulated ?? 0n))}
            </Amount>
            <p className="mt-1 text-sm text-muted-foreground">Invertido + acumulado.</p>
          </CardContent>
        </Card>
      </div>

      {balances.data && (
        <Card>
          <CardHeader>
            <CardTitle>Detalle del acumulado</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Data label="Listo para invertir">
                {formatCents(balances.data.investableCents)}
              </Data>
              <Data label="En órdenes">{formatCents(balances.data.reservedCents)}</Data>
              <Data label="Para la próxima compra">
                {formatCents(balances.data.carryOverCents)}
              </Data>
              <Data label="Reservado por símbolo">
                {formatCents(balances.data.earmarkedCents)}
              </Data>
            </dl>
          </CardContent>
        </Card>
      )}

      {earmarks.data && earmarks.data.items.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Reservado por símbolo</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {earmarks.data.items.map((earmark) => (
              <p key={earmark.id}>
                <span className="font-medium">{earmark.symbol}</span>:{" "}
                {formatCents(earmark.amountCents)}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {account.data && (
        <>
          <p className="text-sm text-muted-foreground">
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
    <div className="overflow-hidden rounded-lg border border-border bg-card">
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
              <TableCell className="fig font-medium">{position.symbol}</TableCell>
              <TableCell>{position.name}</TableCell>
              <TableCell className="fig">{quantity(position.quantity)}</TableCell>
              <TableCell className="fig">{money(position.totalCostCents, position.currency)}</TableCell>
              <TableCell className="fig">{money(position.currentPriceCents, position.currency)}</TableCell>
              <TableCell className="fig">{money(position.marketValueCents, position.currency)}</TableCell>
              <TableCell
                className={`fig ${position.unrealizedPlCents < 0n ? "text-destructive" : "text-olive"}`}
              >
                {money(position.unrealizedPlCents, position.currency)} (
                {percent(position.unrealizedPlPercent)})
              </TableCell>
              <TableCell className="fig">{percent(position.portfolioWeightPercent)}</TableCell>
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
    </div>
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
            <span className="fig w-20 text-sm font-medium">{symbol}</span>
            <Progress aria-label={symbol} value={share / 100} className="flex-1" />
            <span className="fig w-20 text-right text-sm text-muted-foreground">
              {percent(share / 100)}
            </span>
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
          <div className="overflow-hidden rounded-lg border border-border">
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
                    <TableCell className="fig">{row.symbol}</TableCell>
                    <TableCell className="fig">{percent(row.actual / 100)}</TableCell>
                    <TableCell className="fig">{percent(row.target / 100)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
