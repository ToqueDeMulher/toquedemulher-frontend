import { expect, test } from "@playwright/test";

test("categorias do banco aparecem no menu, na hierarquia e nos produtos das categorias superiores", async ({ page }) => {
  const product = {
    id: "662bbc62-27f0-4b4e-9c5a-45a0f7c079cf", slug: "pincel-de-precisao", name: "Pincel de precisão",
    price: 39.9, image: "/icone.png", images: [{ url: "/icone.png", alt: "Pincel" }], brand: "Toque de Mulher",
    category: "pinceis", categories: ["pinceis"], subcategory: "Pincéis", description: "Pincel para maquiagem.",
    composition: "", benefits: "", howToUse: "", rating: 0, reviews: 0, available: true, stockQuantity: 4,
  };
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    const json = path === "/api/v1/categories" ? [
      { id: 10, name: "Acessórios", slug: "acessorios", parent_id: null, description: "Acessórios de beleza." },
      { id: 11, name: "Pincéis", slug: "pinceis", parent_id: 10, description: "Pincéis de maquiagem." },
    ] : path === "/api/v1/products" ? [product]
      : path === "/api/v1/store" ? { free_shipping_threshold: 0, contact_email: null }
      : path === "/api/v1/banners" ? { source: "fallback", slides: [] }
      : path === "/api/v1/announcements" ? { source: "published", messages: [] } : [];
    return route.fulfill({ json });
  });
  await page.goto("/categoria/acessorios");
  await expect(page.getByRole("heading", { level: 1, name: "Acessórios", exact: true })).toBeVisible();
  await expect(page.getByText("Pincel de precisão", { exact: true }).first()).toBeVisible();
  await page.goto("/categoria/pinceis");
  await expect(page.getByRole("heading", { level: 1, name: "Pincéis", exact: true })).toBeVisible();
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.getByRole("link", { name: "Acessórios", exact: true })).toHaveAttribute("href", "/categoria/acessorios");
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Pincéis");
  await expect(page).toHaveURL(/\/categoria\/pinceis$/);
});
