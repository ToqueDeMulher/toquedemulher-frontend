import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Isolated API fixtures only. These are never imported by the application.
const id = "a1000000-0000-4000-8000-000000000001";
const otherId = "a1000000-0000-4000-8000-000000000002";
const user = { id: "b1000000-0000-4000-8000-000000000001", name: "Cliente de teste", email: "cliente@example.test", role: "customer" };
const product = {
  id, slug: "perfume-teste", name: "Perfume do catálogo de teste", price: 199.9,
  image: "/icone.png", images: [{ url: "/icone.png", alt: "Foto de teste" }],
  categories: ["perfumes"], category: "perfumes", subcategory: "floral",
  description: "Descrição cadastrada na API de teste.", composition: "", benefits: "", howToUse: "",
  color: "Rosa", volume: "50 ml", available: true, stockQuantity: 4, rating: 0, reviews: 0,
};
const address = { id: otherId, label: "Casa", cep: "70040010", street: "Endereço de teste", number: "1", neighborhood: "Centro", city: "Brasília", state: "DF", is_default_shipping: true, is_default_billing: false };
const quote = () => ({ id: "c1000000-0000-4000-8000-000000000001", postal_code: "70040010", subtotal: 199.9,
  expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), item_prices: [{ id, name: product.name, unit_price: 199.9 }],
  services: [
    { id: 1, name: "Econômica", company: "Transportadora de teste", price: 0, cost: 15, delivery_min: 7, delivery_max: 9 },
    { id: 2, name: "Expressa", company: "Transportadora de teste", price: 29, cost: 29, delivery_min: 2, delivery_max: 2 },
  ],
});

async function mockStore(page: Page, products = [product]) {
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === "/api/v1/products" ? products
      : path === "/api/v1/categories" ? [{ id: 1, name: "Perfumes", slug: "perfumes", description: "Fragrâncias da loja", parent_id: null }]
      : path === "/api/v1/store" ? { free_shipping_threshold: 150, contact_email: null }
      : path === "/api/v1/addresses/" ? [address]
      : path === "/api/v1/payments/methods" ? ["PIX"]
      : path === "/api/v1/user/login" ? { access_token: "local-test-token", token_type: "bearer" }
      : path === "/api/v1/user/me" ? user : {};
    await route.fulfill({ json: data });
  });
  await page.route("https://accounts.google.com/**", route => route.abort());
}

async function seedCart(page: Page, loggedIn = false) {
  await page.addInitScript(({ id, user, loggedIn }) => {
    localStorage.setItem("tdm_cart_items", JSON.stringify([{ productId: id, quantity: 1, product: { id, price: 0.01, name: "Preço adulterado" } }]));
    if (loggedIn) {
      localStorage.setItem("tdm_access_token", "local-test-token");
      localStorage.setItem("tdm_auth_user", JSON.stringify(user));
    }
  }, { id, user, loggedIn });
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
async function capture(page: Page, name: string, project: string) {
  await mkdir("artifacts/screenshots", { recursive: true });
  await page.evaluate(async () => {
    for (let offset = 0; offset < document.body.scrollHeight; offset += window.innerHeight) {
      window.scrollTo(0, offset);
      await new Promise(requestAnimationFrame);
    }
    window.scrollTo(0, 0);
    await new Promise(requestAnimationFrame);
  });
  await page.screenshot({ path: `artifacts/screenshots/${project}-${name}.png`, fullPage: true, animations: "disabled" });
}

test("API catalog, search, category, product details and real IDs", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await mockStore(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: product.name }).first()).toBeVisible();
  await expect(page.getByText("Lancome - La Vie Est Belle", { exact: false })).toHaveCount(0);
  await noOverflow(page);
  await capture(page, "home", testInfo.project.name);
  await page.getByRole("link", { name: "Explorar perfumes", exact: true }).first().click();
  await expect(page).toHaveURL(/categoria\/perfumes/);
  await expect(page.getByRole("heading", { level: 1, name: "Perfumes", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: product.name })).toBeVisible();
  await noOverflow(page);
  await capture(page, "category", testInfo.project.name);
  await page.getByRole("button", { name: `Ver detalhes do produto ${product.name}` }).click();
  await expect(page).toHaveURL(new RegExp(`/produto/${id}`));
  await expect(page.getByRole("heading", { level: 1, name: product.name })).toBeVisible();
  await expect(page.getByText("Este produto ainda não tem avaliações.")).toBeVisible();
  await expect(page.getByText("50 ml", { exact: true })).toBeVisible();
  await capture(page, "product", testInfo.project.name);
  await page.getByRole("button", { name: "Adicionar ao carrinho", exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]"))).toEqual([{ productId: id, quantity: 1 }]);
  await page.keyboard.press("Escape");
  await page.goto("/busca?q=Perfume");
  await expect(page.getByRole("heading", { name: product.name })).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test("API failure has retry, no demo products; empty and inactive catalog", async ({ page }) => {
  await mockStore(page);
  let fail = true;
  await page.route("**/api/v1/products", route => fail ? route.abort("failed") : route.fulfill({ json: [] }));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Não foi possível conectar à loja");
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByText("Nenhum produto publicado no momento.")).toBeVisible();
  await page.goto(`/produto/${id}`);
  await expect(page.getByRole("heading", { name: "Produto não encontrado" })).toBeVisible();
});

