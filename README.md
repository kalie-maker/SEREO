# TableFlow — pedidos por QR para hostelería (MVP)

Plataforma multirestaurante: el cliente escanea el QR de su mesa, consulta la carta y pide desde el móvil sin registrarse; sala y cocina gestionan los pedidos en tiempo real hasta el cobro (registrado manualmente) y el cierre de mesa.

## Stack

| Capa | Tecnología |
|---|---|
| Web | Next.js 16.4 (App Router, `proxy.ts`), React 19.3, TypeScript, Tailwind CSS 4 |
| UI | Componentes estilo shadcn/ui sobre Radix (escritos en `src/components/ui`), lucide-react, sonner |
| Formularios | React Hook Form + Zod 4 |
| Datos | Supabase: PostgreSQL + RLS, Auth, Realtime, Storage |
| QR | `qrcode` |
| Pruebas | Vitest (unitarias + integración contra Supabase local), Playwright (E2E) |

## Arquitectura

```
Cliente (QR, sin login) ──► /api/public/[token]/* (Next, rate limit + Zod)
                                   │ service role, solo funciones customer_*
                                   ▼
                        PostgreSQL (funciones SECURITY DEFINER: validan QR,
                        calculan precios, idempotencia, límites)
                                   ▲
Personal (Supabase Auth) ──► Server Actions ──► RPC staff_* / owner_* (rol verificado en BD)
          └─► lecturas directas con RLS + Realtime postgres_changes (respeta RLS)
```

Decisiones clave:
- **El navegador del cliente nunca habla con Supabase.** `anon` no tiene acceso a ninguna tabla ni función. Las funciones `customer_*` solo las ejecuta `service_role` desde el servidor Next.
- **Precios siempre en servidor.** `_create_order` lee precio y nombre de `products`, guarda *snapshots* en `order_items` e ignora cualquier precio enviado.
- **Autorización en la base de datos.** Cada función `staff_*`/`owner_*` comprueba pertenencia y rol; RLS aísla por `restaurant_id`; claves foráneas compuestas impiden mezclar entidades de restaurantes distintos.
- **Transiciones de estado** validadas en `order_transition_allowed` (matriz estado × rol). Cada cambio queda en `order_events`.
- **QR = token opaco** de 192 bits (`tables.qr_token`), regenerable y desactivable. El propietario no puede fijarlo a mano (privilegios por columna).
- **Escanear no prueba presencia**: los pedidos de cliente entran como `PENDING` y el personal los acepta o rechaza con motivo.
- **Anti-duplicados/abuso**: clave de idempotencia por envío (única por restaurante, segura ante carreras), 3 pedidos/min por dispositivo, máximo configurable de pedidos sin confirmar por mesa, solicitudes de servicio deduplicadas, rate limit por IP en las rutas públicas.
- **Cuenta de mesa** (`table_sessions`): *solicitado* (pedidos aceptados o posteriores), *cobrado* (pagos registrados) y *pendiente*. Solo se cierra con todo entregado y cobrado. Sin pagos con tarjeta ni facturación fiscal.

### Roles

| Rol | Puede |
|---|---|
| SUPERADMIN (`platform_admins`) | Listar restaurantes y suspender/reactivar. No ve pedidos ni cartas. |
| OWNER | Todo en su restaurante: carta, mesas/QR, equipo, ajustes, estadísticas, auditoría, sala y cocina. |
| WAITER | Aceptar/rechazar, entregar, cancelar, pedidos manuales, solicitudes, cobros y cierre. |
| KITCHEN | Ver comandas y pasarlas a *en preparación* y *listo*. |
| CUSTOMER | Sin registro, a través del QR. |

### Estructura

```
supabase/migrations/   esquema, RLS, funciones, realtime/storage
scripts/seed-demo.ts   restaurante TABLEFLOW DEMO (usa las funciones reales)
src/proxy.ts           refresco de sesión, protección de rutas, cookie anónima de dispositivo
src/app/t/[token]      carta del cliente
src/app/api/public     API pública del cliente
src/app/r/[rid]/       waiter · kitchen · admin/{menu,tables,staff,orders,settings}
src/app/superadmin     panel de plataforma
src/lib/domain         tipos, esquemas Zod, estados, errores
tests/                 unit · integration · e2e
```

## Puesta en marcha local

Requisitos: Node 20+, Docker.

