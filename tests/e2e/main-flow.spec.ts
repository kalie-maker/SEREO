import { test, expect, devices, type Browser, type Page } from "@playwright/test";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const PASSWORD = process.env.DEMO_PASSWORD!;

async function staffPage(browser: Browser, email: string, path: RegExp): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(path);
  await expect(page.getByTestId("live-indicator")).toHaveAttribute("data-connected", "true");
  return page;
}

test("flujo principal: QR mesa 4 → sala → cocina → entrega → cuenta → cobro → cierre", async ({ browser }) => {
  const { data: r } = await admin.from("restaurants").select("id").eq("slug", "tableflow-demo").single();
  const { data: table } = await admin.from("tables").select("id, qr_token").eq("restaurant_id", r!.id).eq("label", "Mesa 4").single();

  // Dispositivos: camarero (ordenador), cocina (otro dispositivo), cliente (iPhone)
  const waiter = await staffPage(browser, "waiter@tableflow.demo", /\/waiter$/);
  const kitchen = await staffPage(browser, "kitchen@tableflow.demo", /\/kitchen$/);
  const customerCtx = await browser.newContext({ ...devices["iPhone 15 Pro"] });
  const customer = await customerCtx.newPage();

  // 1. Abrir el QR de la mesa 4
  await customer.goto(`/t/${table!.qr_token}`);
  await expect(customer.getByRole("heading", { name: "TABLEFLOW DEMO" })).toBeVisible();
  await expect(customer.getByText("Mesa 4").first()).toBeVisible();

  // Producto agotado: visible pero no seleccionable
  await expect(customer.getByTestId("product-Lubina a la plancha")).toBeDisabled();

  // 2. Dos bebidas y un plato
  for (const name of ["Caña de cerveza", "Agua mineral 50 cl", "Hamburguesa de ternera"]) {
    await customer.getByTestId(`product-${name}`).click();
    await customer.getByTestId("add-to-cart").click();
    await expect(customer.getByRole("dialog")).toBeHidden();
  }
  await expect(customer.getByTestId("open-cart")).toContainText("3");

  // 3. Enviar el pedido
  await customer.getByTestId("open-cart").click();
  await customer.getByTestId("send-order").click();
  await expect(customer.getByText(/Pedido #\d+ enviado/)).toBeVisible();

  const { data: order } = await admin.from("orders").select("id, order_number, total_cents, table_session_id, status")
    .eq("table_id", table!.id).order("created_at", { ascending: false }).limit(1).single();
  expect(order!.status).toBe("PENDING");
  expect(order!.total_cents).toBe(250 + 200 + 1450); // calculado en servidor
  const card = `order-${order!.order_number}`;

  // 4. El camarero lo recibe en tiempo real (sin recargar)
  await expect(waiter.getByTestId(card)).toBeVisible();
  await expect(waiter.getByTestId(card)).toContainText("Hamburguesa de ternera");

  // 5. Aceptarlo
  await waiter.getByTestId(card).getByTestId("action-ACCEPTED").click();

  // 6. Cocina lo ve automáticamente
  await expect(kitchen.getByTestId("kds-ACCEPTED").getByTestId(card)).toBeVisible();
  await kitchen.getByTestId(card).getByTestId("action-PREPARING").click();
  await expect(kitchen.getByTestId("kds-PREPARING").getByTestId(card)).toBeVisible();

  // 7. Marcarlo como preparado
  await kitchen.getByTestId(card).getByTestId("action-READY").click();
  await expect(kitchen.getByTestId("kds-READY").getByTestId(card)).toBeVisible();

  // 8. Marcarlo como entregado (sala)
  await waiter.getByTestId(card).getByTestId("action-DELIVERED").click();
  await expect(waiter.getByTestId(card)).toBeHidden();

  // El cliente ve el estado actualizado
  await customer.getByRole("button", { name: "Mi mesa" }).click();
  await expect(customer.getByTestId(`customer-order-${order!.order_number}`)).toContainText("Servido");
  await expect(customer.getByTestId("billed")).toContainText("19,00");

  // 9. Solicitar la cuenta
  await customer.getByTestId("request-bill").click();
  await expect(customer.getByText("Cuenta solicitada").first()).toBeVisible();
  await expect(waiter.getByTestId("requests")).toContainText("Mesa 4");
  await expect(waiter.getByTestId("requests")).toContainText("pide la cuenta");

  // 10. Registrar cobro externo y cerrar la mesa
  await waiter.getByTestId("table-Mesa 4").click();
  const drawer = waiter.getByTestId("table-drawer");
  await expect(drawer.getByTestId("drawer-due")).toContainText("19,00");
  await drawer.getByTestId("register-payment").click();
  await expect(drawer.getByTestId("drawer-paid")).toContainText("19,00");
  await expect(drawer.getByTestId("drawer-due")).toContainText("0,00");
  await drawer.getByTestId("close-table").click();
  await waiter.getByRole("alertdialog").getByRole("button", { name: "Cerrar mesa" }).click();
  await expect(waiter.getByText("Mesa cerrada")).toBeVisible();

  const { data: session } = await admin.from("table_sessions").select("status").eq("id", order!.table_session_id).single();
  expect(session!.status).toBe("CLOSED");
  const { data: payments } = await admin.from("payments").select("amount_cents").eq("table_session_id", order!.table_session_id);
  expect(payments!.reduce((s, p) => s + p.amount_cents, 0)).toBe(1900);
  const { data: final } = await admin.from("orders").select("status").eq("id", order!.id).single();
  expect(final!.status).toBe("DELIVERED");

  // La mesa vuelve a estar libre y el cliente ya no ve la cuenta anterior
  await expect(waiter.getByTestId("table-Mesa 4")).toContainText("Libre");
  await customer.reload();
  await customer.getByRole("button", { name: "Mi mesa" }).click();
  await expect(customer.getByText("Aún no hay pedidos")).toBeVisible();
});

test("un QR inválido muestra error y no expone datos", async ({ page }) => {
  await page.goto("/t/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "Código QR no válido" })).toBeVisible();
});

test("el camarero no puede acceder a la administración", async ({ browser }) => {
  const waiter = await staffPage(browser, "waiter@tableflow.demo", /\/waiter$/);
  const rid = waiter.url().split("/r/")[1].split("/")[0];
  await waiter.goto(`/r/${rid}/admin/menu`);
  await expect(waiter).toHaveURL(/\/waiter$/);
});
