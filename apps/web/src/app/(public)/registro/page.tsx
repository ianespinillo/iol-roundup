"use client";

import { registerRequestSchema, type RegisterRequest } from "@iol-roundup/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { TextField } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { useRegister } from "@/lib/api/hooks";

const FIELDS: {
  name: keyof RegisterRequest;
  label: string;
  type: string;
  autoComplete: string;
  error: string;
  full?: boolean;
}[] = [
  { name: "firstName", label: "Nombre", type: "text", autoComplete: "given-name", error: "Ingresá tu nombre." },
  { name: "lastName", label: "Apellido", type: "text", autoComplete: "family-name", error: "Ingresá tu apellido." },
  { name: "dni", label: "DNI", type: "text", autoComplete: "off", error: "El DNI tiene 7 u 8 dígitos." },
  { name: "birthDate", label: "Fecha de nacimiento", type: "date", autoComplete: "bday", error: "Ingresá una fecha válida." },
  { name: "email", label: "Email", type: "email", autoComplete: "email", error: "Ingresá un email válido.", full: true },
  { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", error: "Entre 8 y 128 caracteres.", full: true },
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
    <AuthLayout
      title="Crear cuenta"
      description="Emití tu tarjeta demo y armá tu primera ruta en minutos."
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = registerRequestSchema.safeParse(form);
          setInvalid(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path[0]!));
          if (!parsed.success) return;
          register.mutate(parsed.data, { onSuccess: () => router.push("/onboarding") });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ name, label, type, autoComplete, error, full }) => (
            <div key={name} className={full ? "sm:col-span-2" : undefined}>
              <TextField
                label={label}
                type={type}
                autoComplete={autoComplete}
                value={form[name]}
                onChange={(event) => setForm({ ...form, [name]: event.target.value })}
                error={invalid.includes(name) ? error : undefined}
              />
            </div>
          ))}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={register.isPending}>
          {register.isPending ? "Creando…" : "Crear cuenta"}
        </Button>
        <p className="text-sm text-muted-foreground">
          ¿Ya tenés cuenta?{" "}
          <Link
            href="/login"
            className="font-medium text-clay-deep underline underline-offset-4 hover:text-ink"
          >
            Ingresar
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
