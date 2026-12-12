"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chatMessageRequestSchema,
  chatSessionSchema,
  type RouteProposal,
} from "@iol-roundup/shared";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { codeMessage, errorMessage } from "@/lib/api/errors";
import { useRoutes, useSaveRoute } from "@/lib/api/hooks";
import { apiFetch, apiJson } from "@/lib/api/http";
import { chatMessagesQuery, chatSessionsQuery } from "@/lib/api/queries";
import { qk } from "@/lib/api/query-keys";
import { parseSse } from "@/lib/chat-stream";
import { effectiveWeights } from "@/lib/graph-edit";
import { formatDateTime, residualLabel } from "@/lib/labels";
import { ErrorNote, Loading } from "./feedback";
import { SelectField } from "./fields";
import { MarkdownMessage } from "./markdown";

const SUGGESTIONS = [
  "Armame una ruta conservadora",
  "¿Cómo viene MELI?",
  "Rebalanceá mi ruta activa",
];

const TOOL_LABELS: Record<string, string> = {
  get_user_portfolio: "Consultando tu portafolio",
  get_user_strategy: "Leyendo tu estrategia",
  propose_route: "Armando una ruta",
  update_route_node: "Actualizando la ruta",
  set_route_residual: "Configurando el saldo restante",
};

interface ToolRun {
  id: string;
  name: string;
  status: "started" | "completed" | "failed";
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposal: RouteProposal | null;
  tools: ToolRun[];
  error?: string;
}

interface PanelProps {
  onShowProposal: (proposal: RouteProposal) => void;
  onSavedRoute: (routeId: string) => void;
}

export function ChatPanel(props: PanelProps) {
  const sessions = useQuery(chatSessionsQuery());
  // `id: null` is a conversation that does not exist yet.
  const [selected, setSelected] = useState<{ id: string | null; nonce: number }>();

  // Open the latest conversation once; later list changes do not move it.
  if (!selected && (sessions.data || sessions.isError)) {
    setSelected({ id: sessions.data?.items[0]?.id ?? null, nonce: 0 });
  }
  if (!selected) return <Loading />;

  const open = (id: string | null) => setSelected({ id, nonce: selected.nonce + 1 });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border bg-card/40 p-3">
        <SelectField
          placeholder="Conversaciones anteriores"
          items={(sessions.data?.items ?? []).map((session) => ({
            value: session.id,
            label: formatDateTime(session.createdAt),
          }))}
          value={selected.id}
          onChange={open}
        />
        <Button size="sm" variant="outline" className="ml-auto shrink-0" onClick={() => open(null)}>
          Nueva conversación
        </Button>
      </div>
      {selected.id ? (
        <History key={selected.nonce} sessionId={selected.id} {...props} />
      ) : (
        <Thread key={selected.nonce} sessionId={null} history={[]} {...props} />
      )}
    </div>
  );
}

function History({ sessionId, ...props }: PanelProps & { sessionId: string }) {
  const messages = useQuery(chatMessagesQuery(sessionId));
  if (messages.isError) return <ErrorNote error={messages.error} />;
  if (!messages.data || !messages.isFetchedAfterMount) return <Loading />;
  const history = messages.data.items.flatMap((item): Message[] =>
    item.role === "tool"
      ? []
      : [
          {
            id: item.id,
            role: item.role,
            content: item.content,
            proposal: item.routeProposal,
            tools: [],
          },
        ],
  );
  return <Thread sessionId={sessionId} history={history} {...props} />;
}