```bash
npm install
npx supabase start            # Postgres, Auth, Realtime, Storage en Docker
cp .env.example .env.local    # rellena con los valores de `npx supabase status`
                              # y define DEMO_PASSWORD (mín. 10 caracteres)
npm run seed:demo             # crea TABLEFLOW DEMO e imprime los enlaces QR
npm run dev
```

Usuarios de prueba (contraseña = `DEMO_PASSWORD`):

| Rol | Email |
|---|---|
| OWNER | owner@tableflow.demo |
| WAITER | waiter@tableflow.demo |
| KITCHEN | kitchen@tableflow.demo |
| SUPERADMIN | superadmin@tableflow.demo |

Datos demo: 10 mesas, 5 categorías, 25 productos (uno agotado) y 2 pedidos ya cobrados marcados `is_demo` (aparecen como **DEMO**; el resumen los excluye salvo que se active «Incluye datos de prueba»).

### Probar con iPhone + ordenador + otro dispositivo (misma red Wi-Fi)

1. Averigua la IP local del ordenador (p. ej. `192.168.1.20`).
2. En `.env.local`: `NEXT_PUBLIC_SUPABASE_URL=http://192.168.1.20:54321` y `NEXT_PUBLIC_APP_URL=http://192.168.1.20:3000`.
3. `npm run build && npx next start -H 0.0.0.0` (o `npm run dev -- -H 0.0.0.0`).
4. Ordenador: `http://192.168.1.20:3000/login` como **waiter**. Tablet/otro equipo: como **kitchen**.
5. iPhone: escanea el QR de *Mesa 4* desde *Gestión → Mesas y QR → Imprimir* (con owner) o abre el enlace que imprime `npm run seed:demo`.

Para una prueba en un restaurante real, despliega (abajo): el móvil del cliente necesita HTTPS público.

## Pruebas

```bash
npm run test:unit          # dominio, validación, dinero, rate limit
npm run test:integration   # requiere `supabase start`: RLS, roles, precios, duplicados,
                           # transiciones, agotados, cierre de cuentas, QR, Realtime
npm run build && npm run test:e2e   # flujo completo con 3 navegadores (iPhone, sala, cocina)
npm run check              # tsc + eslint + vitest
```

## Despliegue (Supabase Cloud + Vercel)

1. Crea un proyecto en Supabase (región UE, p. ej. Frankfurt).
2. `npx supabase link --project-ref <ref>` y `npx supabase db push` (aplica `supabase/migrations`).
3. En Supabase → Auth: configura *Site URL* con tu dominio y SMTP propio para emails de confirmación.
4. En Vercel, importa el repositorio y define:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (solo entorno de servidor; nunca con prefijo `NEXT_PUBLIC_`)
   - `NEXT_PUBLIC_APP_URL=https://tu-dominio`
5. Opcional: `DEMO_PASSWORD=... npm run seed:demo` con las variables del proyecto remoto para tener la demo en producción.
6. Para nombrar un superadmin: `insert into platform_admins (user_id) values ('<uuid>');` desde el SQL editor.

No se ha desplegado nada públicamente desde este repositorio.

## Privacidad (España/UE) — preparación, no certificación

- El cliente final no se registra; solo se guarda un identificador aleatorio de dispositivo (`tf_gid`, cookie técnica httpOnly de 12 h) para límites anti-abuso. No se piden nombre, teléfono ni email.
- No se almacenan datos bancarios: los cobros son registros manuales de importe y método.
- Datos personales tratados: email y nombre del personal; `audit_logs` registra actor y acción en operaciones críticas.
- Pendiente antes de producción (responsabilidad del titular): política de privacidad y aviso legal, contrato de encargado de tratamiento con cada restaurante, registro de actividades, plazos de conservación (p. ej. purga de `guest_id` y auditoría), y revisión por un asesor. Este software **no** garantiza por sí mismo el cumplimiento del RGPD/LOPDGDD.

## Limitaciones conocidas del MVP

- El rate limit por IP en Next es en memoria (por instancia). La barrera definitiva está en la base de datos; para varias instancias, sustituir por Redis/Upstash (`src/lib/rate-limit.ts`).
- El cliente consulta el estado de su mesa por sondeo (5 s); el personal usa Realtime con recarga de seguridad cada 10 s.
- Cualquiera con el QR de una mesa ve los pedidos de la cuenta abierta de esa mesa (diseño de cuenta compartida).
- Sin pagos integrados, TPV, facturación, modificadores de producto, multidioma ni impresión de comandas.
