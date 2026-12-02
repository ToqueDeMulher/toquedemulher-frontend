import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

type Slide = Record<string, unknown> & { banner_key: string; title: string; active: boolean; sort_order: number };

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
}

/** A real, decodable PNG wide enough for the desktop minimum (1200 px). */
async function widePng(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 660;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 1600, 660);
    gradient.addColorStop(0, "#f6e6ea");
    gradient.addColorStop(1, "#7a2048");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1600, 660);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name: "verao.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

test("admin builds the carousel as a draft, previews it on the real home page and publishes explicitly", async ({ page }, testInfo) => {
  await mockAdmin(page);
  let slides: Slide[] = [];
  let published: { published_at: string; slides: Slide[] } | null = null;
  const writes: string[] = [];
  const revision = () => ({ id: "rev", status: "draft", updated_at: new Date().toISOString(), published_at: null, slides, published,
    has_unpublished_changes: JSON.stringify(slides) !== JSON.stringify(published?.slides ?? []) });
  let uploadedAsset = "";
  await page.route("**/api/v1/banners/admin/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") writes.push(`${request.method()} ${path}`);
    if (path.endsWith("/draft") && request.method() === "PUT") {
      slides = request.postDataJSON().slides.map((slide: Slide, index: number) => ({ ...slide, id: `s${index}`, banner_key: slide.banner_key ?? `key-${index}` }));
      return route.fulfill({ json: revision() });
    }
    if (path.endsWith("/draft")) return route.fulfill({ json: revision() });
    if (path.endsWith("/assets") && request.method() === "POST") {
      const body = request.postDataBuffer()?.toString("latin1") ?? "";
      expect(body).toContain('name="variant"\r\n\r\ndesktop');
      expect(body).toMatch(/filename="verao\.(webp|png)"/);
      uploadedAsset = "/icone.png";
      return route.fulfill({ status: 201, json: { id: "asset", url: uploadedAsset, width: 1600, height: 660, size_bytes: 52000,
        content_type: "image/webp", variant: "desktop", created_at: new Date().toISOString(), in_use: false } });
    }
    if (path.endsWith("/publish")) {
      published = { published_at: new Date().toISOString(), slides };
      return route.fulfill({ json: revision() });
    }
    return route.fulfill({ status: 500, json: { detail: "Unexpected" } });
  });
  await page.route("**/api/v1/announcements/admin/draft", route => route.fulfill({ json: {
    id: "ann", status: "draft", updated_at: new Date().toISOString(), published_at: null,
    messages: [{ id: "m1", text: "Frete grátis no fim de semana", destination: "/carrinho", active: true, sort_order: 1 }] } }));

  await page.goto("/admin/personalizacao/conteudo");
  await expect(page.getByRole("heading", { name: "Conteúdo da loja" })).toBeVisible();
  await expect(page.getByText(/exibe os destaques padrão/)).toBeVisible();
  await page.getByRole("button", { name: "Adicionar primeiro banner" }).click();
  await page.locator('input[type="file"]').first().setInputFiles(await widePng(page));
  await expect(page.getByText("Imagem para computador enviada")).toBeVisible();
  await page.getByRole("textbox", { name: /^Título/ }).fill("Coleção de verão");
  await page.getByRole("textbox", { name: /^Subtítulo/ }).fill("Leveza para os dias quentes.");
  await page.getByRole("textbox", { name: /Texto do botão/ }).fill("Ver coleção");
  await page.getByRole("combobox", { name: /Destino do botão/ }).fill("/categoria/skincare");
  await page.getByRole("textbox", { name: /Descrição da imagem/ }).fill("Degradê rosado");
  await expect(page.getByRole("button", { name: /Publicar carrossel/ })).toBeDisabled();
  expect(writes).toEqual(["POST /api/v1/banners/admin/assets"]);

  await page.getByRole("tab", { name: /Prévia/ }).click();
  const desktop = page.frameLocator('iframe[title="Prévia da página inicial no computador"]');
  await expect(desktop.getByText("Coleção de verão").first()).toBeVisible();
  await expect(desktop.getByText("Frete grátis no fim de semana").first()).toBeVisible();
  const mobile = page.frameLocator('iframe[title="Prévia da página inicial no celular"]');
  await expect(mobile.getByText("Coleção de verão").first()).toBeVisible();
  expect(writes).toEqual(["POST /api/v1/banners/admin/assets"]);
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-store-preview.png`, fullPage: true });

  await page.getByRole("tab", { name: /Carrossel/ }).click();
  await expect(page.getByRole("textbox", { name: /^Título/ })).toHaveValue("Coleção de verão");
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByText("Rascunho do carrossel salvo")).toBeVisible();
  expect(slides[0]).toMatchObject({ title: "Coleção de verão", subtitle: "Leveza para os dias quentes.", button_label: "Ver coleção",
    destination: "/categoria/skincare", alt_text: "Degradê rosado", desktop_image_url: uploadedAsset, mobile_image_url: null, active: true, sort_order: 1 });
  await page.getByRole("button", { name: /Publicar carrossel/ }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("1 banner");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  expect(writes.filter(write => write.endsWith("/publish"))).toEqual([]);
  await page.getByRole("button", { name: /Publicar carrossel/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publicar na loja" }).click();
  await expect(page.getByText("Carrossel publicado")).toBeVisible();
  await expect(page.getByText("Igual ao publicado")).toBeVisible();
  expect(writes).toEqual(["POST /api/v1/banners/admin/assets", "PUT /api/v1/banners/admin/draft", "POST /api/v1/banners/admin/publish"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `artifacts/screenshots/${testInfo.project.name}-store-content.png`, fullPage: true });
});

test("the home page shows the published carousel with a mobile image, and the built-in campaigns before publishing", async ({ page }) => {
  await mockAdmin(page);
  let response: unknown = { source: "fallback", slides: [] };
  await page.route("**/api/v1/banners", route => route.fulfill({ json: response }));
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Explorar perfumes" }).first()).toBeVisible();

  response = { source: "published", slides: [{ id: "b1", title: "Coleção de verão", subtitle: "Leveza", button_label: "Ver coleção",
    destination: "/categoria/skincare", alt_text: "Degradê rosado", desktop_image_url: "/icone.png", mobile_image_url: "/icone.png?mobile", sort_order: 1 }] };
  await page.goto("/ajuda");
  await page.goto("/");
  await expect(page.getByText("Coleção de verão")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver coleção" }).first()).toHaveAttribute("href", "/categoria/skincare");
  await expect(page.locator('picture source[media="(max-width: 639px)"]')).toHaveAttribute("srcset", "/icone.png?mobile");
  await expect(page.getByRole("img", { name: "Degradê rosado" })).toBeVisible();
});

test("the old announcements address opens the announcement tab", async ({ page }) => {
  await mockAdmin(page);
  await page.goto("/admin/conteudo/avisos");
  await expect(page).toHaveURL(/\/admin\/personalizacao\/conteudo\?aba=avisos$/);
  await expect(page.getByRole("tab", { name: /Faixa de avisos/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("navigation", { name: "Você está em" })).toContainText("Conteúdo da loja");
});
