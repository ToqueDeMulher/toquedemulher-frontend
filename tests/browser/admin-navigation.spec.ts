import { expect, test } from "@playwright/test";
import { mockAdminApi } from "./fixtures/admin-api";

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "os tamanhos são definidos em cada cenário");
  await mockAdminApi(page);
});

test("tablet mostra o conteúdo acima da dobra e permite navegar pelo menu", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/admin/produtos");
  await expect(page.getByRole("heading", { level: 1, name: "Produtos", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Menu do painel" });
  await menu.getByRole("link", { name: "Marcas", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Marcas", exact: true })).toBeInViewport();
  await expect(menu).not.toBeVisible();
});

test("todos os filtros de status ficam visíveis no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/produtos");
  const archived = page.getByRole("radio", { name: "Arquivados", exact: true });
  await expect(archived).toBeInViewport();
  await archived.click();
  await expect(archived).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/status=archived/);
});
