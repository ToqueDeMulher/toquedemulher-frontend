import { expect, test, type Page } from "@playwright/test";
import { PRODUCT_ID, mockAdminApi } from "./fixtures/admin-api";

const pages: [name: string, path: string, heading: RegExp][] = [
  ["Visão geral", "/admin", /Visão geral|Dashboard|Painel/],
  ["Produtos", "/admin/produtos", /^Produtos$/],
  ["Novo produto", "/admin/produtos/novo", /Novo produto/],
  ["Editar produto", `/admin/produtos/${PRODUCT_ID}`, /Lip Oil/],
  ["Categorias", "/admin/catalogo/categorias", /^Categorias$/],
  ["Marcas", "/admin/catalogo/marcas", /^Marcas$/],
  ["Estoque", "/admin/estoque", /^Estoque$/],
  ["Envios", "/admin/envios", /Envios/],
  ["Carrossel", "/admin/personalizacao/conteudo", /Conteúdo da loja/],
  ["Faixa de avisos", "/admin/personalizacao/conteudo?aba=avisos", /Conteúdo da loja/],
  ["Prévia da loja", "/admin/personalizacao/conteudo?aba=previa", /Conteúdo da loja/],
];
const widths = [360, 390, 768, 1366, 1920];

/** Elements that stick out of the viewport without being inside a horizontal scroller. */
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const scrollsX = (element: Element) => {
      const style = getComputedStyle(element);
      return /(auto|scroll|hidden|clip)/.test(style.overflowX) && element.scrollWidth > element.clientWidth;
    };
    const insideScroller = (element: Element) => {
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (scrollsX(parent)) return true;
      }
      return false;
    };
    const describe = (element: Element) => {
      const name = element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40) ?? "";
      return `${element.tagName.toLowerCase()}.${String(element.className).split(" ")[0]} "${name}"`;
    };
    const sticking = [...document.body.querySelectorAll("*")].filter(element => {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) return false;
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || style.position === "fixed") return false;
      return (box.right > viewport + 1 || box.left < -1) && !insideScroller(element);
    }).map(describe);
    return { overflow: document.documentElement.scrollWidth - viewport, sticking: sticking.slice(0, 8) };
  });
}

/**
 * WCAG 2.2 SC 2.5.8: interactive targets of at least 24 × 24 CSS px. A checkbox or radio counts its
 * wrapping label (the clickable area), and visually hidden inputs behind a styled label are skipped.
 */
async function smallTargets(page: Page) {
  return page.evaluate(() => {
    const selector = "main button, main [role=switch], main [role=tab], main input[type=checkbox], main input[type=radio], main select, header button, nav button";
    return [...document.querySelectorAll(selector)].flatMap(element => {
      const target = element.matches("input") ? element.closest("label") ?? element : element;
      const box = target.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || getComputedStyle(target).visibility === "hidden") return [];
      if (element.closest("[aria-hidden=true], [inert]")) return [];
      if (box.width >= 24 && box.height >= 24) return [];
      const name = element.getAttribute("aria-label") ?? target.textContent?.trim().slice(0, 30);
      return [`${element.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}×${Math.round(box.height)}`];
    });
  });
}

test.describe("admin layout at every width", () => {
  test.beforeEach(({ browserName: _ }, testInfo) => test.skip(testInfo.project.name !== "desktop", "widths are set explicitly below"));

  for (const width of widths) {
    test(`${width}px: no horizontal overflow and usable targets on every admin page`, async ({ browser }) => {
      test.setTimeout(120_000);
      const mobile = width < 768;
      const context = await browser.newContext({ viewport: { width, height: mobile ? 800 : 1000 }, isMobile: mobile, hasTouch: width < 1024, reducedMotion: "reduce" });
      const page = await context.newPage();
      await mockAdminApi(page);
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      const report: string[] = [];
      for (const [name, path, heading] of pages) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: heading }), `${name} heading`).toBeVisible();
        await page.waitForLoadState("networkidle");
        const { overflow, sticking } = await layoutProblems(page);
        if (overflow > 0 || sticking.length) report.push(`${name}: overflow ${overflow}px; ${sticking.join(", ")}`);
        const targets = await smallTargets(page);
        if (targets.length) report.push(`${name}: small targets ${targets.join(", ")}`);
      }
      await context.close();
      expect(errors, "page errors").toEqual([]);
      expect(report, report.join("\n")).toEqual([]);
    });
  }
});
