import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Acceso del personal"
      subtitle="Propietarios, sala y cocina"
      footer={<>¿Tienes un restaurante? <Link href="/register" className="font-medium text-foreground underline-offset-4 hover:underline">Crear cuenta</Link></>}
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