test("zero-stock product cannot be added even if API marks it available", async ({ page }) => {
  await mockStore(page, [{ ...product, available: true, stockQuantity: 0 }]);
  await page.goto(`/produto/${id}`);
  await expect(page.getByRole("button", { name: "Produto indisponível", exact: true })).toBeDisabled();
  await expect(page.getByText("Indisponível", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]"))).toEqual([]);
});

test("help search shows matches from every category", async ({ page }) => {
  await mockStore(page);
  await page.goto("/ajuda");
  await page.getByRole("searchbox", { name: "Buscar dúvidas frequentes por palavra-chave" }).fill("frete");
  await expect(page.getByText("Como funciona o frete grátis?")).toBeVisible();
  await expect(page.getByText("Qual o prazo de entrega?")).toBeVisible();
  await expect(page.getByText("Nenhum resultado encontrado nesta categoria.")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar dúvidas frequentes por palavra-chave" }).fill("");
  await expect(page.getByRole("tab", { name: "Pagamentos" })).toBeVisible();
});

test("store pages expose one main area and mobile hero keeps controls off the title", async ({ page }, testInfo) => {
  await mockStore(page);
  await page.goto("/");
  await expect(page.locator("main")).toHaveCount(1);
  const previous = page.getByRole("button", { name: "Destaque anterior" });
  if (testInfo.project.name === "mobile") await expect(previous).toBeHidden();
  else await expect(previous).toBeVisible();
  for (const path of ["/institucional/contato", "/institucional/privacidade", `/produto/${otherId}`, "/confirm-email", "/redefinir-senha"]) {
    await page.goto(path);
    await expect(page.locator("main")).toHaveCount(1);
  }
});

test("cart revalidates price and quote, retries network failure, selected cost and deadline", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page);
  let attempts = 0;
  await page.route("**/api/v1/shipping/quotes", async route => {
    expect(route.request().postDataJSON().items[0].id).toBe(id);
    expect(route.request().postDataJSON().postal_code).toBe("70040010");
    attempts += 1;
    if (attempts === 1) await route.abort("failed");
    else await route.fulfill({ json: quote() });
  });
  await page.goto("/carrinho");
  await expect(page.getByText("Preço adulterado")).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Diminuir quantidade de ${product.name}` })).toBeDisabled();
  await expect(page.getByText("Valor mínimo atingido.", { exact: false })).toBeVisible();
  await expect(page.getByText("Entrega gratuita confirmada", { exact: false })).toHaveCount(0);
  await page.getByRole("textbox", { name: "CEP para calcular a entrega" }).fill("70040-010");
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Não foi possível conectar à loja");
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByText("Entrega gratuita confirmada na opção selecionada.")).toBeVisible();
  await page.getByRole("radio").nth(1).check();
  await expect(page.getByText("Prazo estimado: 2 dias úteis após postagem.")).toBeVisible();
  await expect(page.getByText("R$ 228,90", { exact: true })).toBeVisible();
  await noOverflow(page);
  await capture(page, "cart", testInfo.project.name);
});

test("cart CEP carries into checkout and completes the address", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page, true);
  await page.route("**/api/v1/addresses/", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  await page.route("**/api/v1/brasil/cep/70040010", route => route.fulfill({
    json: { cep: "70040010", street: "Rua das Flores", neighborhood: "Centro", city: "Brasília", state: "DF" },
  }));
  await page.goto("/carrinho");
  await page.getByRole("textbox", { name: "CEP para calcular a entrega" }).fill("70040010");
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByRole("radio")).toHaveCount(2);
  await page.getByRole("button", { name: "Continuar para entrega" }).click();
  await expect(page).toHaveURL(/checkout\/address/);
  await expect(page.locator("#zipCode")).toHaveValue("70040-010");
  await expect(page.locator("#street")).toHaveValue("Rua das Flores");
  await expect(page.locator("#neighborhood")).toHaveValue("Centro");
  await expect(page.locator("#city")).toHaveValue("Brasília");
  await expect(page.locator("#state")).toHaveValue("DF");
  await capture(page, "checkout-address", testInfo.project.name);
});

test("checkout offers login and preserves cart and return route", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page);
  await page.goto("/checkout/address");
  await page.getByRole("button", { name: "Entrar ou criar conta" }).waitFor();
  await capture(page, "checkout-login", testInfo.project.name);
  await page.getByRole("button", { name: "Entrar ou criar conta" }).click();
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill("Senha@123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/checkout\/address/);
  await expect(page.getByText("Endereço de teste", { exact: false }).first()).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]")[0].productId)).toBe(id);
  await noOverflow(page);
});

test("contact confirms only accepted send, retains message on failure", async ({ page }, testInfo) => {
  await mockStore(page);
  let accepted = false;
  await page.route("**/api/v1/contact", route => route.fulfill({ status: accepted ? 202 : 503, json: accepted ? { message: "Mensagem enviada. Obrigada por entrar em contato." } : { detail: "Não foi possível enviar sua mensagem. Tente novamente." } }));
  await page.goto("/institucional/contato");
  await page.getByLabel("Nome completo", { exact: true }).fill(user.name);
  await page.getByLabel("E-mail", { exact: true }).fill(user.email);
  await page.getByLabel("Assunto").selectOption("Pedido");
  await page.getByLabel("Mensagem", { exact: true }).fill("Preciso de ajuda com meu pedido de teste.");
  await page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(page.getByRole("alert")).toContainText("Sua mensagem foi mantida");
  await expect(page.getByLabel("Mensagem", { exact: true })).not.toBeEmpty();
  await expect(page.getByText("Mensagem enviada.", { exact: false })).toHaveCount(0);
  accepted = true;
  await page.getByRole("button", { name: "Tentar enviar novamente" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Mensagem enviada" })).toBeVisible();
  await expect(page.getByText("(11) 93333-3333")).toHaveCount(0);
  await noOverflow(page);
  await capture(page, "contact", testInfo.project.name);
});

test("redirect alone never approves payment or clears cart", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page, true);
  let status = "pending";
  await page.route("**/api/v1/payments/checkout/cs_test", route => route.fulfill({ json: { session_id: "cs_test", order_id: otherId, status, amount: 199.9, currency: "BRL" } }));
  await page.goto("/checkout/success?session_id=cs_test");
  await expect(page.getByRole("heading", { name: "Aguardando pagamento" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(1);
  await expect(page.getByRole("heading", { name: "Pedido confirmado" })).toHaveCount(0);
  await capture(page, "payment-pending", testInfo.project.name);
  await page.evaluate(({ id }) => sessionStorage.setItem("tdm_checkout_snapshot", JSON.stringify({ sessionId: "cs_test", items: [{ id, quantity: 1 }] })), { id });
  status = "approved";
  await page.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Pagamento confirmado", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(0);
  await noOverflow(page);
});

test("unavailable products cannot be added; mobile menu works", async ({ page }, testInfo) => {
  await mockStore(page, [{ ...product, available: false, stockQuantity: 0 }]);
  await page.goto(`/produto/${id}`);
  await expect(page.getByRole("button", { name: "Produto indisponível", exact: true })).toBeDisabled();
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await expect(page.getByRole("navigation", { name: "Menu do celular" })).toBeVisible();
    await page.getByRole("navigation", { name: "Menu do celular" }).getByRole("link", { name: "Perfumes", exact: true }).click();
    await expect(page).toHaveURL(/categoria\/perfumes/);
  }
  await noOverflow(page);
});

test("checkout sends IDs and selected shipping and keeps cart after payment API failure", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page, true);
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  let submitted: any = null;
  await page.route("**/api/v1/payments/checkout", async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ status: 503, json: { detail: "Pagamento indisponível. Tente novamente." } });
  });
  await page.goto("/checkout/address");
  await page.getByRole("button", { name: "Continuar para pagamento" }).click();
  await expect(page).toHaveURL(/checkout\/payment/);
  await page.getByLabel("Telefone com DDD", { exact: true }).fill("11999999999");
  await page.getByLabel("CPF do destinatário", { exact: true }).fill("52998224725");
  await expect(page.getByRole("button", { name: "Gerar Pix" })).toBeDisabled();
  await page.getByRole("button", { name: "Calcular entrega", exact: true }).click();
  await page.getByRole("radio").nth(1).check();
  await expect(page.getByText("R$ 228,90", { exact: true }).last()).toBeVisible();
  await capture(page, "checkout-payment", testInfo.project.name);
  await page.getByRole("button", { name: "Gerar Pix" }).click();
  await expect.poll(() => submitted).not.toBeNull();
  expect(submitted.items).toEqual([{ id, product_url: `/produto/${id}`, quantity: 1 }]);
  expect(submitted.method).toBe("PIX");
  expect(submitted.shipping.service_id).toBe(2);
  expect(submitted.shipping.quote_id).toBe(quote().id);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(1);
  await expect(page.getByRole("button", { name: "Gerar Pix" })).toBeEnabled();
  await noOverflow(page);
});

test("Pix checkout renders QR and only clears the purchased items after confirmation", async ({ page }, testInfo) => {
  await mockStore(page);
  await seedCart(page, true);
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  await page.route("**/api/v1/payments/checkout", route => route.fulfill({
    json: { session_id: otherId, order_id: otherId },
  }));
  let status = "pending";
  await page.route(`**/api/v1/payments/checkout/${otherId}`, route => route.fulfill({
    json: {
      session_id: otherId, order_id: otherId, status, currency: "BRL", amount: 199.9,
      pix: status === "pending" ? {
        code: "000201-test-code",
        image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAAAAklEQVR4AewaftIAAAJxSURBVO3BUU4sWQwFwTxW7X/LOfyUZCHdpugxPD4cET+wxhRrVLFGFWvUxSdJ+A0qJ0l4SuUkCb9B5VasUcUaVaxRF19QmZCEkyR0KidJ6JLQqZyoTEjCSbFGFWvUxTck4SmVp1SeUumS8K4kPKXyRLFGFWtUsUZd/EFJOFHpVP6SYo0q1qhijbr4A5LwriR0Kv9SsUYVa9TFN6j8BJUuCZ3Kicq7VKYVa1SxRhVr1MUXkvDTktCpdEm4qXRJ6FROkvDTijWqWKOKNSp+4I9Lwk3lLyvWqGKNuvgkCZ3KLQmdSpeEm0qXhE7lJAmdyk9Iwk3llSTcVE6KNapYo4o16uJ/SEKncqLSJeGm0qlMSEKn0qncktCpvKNYo4o1qlijLj5R6ZLwVBJ+WxI6lZMkvEvlloRO5VasUcUadTFI5ZaETqVLwkkSTlQ6ladUTpLwShJuKifFGlWsUcUaFT/wUBI6lS4JE1S6JNxUXknCicqEJHQqt2KNKtaoYo2KH/jHkvCKyjuS0Km8Kwk3lZNijSrWqItPkvAbVG4qryThRKVLwlNJeErliWKNKtaoYo26+ILKhCQ8lYRO5SQJJyqvqNyS0Km8o1ijijWqWKMuviEJT6k8lYROpUvCTaVTOUnCKyo3lS4JncotCZ3KrVijijXq4g9Q6ZLQqTyVhBOVkyR0Kl0SbionxRpVrFHFGnXxByThlSScqJyodEk4UXlF5ZaETuVWrFHFGlWsURffoPITVF5JwlMqJypdEm5JeEXlpnJSrFHFGnXxhST8tCR0Kp3KU0k4UelUTpJwkoRO5VasUcUaVaxR8QNrTLFGFWvUf0CDK5zmwfSaAAAAAElFTkSuQmCC",
        expires_at: new Date(Date.now() + 900_000).toISOString(),
      } : null,
    },
  }));
  await page.goto("/checkout/address");
  await page.getByRole("button", { name: "Continuar para pagamento" }).click();
  await page.getByLabel("Telefone com DDD").fill("11999999999");
  await page.getByLabel("CPF do destinatário").fill("52998224725");
  await page.getByRole("button", { name: "Calcular entrega", exact: true }).click();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Gerar Pix" }).click();
  await expect(page).toHaveURL(/checkout\/pending/);
  await expect(page.getByRole("heading", { name: "Aguardando pagamento" })).toBeVisible();
  const qrCode = page.getByRole("img", { name: "QR Code do pagamento Pix" });
  await expect(qrCode).toBeVisible();
  await expect.poll(() => qrCode.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(50);
  await expect(page.getByLabel("Pix copia e cola")).toHaveValue("000201-test-code");
  await expect(page.getByRole("button", { name: "Copiar código Pix" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(1);
  await noOverflow(page);
  await capture(page, "checkout-pix", testInfo.project.name);

  status = "approved";
  await page.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Pagamento confirmado" })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR Code do pagamento Pix" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(0);
});

test("card opens AbacatePay and verifies payment after returning to the store", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  await page.route("**/api/v1/payments/methods", route => route.fulfill({ json: ["PIX", "CARD"] }));
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  const hostedUrl = "https://app.abacatepay.com/pay/bill_browser_fixture";
  await page.route("**/api/v1/payments/checkout", route => {
    expect(route.request().postDataJSON().method).toBe("CARD");
    return route.fulfill({ json: { session_id: otherId, order_id: otherId, checkout_url: hostedUrl } });
  });
  await page.route(hostedUrl, route => route.fulfill({
    status: 302,
    headers: { location: `http://127.0.0.1:4173/checkout/success?session_id=${otherId}` },
  }));
  let status = "pending";
  await page.route(`**/api/v1/payments/checkout/${otherId}`, route => route.fulfill({
    json: { session_id: otherId, order_id: otherId, status, currency: "BRL", amount: 199.9 },
  }));
  await page.goto("/checkout/address");
  await page.getByRole("button", { name: "Continuar para pagamento" }).click();
  await page.getByLabel("Telefone com DDD").fill("11999999999");
  await page.getByLabel("CPF do destinatário").fill("52998224725");
  await page.getByRole("button", { name: "Calcular entrega", exact: true }).click();
  await page.getByRole("radio").first().check();
  await page.getByLabel("Método", { exact: true }).selectOption("CARD");
  await page.getByRole("button", { name: "Ir para pagamento seguro" }).click();
  await expect(page).toHaveURL(/checkout\/success/);
  await expect(page.getByRole("heading", { name: "Aguardando pagamento" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(1);
  status = "approved";
  await page.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Pagamento confirmado" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(0);
});

test("catalog revalidation reflects admin price and stock changes", async ({ page }) => {
  await mockStore(page);
  await seedCart(page);
  let current = { ...product };
  await page.route("**/api/v1/products", route => route.fulfill({ json: [current] }));
  await page.goto("/carrinho");
  await expect(page.getByRole("button", { name: "Continuar para entrega" })).toBeEnabled();
  current = { ...product, price: 249.9, stockQuantity: 0, available: false };
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Produto indisponível. Remova para continuar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar para entrega" })).toBeDisabled();
  await expect(page.getByText("R$ 249,90", { exact: true }).first()).toBeVisible();
});

test("cart changes invalidate a selected quote", async ({ page }) => {
  await mockStore(page);
  await seedCart(page);
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  await page.goto("/carrinho");
  await page.getByRole("textbox", { name: "CEP para calcular a entrega" }).fill("70040010");
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
  await expect(page.getByRole("radio")).toHaveCount(2);
  await page.getByRole("button", { name: `Aumentar quantidade de ${product.name}` }).click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText("Subtotal sem frete", { exact: true })).toBeVisible();
});

