"use client";

import { ErrorNote, Loading, Page } from "@/components/feedback";
import { SymbolPicker } from "@/components/symbol-picker";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useAdminMcpCalls,
  useAdminOrders,
  useMe,
  useMerchants,
  useReconciliation,
  useRetryOrder,
  useSetMerchantInstrument,
} from "@/lib/api/hooks";
import { formatDateTime, INTENT_STATUS_LABELS, ORDER_STATUS_LABELS } from "@/lib/labels";

export default function AdminPage() {
  const me = useMe();
  if (me.isError) return <ErrorNote error={me.error} />;
  if (!me.data) return <Loading />;
  // The API enforces the role; this only avoids a screen full of errors.
  if (me.data.user.role !== "ADMIN") {
    return <Page title="Administración">No tenés permiso para ver esta página.</Page>;
  }

  return (
    <Page
      title="Administración"
      description="Órdenes, reconciliación, comercios y llamadas MCP de la demo."
    >
      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">Órdenes</TabsTrigger>
          <TabsTrigger value="reconciliation">Reconciliación</TabsTrigger>
          <TabsTrigger value="merchants">Comercios</TabsTrigger>
          <TabsTrigger value="mcp">MCP</TabsTrigger>
        </TabsList>
        <TabsContent value="orders">
          <Orders />
        </TabsContent>
        <TabsContent value="reconciliation">
          <Reconciliation />
        </TabsContent>
        <TabsContent value="merchants">
          <Merchants />
        </TabsContent>
        <TabsContent value="mcp">
          <McpCalls />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function McpCalls() {
  const calls = useAdminMcpCalls();
  if (calls.isError) return <ErrorNote error={calls.error} />;
  if (!calls.data) return <Loading />;
  if (calls.data.items.length === 0) {
    return <p className="p-2 text-sm text-muted-foreground">No hay llamadas MCP registradas.</p>;
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Herramienta</TableHead>
            <TableHead>Entrada</TableHead>
            <TableHead>Duración</TableHead>
            <TableHead>Error</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {calls.data.items.map((call) => (
            <TableRow key={call.id}>
              <TableCell>{formatDateTime(call.createdAt)}</TableCell>
              <TableCell>{call.tool}</TableCell>
              <TableCell className="max-w-md truncate">{JSON.stringify(call.input)}</TableCell>
              <TableCell className="fig">{call.durationMs} ms</TableCell>
              <TableCell>{call.error ?? "-"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const CONFIRM_NOT_PLACED =
  "No se sabe si IOL recibió esta orden. Revisá tus operaciones en IOL. " +
  "¿Confirmás que NO se colocó? Reintentar envía una orden nueva con dinero real.";

function Orders() {
  const orders = useAdminOrders();
  const retry = useRetryOrder();
  if (orders.isError) return <ErrorNote error={orders.error} />;
  if (!orders.data) return <Loading />;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Símbolo</TableHead>
            <TableHead>Cantidad</TableHead>
            <TableHead>Orden</TableHead>
            <TableHead>Inversión</TableHead>
            <TableHead>Respuesta de IOL</TableHead>
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.data.items.map((order) => (
            <TableRow key={order.id}>
              <TableCell>{formatDateTime(order.createdAt)}</TableCell>
              <TableCell className="fig font-medium">{order.symbol}</TableCell>
              <TableCell className="fig">{order.quantity}</TableCell>
              <TableCell className={order.needsReview ? "text-destructive" : undefined}>
                {order.needsReview ? "Revisar en IOL" : ORDER_STATUS_LABELS[order.status]}
                {order.iolOrderNumber ? ` (IOL ${order.iolOrderNumber})` : ""}
              </TableCell>
              <TableCell>{INTENT_STATUS_LABELS[order.intentStatus]}</TableCell>
              <TableCell>
                <details>
                  <summary className="cursor-pointer text-clay-deep">Ver</summary>
                  <pre className="max-w-xs overflow-auto text-xs">
                    {JSON.stringify(order.rawResponse ?? null, null, 2)}
                  </pre>
                </details>
              </TableCell>
              <TableCell>
                {order.intentStatus === "FAILED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={retry.isPending}
                    onClick={() => {
                      if (!order.needsReview) retry.mutate({ id: order.id });
                      else if (window.confirm(CONFIRM_NOT_PLACED)) {
                        retry.mutate({ id: order.id, confirmedNotPlaced: true });
                      }
                    }}
                  >
                    Reintentar
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {orders.data.items.length === 0 && (
            <TableRow>
              <TableCell colSpan={7}>No hay órdenes.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function Reconciliation() {
  const reconciliation = useReconciliation();
  if (reconciliation.isError) return <ErrorNote error={reconciliation.error} />;
  if (!reconciliation.data) return <Loading />;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Revisado: {formatDateTime(reconciliation.data.checkedAt)}
      </p>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Símbolo</TableHead>
              <TableHead>Cuenta ómnibus</TableHead>
              <TableHead>Suma de usuarios</TableHead>
              <TableHead>Diferencia</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reconciliation.data.items.map((item) => (
              <TableRow
                key={`${item.market}:${item.symbol}`}
                className={item.difference === 0 ? undefined : "text-destructive"}
              >
                <TableCell className="fig font-medium">{item.symbol}</TableCell>
                <TableCell className="fig">{item.omnibusQuantity}</TableCell>
                <TableCell className="fig">{item.subledgerQuantity}</TableCell>
                <TableCell className="fig">{item.difference}</TableCell>
              </TableRow>
            ))}
            {reconciliation.data.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={4}>No hay posiciones.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Merchants() {
  const merchants = useMerchants();
  const setInstrument = useSetMerchantInstrument();
  if (merchants.isError) return <ErrorNote error={merchants.error} />;
  if (!merchants.data) return <Loading />;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Comercio</TableHead>
            <TableHead>MCC</TableHead>
            <TableHead>Instrumento</TableHead>
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {merchants.data.items.map((merchant) => (
            <TableRow key={merchant.id}>
              <TableCell>{merchant.name}</TableCell>
              <TableCell className="fig">{merchant.mcc}</TableCell>
              <TableCell>
                <SymbolPicker
                  value={merchant.instrument?.symbol}
                  placeholder="Asignar"
                  onSelect={({ symbol, market, instrumentType }) =>
                    setInstrument.mutate({
                      id: merchant.id,
                      instrument: { symbol, market, instrumentType },
                    })
                  }
                />
              </TableCell>
              <TableCell>
                {merchant.instrument && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={setInstrument.isPending}
                    onClick={() => setInstrument.mutate({ id: merchant.id, instrument: null })}
                  >
                    Quitar
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
