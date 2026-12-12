"use client";

import { useQuery } from "@tanstack/react-query";
import { filterInstruments, type MarketSearch } from "@iol-roundup/shared";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { instrumentsQuery } from "@/lib/api/queries";

export type Instrument = MarketSearch["items"][number];

export function SymbolPicker({
  value,
  placeholder = "Elegir símbolo",
  onSelect,
}: {
  value?: string;
  placeholder?: string;
  onSelect: (instrument: Instrument) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const instruments = useQuery({ ...instrumentsQuery(), enabled: open });
  // Typing stays responsive while a long list catches up.
  const query = useDeferredValue(text);
  const items = useMemo(
    () => filterInstruments(instruments.data?.items ?? [], query),
    [instruments.data, query],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" className="fig" />}>
        {value || placeholder}
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Buscar instrumento" value={text} onValueChange={setText} />
          <CommandList>
            <CommandEmpty>
              {instruments.isFetching
                ? "Cargando activos…"
                : instruments.isError
                  ? "No se pudieron cargar los activos."
                  : "Sin resultados."}
            </CommandEmpty>
            <CommandGroup>
              {items.map((item) => (
                <CommandItem
                  // The browser skips rendering the rows out of view.
                  className="[contain-intrinsic-size:auto_2rem] [content-visibility:auto]"
                  key={`${item.market}:${item.symbol}`}
                  value={`${item.market}:${item.symbol}`}
                  onSelect={() => {
                    onSelect(item);
                    setOpen(false);
                    setText("");
                  }}
                >
                  <span className="fig text-xs font-medium text-ink">{item.symbol}</span>
                  <span className="truncate text-muted-foreground">{item.description}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