test("cancellation requires server confirmation and preserves cart", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  let confirmed = false;
  await page.route(`**/api/v1/payments/checkout/${otherId}/cancel`, route => route.fulfill({
    status: confirmed ? 200 : 503,
    json: confirmed ? { status: "cancelled", session_id: "cs_cancelled", order_id: otherId, amount: 199.9, currency: "BRL" }
      : { detail: "Não foi possível confirmar o cancelamento." },
  }));
  await page.goto(`/checkout/failure?order_id=${otherId}`);
  await expect(page.getByRole("heading", { name: "Erro de comunicação" })).toBeVisible();
  confirmed = true;
  await page.getByRole("button", { name: "Verificar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Pagamento cancelado", exact: true }).last()).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]").length)).toBe(1);
});

test("expired confirmation offers resend and preserves email on failure", async ({ page }) => {
  await mockStore(page);
  await page.route("**/api/v1/user/confirm-email", route => route.fulfill({
    status: 400, json: { detail: "Link expirado" },
  }));
  let accepted = false;
  let submitted: unknown;
  const message = "Se houver uma conta pendente, enviaremos um novo link de confirmacao.";
  await page.route("**/api/v1/user/resend-confirmation", async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ status: accepted ? 200 : 503,
      json: accepted ? { mensagem: message } : { detail: "Serviço indisponível. Tente novamente." },
    });
  });
  await page.goto("/confirm-email?token=expired-test-token");
  await expect(page.getByRole("heading", { name: "Nao conseguimos confirmar" })).toBeVisible();
  await page.getByLabel("E-mail da conta").fill(user.email);
  await page.getByRole("button", { name: "Reenviar confirmação" }).click();
  await expect(page.getByRole("alert")).toContainText("Serviço indisponível");
  await expect(page.getByLabel("E-mail da conta")).toHaveValue(user.email);
  accepted = true;
  await page.getByRole("button", { name: "Reenviar confirmação" }).click();
  await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
  expect(submitted).toEqual({ email: user.email });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await noOverflow(page);
});

