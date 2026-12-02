import { expect, test, type Page, type Route } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const id = "a1000000-0000-4000-8000-000000000001";
const category = { id: 1, name: "Maquiagem", slug: "maquiagem", active: true, parent_id: null, sort_order: 0 };
const product = { id, name: "Batom", slug: "batom", price: 49.9, active: false, status: "draft", image: "/icone.png",
  images: [{ id: 7, url: "/icone.png", alt_text: "Batom", order: 1, is_primary: true }], categories: [category], category_ids: [1],
  primary_category_id: 1, brand_id: 3, brand: { id: 3, name: "Bela" }, vegan: false, cruelty_free: true, hypoallergenic: false,
  description: { text: "Cor intensa", usage_tips: null, ingredients: null }, stock_quantity: 2, created_at: "2026-12-01T10:00:00Z" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const file = { name: "produto.png", mimeType: "image/png", buffer: png };

async function mockAdmin(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("tdm_access_token", "fixture-admin-token");
    localStorage.setItem("tdm_auth_user", JSON.stringify({ id: "b1000000-0000-4000-8000-000000000001",
      name: "Admin de teste", email: "admin@example.test", role: "admin" }));
  });
  await page.route("**/api/v1/**", route => {
    if (route.request().method() !== "GET") return route.fulfill({ status: 500, json: { detail: "Unexpected mutation" } });
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/v1/store" ? { free_shipping_threshold: 150 } : [] });
  });
  await page.route("**/api/v1/products/admin/categories", route => route.fulfill({ json: [category] }));
  await page.route("**/api/v1/brands/admin", route => route.request().method() === "GET"
    ? route.fulfill({ json: [{ id: 3, name: "Bela", product_count: 1 }] }) : route.fallback());
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const isWrite = (route: Route) => route.request().method() !== "GET";

test("admin creates a draft with brand, category and photos, and does not publish while a photo is missing", async ({ page }, testInfo) => {
  await mockAdmin(page);
  const events: string[] = [];
  let current = { ...product, images: [] as typeof product.images, stock_quantity: 6 };
  await page.route("**/api/v1/products", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    events.push("create");
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ name: "Produto de contrato", price: 49.9, spf: 50, active: false, vegan: true, brand_id: 3,
      category_ids: [1], primary_category_id: 1, stock_quantity: 6, description: { text: "Cor intensa" },
      supplier_products: [{ supplier_name: "Fornecedor existente", supplier_price: 25, lead_time_days: 2 }] });
    for (const key of ["id", "slug", "images", "expected_stock_quantity"]) expect(body).not.toHaveProperty(key);
    await route.fulfill({ json: { id, name: body.name, slug: "produto-de-contrato", message: "Criado" } });
  });
  let uploads = 0;
  await page.route(`**/api/v1/products/${id}/images/upload`, async route => {
    events.push("upload");
    uploads++;
    expect(route.request().headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    const body = route.request().postData() ?? "";
    expect(body).toContain('name="alt_text"');
    if (uploads === 1) return route.fulfill({ status: 503, json: { detail: "Armazenamento de imagens indisponível. Tente novamente." } });
    current = { ...current, images: [{ id: 8, url: "/icone.png", alt_text: "Foto", order: 1, is_primary: true }] };
    await route.fulfill({ json: { id: 8, url: "/icone.png", order: 1, sort_order: 1, is_primary: true, alt_text: "Foto" } });
  });
  await page.route(`**/api/v1/products/admin/${id}`, route => route.fulfill({ json: current }));
  await page.route(`**/api/v1/products/${id}/publish`, route => { events.push("publish"); return route.fulfill({ json: current }); });

  await page.goto("/admin/produtos/novo");
  await expect(page.getByRole("heading", { name: "Novo produto" })).toBeVisible();
  await page.getByRole("textbox", { name: /Nome do produto/ }).fill("Produto de contrato");
  await page.getByRole("combobox", { name: /^Marca/ }).selectOption("3");
  await page.getByRole("checkbox", { name: "Maquiagem" }).check();
  await page.getByRole("spinbutton", { name: /Preço de venda/ }).fill("49.9");
  await page.getByRole("textbox", { name: /^Fornecedor/ }).fill("Fornecedor existente");
  await page.getByRole("spinbutton", { name: /Custo de compra/ }).fill("25");
  await page.getByRole("spinbutton", { name: /Prazo de reposição/ }).fill("2");
  await page.getByRole("spinbutton", { name: /Quantidade inicial/ }).fill("6");
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("textbox", { name: "Descrição", exact: true }).fill("Cor intensa");
  await page.getByRole("spinbutton", { name: /Proteção solar/ }).fill("50");
  await page.getByRole("switch", { name: "Vegano" }).check({ force: true });
  expect(events).toEqual([]);
  await expect(page.getByRole("button", { name: "Salvar e publicar" })).toBeEnabled();
  expect(await noOverflow(page)).toBe(true);
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-product-create.png`, fullPage: true });

  await page.getByRole("button", { name: "Salvar e publicar" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/produtos/${id}$`));
  await expect(page.getByText("Produto salvo como rascunho")).toBeVisible();
  expect(events).toEqual(["create", "upload"]);
  await expect(page.getByRole("button", { name: /Publicar na loja/ })).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText("Foto enviada")).toBeVisible();
  await expect(page.getByRole("button", { name: /Publicar na loja/ })).toBeEnabled();
  expect(events).toEqual(["create", "upload", "upload"]);
});

