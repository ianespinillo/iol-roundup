"use client";

import { loginRequestSchema } from "@iol-roundup/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TextField } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLogin } from "@/lib/api/hooks";

export default function LoginPage() {
  const router = useRouter();
  const login = useLogin();
  const [form, setForm] = useState({ email: "", password: "" });
  const [invalid, setInvalid] = useState<PropertyKey[]>([]);

  return (
    <main className="mx-auto w-full max-w-sm p-6">
      <Card>
        <CardHeader>
          <CardTitle>Ingresar</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = loginRequestSchema.safeParse(form);
              setInvalid(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path[0]!));
              if (!parsed.success) return;
              login.mutate(parsed.data, { onSuccess: () => router.push("/dashboard") });
            }}
          >
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              error={invalid.includes("email") ? "Ingresá un email válido." : undefined}
            />
            <TextField
              label="Contraseña"
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              error={invalid.includes("password") ? "Ingresá tu contraseña." : undefined}
            />
            <Button type="submit" disabled={login.isPending}>
              {login.isPending ? "Ingresando…" : "Ingresar"}
            </Button>
            <Link href="/registro" className="text-sm underline">
              Crear una cuenta
            </Link>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