test("confirmation without token offers resend; successful confirmation offers login", async ({ page }) => {
  await mockStore(page);
  await page.goto("/login");
  await page.getByRole("link", { name: "Reenviar confirmação" }).click();
  await expect(page).toHaveURL(/\/confirm-email$/);
  await expect(page.getByLabel("E-mail da conta")).toBeVisible();
  await page.route("**/api/v1/user/confirm-email", route => route.fulfill({
    json: { mensagem: "Email confirmado com sucesso." },
  }));
  await page.goto("/confirm-email?token=valid-test-token");
  await expect(page.getByRole("heading", { name: "Email confirmado" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Entrar na conta" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reenviar confirmação" })).toHaveCount(0);
});

test("password reset displays the backend confirmation message", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  const message = "Sua nova senha foi salva. Entre novamente.";
  await page.route("**/api/v1/user/reset-password", async route => {
    expect(route.request().postDataJSON()).toEqual({ token: "valid-test-token", new_password: "NovaSenha@123" });
    await route.fulfill({ json: { mensagem: message } });
  });
  await page.goto("/redefinir-senha?token=valid-test-token");
  await page.getByLabel("Nova senha", { exact: true }).fill("NovaSenha@123");
  await page.getByLabel("Confirme a nova senha", { exact: true }).fill("NovaSenha@123");
  await page.getByRole("button", { name: "Redefinir senha", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Senha redefinida" })).toBeVisible();
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tdm_access_token"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("tdm_auth_user"))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]"))).toEqual([{ productId: id, quantity: 1 }]);
  await page.getByRole("link", { name: "Entrar na conta", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("password change signs out only after success and preserves the cart", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  for (const path of ["user/me/orders", "user/me/reviews", "payment-methods/"]) {
    await page.route(`**/api/v1/${path}`, route => route.fulfill({ json: [] }));
  }
  let accepted = false;
  await page.route("**/api/v1/user/me/password", async route => {
    expect(route.request().postDataJSON()).toEqual({ current_password: "SenhaAtual@123", new_password: "NovaSenha@123" });
    await route.fulfill({ status: accepted ? 200 : 400,
      json: accepted ? { mensagem: "Senha alterada." } : { detail: "Senha atual incorreta." },
    });
  });
  await page.goto("/perfil?tab=settings");
  const passwordForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Alterar senha" }) });
  await passwordForm.getByLabel("Senha atual", { exact: true }).fill("SenhaAtual@123");
  await page.getByLabel("Nova senha", { exact: true }).fill("NovaSenha@123");
  await page.getByLabel("Confirmar senha", { exact: true }).fill("NovaSenha@123");
  await page.getByRole("button", { name: "Alterar senha" }).click();
  await expect(page.getByText("Senha atual incorreta.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tdm_access_token"))).toBe("local-test-token");
  accepted = true;
  await page.getByRole("button", { name: "Alterar senha" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem("tdm_access_token"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("tdm_auth_user"))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items") ?? "[]"))).toEqual([{ productId: id, quantity: 1 }]);
});

test("login survives 401, network and profile 403 failures before persisting a validated session", async ({ page }) => {
  await mockStore(page);
  await seedCart(page);
  for (const path of ["user/me/orders", "user/me/reviews", "payment-methods/"]) {
    await page.route(`**/api/v1/${path}`, route => route.fulfill({ json: [] }));
  }
  let attempts = 0;
  let profileRequests = 0;
  await page.route("**/api/v1/user/login", async route => {
    expect(route.request().postDataJSON()).toEqual({ email: user.email, password: "Fixture@123" });
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 401, json: { detail: "Credenciais inválidas." } });
    if (attempts === 2) return route.abort("failed");
    return route.fulfill({ json: { access_token: "validated-fixture-token", token_type: "bearer" } });
  });
  await page.route("**/api/v1/user/me", async route => {
    expect(route.request().headers().authorization).toBe("Bearer validated-fixture-token");
    profileRequests++;
    return route.fulfill({ status: profileRequests === 1 ? 403 : 200,
      json: profileRequests === 1 ? { detail: "Conta sem permissão." } : user });
  });
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(user.email);
  await page.getByLabel("Senha", { exact: true }).fill("Fixture@123");
  const messages = ["Credenciais inválidas.",
    "Não foi possível conectar à loja. Confira sua conexão e tente novamente.", "Conta sem permissão."];
  for (const [index, message] of messages.entries()) {
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.locator('p[aria-live="polite"]')).toHaveText(message);
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeEnabled();
    await expect(page.getByLabel("E-mail", { exact: true })).toHaveValue(user.email);
    await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("Fixture@123");
    expect(profileRequests).toBe(index < 2 ? 0 : 1);
    expect(await page.evaluate(() => localStorage.getItem("tdm_access_token"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("tdm_auth_user"))).toBeNull();
  }
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/perfil$/);
  expect(attempts).toBe(4);
  expect(await page.evaluate(() => localStorage.getItem("tdm_access_token"))).toBe("validated-fixture-token");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_auth_user")!))).toEqual(user);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items")!))).toEqual([{ productId: id, quantity: 1 }]);
});

