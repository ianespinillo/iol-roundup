"use client";

import { useQuery } from "@tanstack/react-query";
import type { MarketSearch } from "@iol-roundup/shared";
import { useState } from "react";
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
import { searchQuery } from "@/lib/api/queries";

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
  const query = text.trim().slice(0, 40);
  const results = useQuery({ ...searchQuery(query), enabled: open && query.length > 0 });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {value || placeholder}
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Buscar instrumento" value={text} onValueChange={setText} />
          <CommandList>
            <CommandEmpty>
              {!query
                ? "Escribí para buscar."
                : results.isFetching
                  ? "Buscando…"
                  : results.isError
                    ? "No se pudo buscar."
                    : "Sin resultados."}
            </CommandEmpty>
            <CommandGroup>
              {results.data?.items.map((item) => (
                <CommandItem
                  key={`${item.market}:${item.symbol}`}
                  value={`${item.market}:${item.symbol}`}
                  onSelect={() => {
                    onSelect(item);
                    setOpen(false);
                    setText("");
                  }}
                >
                  <span className="font-medium">{item.symbol}</span>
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
