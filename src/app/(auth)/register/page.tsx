import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Crea tu cuenta"
      subtitle="Después darás de alta tu restaurante"
      footer={<>¿Ya tienes cuenta? <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">Inicia sesión</Link></>}
    >
      <RegisterForm />
    </AuthShell>
  );
}
