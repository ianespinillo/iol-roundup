"use client";

import { registerRequestSchema, type RegisterRequest } from "@iol-roundup/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TextField } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRegister } from "@/lib/api/hooks";

const FIELDS: {
  name: keyof RegisterRequest;
  label: string;
  type: string;
  autoComplete: string;
  error: string;
}[] = [
  { name: "dni", label: "DNI", type: "text", autoComplete: "off", error: "El DNI tiene 7 u 8 dígitos." },
  { name: "firstName", label: "Nombre", type: "text", autoComplete: "given-name", error: "Ingresá tu nombre." },
  { name: "lastName", label: "Apellido", type: "text", autoComplete: "family-name", error: "Ingresá tu apellido." },
  { name: "birthDate", label: "Fecha de nacimiento", type: "date", autoComplete: "bday", error: "Ingresá una fecha válida." },
  { name: "email", label: "Email", type: "email", autoComplete: "email", error: "Ingresá un email válido." },
  { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", error: "Entre 8 y 128 caracteres." },
];

const EMPTY: RegisterRequest = {
  dni: "",
  firstName: "",
  lastName: "",
  birthDate: "",
  email: "",
  password: "",
};

export default function RegisterPage() {
  const router = useRouter();
  const register = useRegister();
  const [form, setForm] = useState(EMPTY);
  const [invalid, setInvalid] = useState<PropertyKey[]>([]);

  return (
    <main className="mx-auto w-full max-w-sm p-6">
      <Card>
        <CardHeader>
          <CardTitle>Crear cuenta</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = registerRequestSchema.safeParse(form);
              setInvalid(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path[0]!));
              if (!parsed.success) return;
              register.mutate(parsed.data, { onSuccess: () => router.push("/onboarding") });
            }}
          >
            {FIELDS.map(({ name, label, type, autoComplete, error }) => (
              <TextField
                key={name}
                label={label}
                type={type}
                autoComplete={autoComplete}
                value={form[name]}
                onChange={(event) => setForm({ ...form, [name]: event.target.value })}
                error={invalid.includes(name) ? error : undefined}
              />
            ))}
            <Button type="submit" disabled={register.isPending}>
              {register.isPending ? "Creando…" : "Crear cuenta"}
            </Button>
            <Link href="/login" className="text-sm underline">
              Ya tengo cuenta
            </Link>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