test("admin rejects invalid required values and invalid images before creating a product", async ({ page }) => {
  await mockAdmin(page);
  const mutations: string[] = [];
  page.on("request", request => { if (request.method() !== "GET" && request.url().includes("/api/")) mutations.push(request.url()); });
  await page.goto("/admin/produtos/novo");
  await page.getByRole("textbox", { name: /Nome do produto/ }).fill("   ");
  await page.getByRole("spinbutton", { name: /Preço de venda/ }).fill("-1");
  await page.getByRole("button", { name: "Salvar como rascunho" }).click();
  await expect(page.getByText("Informe o nome do produto.", { exact: true })).toBeVisible();
  await expect(page.getByText("O preço deve ser maior ou igual a 0.", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Nome do produto/ })).toBeFocused();
  await page.locator('input[type="file"]').setInputFiles({ name: "invalid.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(page.getByRole("alert").filter({ hasText: "não é JPG, PNG ou WEBP" })).toBeVisible();
  expect(mutations).toEqual([]);
});

test("admin edits only the changed fields, adjusts stock with a guard and publishes explicitly", async ({ page }, testInfo) => {
  await mockAdmin(page);
  let current = { ...product };
  const writes: { path: string; body: unknown }[] = [];
  await page.route("**/api/v1/products/admin/all**", route => route.fulfill({ json: [current] }));
  await page.route(`**/api/v1/products/admin/${id}`, route => route.fulfill({ json: current }));
  await page.route(`**/api/v1/products/${id}**`, async route => {
    if (!isWrite(route)) return route.fallback();
    const path = new URL(route.request().url()).pathname.replace(`/api/v1/products/${id}`, "") || "/";
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (path === "/") {
      current = { ...current, price: body.price ?? current.price, description: body.description ?? current.description };
      return route.fulfill({ json: current });
    }
    if (path === "/stock/adjustments") {
      const previous = current.stock_quantity;
      current = { ...current, stock_quantity: body.quantity };
      return route.fulfill({ json: { product_id: id, previous_quantity: previous, quantity: body.quantity, difference: body.quantity - previous, changed: true, updated_at: "" } });
    }
    if (path === "/publish") { current = { ...current, active: true, status: "published" }; return route.fulfill({ json: current }); }
    return route.fulfill({ status: 500, json: { detail: "Unexpected" } });
  });
  await page.route(`**/api/v1/products/${id}/stock/movements**`, route => route.fulfill({ json: [] }));

  await page.goto("/admin/produtos?status=draft");
  await expect(page.getByRole("radio", { name: "Rascunhos" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("link", { name: "Batom", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Batom", exact: true })).toBeVisible();
  const price = page.getByRole("spinbutton", { name: /Preço de venda/ });
  await price.fill("");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("O preço é obrigatório.", { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await price.fill("55.5");
  await page.getByRole("textbox", { name: "Descrição", exact: true }).fill("Nova descrição");
  await expect(page.getByText("Alterações não salvas").first()).toBeVisible();
  await page.getByRole("button", { name: "Salvar alterações" }).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  expect(writes).toEqual([{ path: "/", body: { price: 55.5, description: { text: "Nova descrição", usage_tips: null, ingredients: null } } }]);

  await page.getByRole("button", { name: "Ajustar estoque" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("spinbutton", { name: /Quantidade/ }).fill("3");
  await dialog.getByRole("button", { name: "Confirmar ajuste" }).click();
  await expect(page.getByText("Estoque atualizado")).toBeVisible();
  expect(writes[1]).toEqual({ path: "/stock/adjustments", body: { quantity: 5, expected_quantity: 2, reason: "Entrada de mercadoria" } });

  await page.getByRole("button", { name: /Publicar na loja/ }).click();
  await expect(page.getByText("Produto publicado na loja")).toBeVisible();
  await expect(page.getByText("Publicado", { exact: true }).first()).toBeVisible();
  expect(writes.map(write => write.path)).toEqual(["/", "/stock/adjustments", "/publish"]);
  expect(await noOverflow(page)).toBe(true);
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-product-edit.png`, fullPage: true });
});

test("product preview renders the real storefront page with unsaved data and never writes", async ({ page }) => {
  await mockAdmin(page);
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET" && request.url().includes("/api/")) writes.push(request.url()); });
  await page.route(`**/api/v1/products/admin/${id}`, route => route.fulfill({ json: product }));
  await page.goto(`/admin/produtos/${id}`);
  await page.getByRole("textbox", { name: /Nome do produto/ }).fill("Batom Rosa Prévia");
  await page.getByRole("button", { name: "Pré-visualizar como cliente" }).click();
  const frame = page.frameLocator('iframe[title^="Prévia"]');
  await expect(frame.getByRole("heading", { name: "Batom Rosa Prévia", level: 1 })).toBeVisible();
  await expect(frame.getByText("Bela", { exact: true })).toBeVisible();
  await expect(frame.getByText("Prévia — não publicada")).toBeVisible();
  await frame.getByRole("button", { name: /Adicionar ao carrinho/ }).click();
  await page.getByRole("radio", { name: /Celular/ }).click();
  await expect(frame.getByRole("heading", { name: "Batom Rosa Prévia", level: 1 })).toBeVisible();
  expect(writes).toEqual([]);
});

test("product list stays readable without horizontal overflow", async ({ page }, testInfo) => {
  await mockAdmin(page);
  const long = { ...product, id: "a1000000-0000-4000-8000-000000000002", name: `Produto ${"muito ".repeat(14)}longo`, stock_quantity: 0 };
  await page.route("**/api/v1/products/admin/all**", route => route.fulfill({ json: [product, long] }));
  await page.goto("/admin/produtos");
  await expect(page.getByText(/Produto muito/)).toBeVisible();
  await expect(page.locator('[class*="badge"]', { hasText: "Sem estoque" })).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-product-list.png`, fullPage: true });
});

test("admin previews, saves and explicitly publishes announcement content", async ({ page }, testInfo) => {
  await mockAdmin(page);
  let messages = [{ id: "d1000000-0000-4000-8000-000000000001", text: "Aviso original", destination: "/carrinho", active: true, sort_order: 1 }];
  let publications = 0;
  const revision = () => ({ id: "e1000000-0000-4000-8000-000000000001", status: "draft", updated_at: new Date().toISOString(), published_at: null, messages });
  await page.route("**/api/v1/announcements/admin/draft", async route => {
    if (route.request().method() === "PUT") {
      messages = route.request().postDataJSON().messages.map((message: typeof messages[number], index: number) => ({ ...message, id: `saved-${index}` }));
    }
    await route.fulfill({ json: revision() });
  });
  await page.route("**/api/v1/announcements/admin/publish", async route => {
    publications += 1;
    await route.fulfill({ json: { ...revision(), status: "published", published_at: new Date().toISOString() } });
  });

  await page.goto("/admin/conteudo/avisos");
  await expect(page.getByRole("heading", { name: "Faixa de avisos", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Mensagem 1", exact: true }).fill("Frete grátis neste fim de semana");
  await expect(page.getByRole("region", { name: "Pré-visualização da faixa de avisos" }).getByText("Frete grátis neste fim de semana").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Publicar na loja/ })).toBeDisabled();
  await page.getByRole("button", { name: /Salvar rascunho/ }).click();
  await expect(page.getByText("Rascunho salvo. A loja ainda não foi alterada.")).toBeVisible();
  expect(publications).toBe(0);
  await page.getByRole("button", { name: /Publicar na loja/ }).click();
  await expect(page.getByText("Faixa de avisos publicada na loja.")).toBeVisible();
  expect(publications).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-announcement-content.png`, fullPage: true });
});
