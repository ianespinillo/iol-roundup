"use client";

import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="flex flex-col items-stretch gap-1.5">
        <span>{label}</span>
        {children}
      </Label>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function TextField({
  label,
  error,
  ...props
}: ComponentProps<typeof Input> & { label: string; error?: string }) {
  return (
    <Field label={label} error={error}>
      <Input aria-invalid={Boolean(error)} {...props} />
    </Field>
  );
}

export function SelectField<Value extends string>({
  items,
  value,
  onChange,
  label,
  placeholder,
}: {
  items: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <span className="text-sm font-medium">{label}</span>}
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next !== null) onChange(next as Value);
        }}
      >
        <SelectTrigger aria-label={label ?? placeholder} className="min-w-44">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