test("checkout prevents simultaneous submissions, reuses a retry key and changes it for a new payment method", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  await page.route("**/api/v1/payments/methods", route => route.fulfill({ json: ["PIX", "CARD"] }));
  await page.route("**/api/v1/shipping/quotes", route => route.fulfill({ json: quote() }));
  const attempts: { idempotency_key: string; method: string }[] = [];
  let received!: () => void;
  let release!: () => void;
  const firstReceived = new Promise<void>(resolve => { received = resolve; });
  const firstResponse = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/payments/checkout", async route => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) {
      received();
      await firstResponse;
    }
    await route.fulfill({ status: 503, json: { detail: "Pagamento temporariamente indisponível." } });
  });
  await page.goto("/checkout/address");
  await page.getByRole("button", { name: "Continuar para pagamento" }).click();
  await page.getByLabel("Telefone com DDD", { exact: true }).fill("11999999999");
  await page.getByLabel("CPF do destinatário", { exact: true }).fill("52998224725");
  await page.getByRole("button", { name: "Calcular entrega", exact: true }).click();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Gerar Pix" }).click();
  try {
    await firstReceived;
    const submitting = page.getByRole("button", { name: "Criando pagamento...", exact: true });
    await expect(submitting).toBeDisabled();
    // A second native form submission must also respect the in-flight guard.
    await submitting.evaluate(button => (button as HTMLButtonElement).form!.requestSubmit());
  } finally {
    release();
  }
  await expect(page.getByRole("button", { name: "Gerar Pix" })).toBeEnabled();
  expect(attempts).toHaveLength(1);
  expect(attempts[0].idempotency_key).toMatch(/^[a-f0-9-]{36}$/i);
  await page.getByRole("button", { name: "Gerar Pix" }).click();
  await expect.poll(() => attempts.length).toBe(2);
  await expect(page.getByRole("button", { name: "Gerar Pix" })).toBeEnabled();
  expect(attempts[1]).toEqual(attempts[0]);
  await page.getByLabel("Método", { exact: true }).selectOption("CARD");
  await page.getByRole("button", { name: "Ir para pagamento seguro" }).click();
  await expect.poll(() => attempts.length).toBe(3);
  await expect(page.getByRole("button", { name: "Ir para pagamento seguro" })).toBeEnabled();
  expect(attempts[2].idempotency_key).not.toBe(attempts[0].idempotency_key);
  expect(attempts[2].method).toBe("CARD");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items")!))).toEqual([{ productId: id, quantity: 1 }]);
});

test("a success return URL cannot approve a rejected payment or consume its cart snapshot", async ({ page }) => {
  await mockStore(page);
  await seedCart(page, true);
  const snapshot = { sessionId: otherId, orderId: otherId, items: [{ id, quantity: 1 }] };
  await page.addInitScript(snapshot => sessionStorage.setItem("tdm_checkout_snapshot", JSON.stringify(snapshot)), snapshot);
  await page.route(`**/api/v1/payments/checkout/${otherId}`, route => route.fulfill({
    json: { session_id: otherId, order_id: otherId, status: "rejected", amount: 199.9, currency: "BRL" },
  }));
  await page.goto(`/checkout/success?session_id=${otherId}`);
  await expect(page.getByRole("heading", { name: "Pagamento recusado", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pagamento confirmado", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tdm_cart_items")!))).toEqual([{ productId: id, quantity: 1 }]);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("tdm_checkout_snapshot")!))).toEqual(snapshot);
  await page.getByRole("button", { name: "Voltar ao carrinho", exact: true }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await expect(page.getByRole("button", { name: "Continuar para entrega" })).toBeEnabled();
});