function Thread({
  sessionId,
  history,
  onShowProposal,
  onSavedRoute,
}: PanelProps & { sessionId: string | null; history: Message[] }) {
  const client = useQueryClient();
  const [messages, setMessages] = useState(history);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const session = useRef(sessionId);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const send = async (input: string) => {
    const parsed = chatMessageRequestSchema.safeParse({ content: input });
    if (!parsed.success || sending) return;
    const { content } = parsed.data;
    const controller = new AbortController();
    abort.current = controller;
    setSending(true);
    setText("");
    const replyId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content, proposal: null, tools: [] },
      { id: replyId, role: "assistant", content: "", proposal: null, tools: [] },
    ]);
    const reply = (change: (message: Message) => Message) =>
      setMessages((current) =>
        current.map((message) => (message.id === replyId ? change(message) : message)),
      );

    try {
      if (!session.current) {
        const created = await apiJson(chatSessionSchema, "/chat/sessions", {
          method: "POST",
          signal: controller.signal,
        });
        session.current = created.id;
        void client.invalidateQueries({ queryKey: qk.chatSessions, exact: true });
      }
      const response = await apiFetch(`/chat/sessions/${session.current}/messages`, {
        method: "POST",
        body: { content },
        headers: { Accept: "text/event-stream" },
        signal: controller.signal,
      });
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const { events, rest } = parseSse(buffer + chunk.value);
        buffer = rest;
        for (const event of events) {
          switch (event.type) {
            case "text":
              reply((m) => ({ ...m, content: m.content + event.delta }));
              break;
            case "tool_call":
              reply((m) => ({
                ...m,
                tools: [
                  ...m.tools.filter((tool) => tool.id !== event.id),
                  { id: event.id, name: event.name, status: event.status },
                ],
              }));
              break;
            case "route_proposal":
              reply((m) => ({ ...m, proposal: event.proposal }));
              break;
            case "route_saved":
              void client.invalidateQueries({ queryKey: qk.routes, exact: true });
              toast.success("Ruta guardada.");
              onSavedRoute(event.routeId);
              break;
            case "error":
              finished = true;
              reply((m) => ({ ...m, error: codeMessage(event.code) }));
              break;
            case "done":
              finished = true;
              break;
          }
        }
      }
      if (!finished) reply((m) => ({ ...m, error: "La respuesta se interrumpió." }));
    } catch (error) {
      if (controller.signal.aborted) return;
      reply((m) => ({ ...m, error: errorMessage(error) }));
      toast.error(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-live="polite">
        <div className="flex flex-col gap-4">
          {messages.length === 0 && (
            <div className="rounded-lg border border-dashed border-border bg-card/50 p-4">
              <p className="text-sm font-medium text-ink">
                Pedile al asistente que arme o ajuste tu ruta.
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                No es asesoramiento financiero.
              </p>
            </div>
          )}
          {messages.map((message) => (
            <div
              key={message.id}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground"
                  : "mr-auto flex max-w-[92%] flex-col gap-2 text-sm text-ink"
              }
            >
              {message.tools.map((tool) => (
                <Badge
                  key={tool.id}
                  variant={tool.status === "failed" ? "destructive" : "outline"}
                  className="w-fit"
                >
                  {TOOL_LABELS[tool.name] ?? `Usando ${tool.name}`}
                  {tool.status === "started" ? "…" : tool.status === "failed" ? " (falló)" : " ✓"}
                </Badge>
              ))}
              {message.role === "assistant" ? (
                <MarkdownMessage content={message.content} />
              ) : (
                <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
              )}
              {message.proposal && (
                <ProposalCard
                  proposal={message.proposal}
                  onShow={onShowProposal}
                  onSaved={onSavedRoute}
                />
              )}
              {message.error && <p className="text-destructive">{message.error}</p>}
            </div>
          ))}
          <div ref={end} />
        </div>
      </div>
      <form
        className="flex flex-col gap-2 border-t border-border bg-card/40 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send(text);
        }}
      >
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <Button
              key={suggestion}
              type="button"
              size="sm"
              variant="outline"
              disabled={sending}
              onClick={() => void send(suggestion)}
            >
              {suggestion}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label="Mensaje"
          placeholder="Escribí tu mensaje"
          maxLength={4000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send(text);
            }
          }}
        />
        <Button type="submit" className="w-full" disabled={sending || !text.trim()}>
          {sending ? "Respondiendo…" : "Enviar"}
        </Button>
      </form>
    </>
  );
}

function ProposalCard({
  proposal,
  onShow,
  onSaved,
}: {
  proposal: RouteProposal;
  onShow: (proposal: RouteProposal) => void;
  onSaved: (routeId: string) => void;
}) {
  const routes = useRoutes();
  const save = useSaveRoute();
  const current = routes.data?.items.find((route) => route.id === proposal.routeId);

  return (
    <Card className="bg-background/40">
      <CardHeader>
        <CardTitle className="text-sm">{proposal.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y divide-border">
          {effectiveWeights(proposal.graph).map((leaf) => (
            <li key={leaf.id} className="flex items-center justify-between py-1.5 text-sm">
              <span>{leaf.symbol}</span>
              <span className="fig text-muted-foreground">{leaf.weight}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Saldo restante: {residualLabel(proposal.residual)}</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onShow(proposal)}>
            Ver en lienzo
          </Button>
          <Button
            size="sm"
            disabled={save.isPending || save.isSuccess || !routes.data}
            onClick={() => {
              const { name, graph, residual } = proposal;
              save
                .mutateAsync({
                  current: current && { id: current.id, version: current.version },
                  route: {
                    name,
                    graph,
                    residual,
                    source: current?.source ?? "CHAT",
                    status: "SAVED",
                    canvasState: current?.canvasState ?? null,
                  },
                })
                .then((saved) => {
                  toast.success("Ruta guardada.");
                  onSaved(saved.id);
                })
                // The hook already reported it.
                .catch(() => {});
            }}
          >
            {save.isSuccess ? "Guardada" : current ? "Guardar cambios" : "Guardar como ruta"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
