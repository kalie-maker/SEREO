import Link from "next/link";
import { Logo } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <Button asChild variant="outline" size="sm"><Link href="/login">Acceso personal</Link></Button>
      </header>
      <section className="flex flex-1 flex-col justify-center py-16">
        <h1 className="max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">Pedidos por QR para tu restaurante.</h1>
        <p className="mt-4 max-w-lg text-[15px] text-muted-foreground">
          El cliente escanea, consulta la carta y pide desde su móvil. Sala y cocina reciben los pedidos al instante y gestionan cada mesa hasta el cobro.
        </p>
        <div className="mt-8 flex gap-3">
          <Button asChild size="lg"><Link href="/register">Crear cuenta</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/login">Iniciar sesión</Link></Button>
        </div>
        <dl className="mt-16 grid gap-6 text-sm sm:grid-cols-3">
          {[
            ["Carta digital", "Categorías, fotos, alérgenos y productos agotados en tiempo real."],
            ["Sala y cocina", "Pedidos, estados y solicitudes sincronizados entre dispositivos."],
            ["Cuentas de mesa", "Importe solicitado, cobrado y pendiente. Cobro en el local."],
          ].map(([t, d]) => (
            <div key={t}>
              <dt className="font-medium">{t}</dt>
              <dd className="mt-1 text-muted-foreground">{d}</dd>
            </div>
          ))}
        </dl>
      </section>
      <footer className="py-6 text-xs text-muted-foreground">TableFlow · MVP</footer>
    </main>
  );
}
