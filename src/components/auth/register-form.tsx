"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { registerSchema } from "@/lib/domain/schemas";
import { registerAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const form = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema), defaultValues: { email: "", password: "" } });

  if (confirm) {
    return <p className="text-sm">Te hemos enviado un email de confirmación. Ábrelo para activar tu cuenta y después inicia sesión.</p>;
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (values) => {
        setError(null);
        const res = await registerAction(values);
        if (!res.ok) return setError(res.error);
        if (res.data?.needsConfirmation) return setConfirm(true);
        router.replace("/app");
        router.refresh();
      })}
    >
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Field label="Contraseña" htmlFor="password" error={form.formState.errors.password?.message} hint="Mínimo 10 caracteres">
        <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
      </Field>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Creando…" : "Crear cuenta"}
      </Button>
    </form>
  );
}
