import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProductListPage } from "@/features/admin/pages/ProductListPage";

const base = {
  slug: "x", active: false, status: "draft", image: "", images: [], description: { text: "x" }, brand_id: null, brand: null,
  primary_category_id: null, categories: [], category_ids: [],
};
const products = [
  { ...base, id: "p1", name: "Batom Rosa", price: 49.9, stock_quantity: 0, status: "published", active: true,
    brand: { id: 3, name: "Bela" }, categories: [{ id: 1, name: "Maquiagem", active: true }], category_ids: [1], primary_category_id: 1 },
  { ...base, id: "p2", name: "Sérum", price: 120, stock_quantity: 3 },
  { ...base, id: "p3", name: "Perfume", price: 220, stock_quantity: 40 },
];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function api(handler: (path: string, init?: RequestInit) => Response | undefined = () => undefined) {
  const calls: { path: string; method: string }[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, init) => {
    const path = String(url);
    calls.push({ path, method: init?.method ?? "GET" });
    const custom = handler(path, init);
    if (custom) return custom;
    if (path.startsWith("/api/v1/products/admin/all")) return json(products);
    if (path === "/api/v1/products/admin/categories") return json([{ id: 1, name: "Maquiagem", active: true }]);
    if (path === "/api/v1/brands/admin") return json([{ id: 3, name: "Bela", product_count: 1 }]);
    throw new Error(`Unexpected request: ${path}`);
  }));
  return calls;
}
const renderList = (path = "/admin/produtos") => render(<MemoryRouter initialEntries={[path]}><ProductListPage /></MemoryRouter>);

beforeEach(() => vi.stubGlobal("confirm", vi.fn(() => true)));

describe("product list", () => {
  it("shows brand, category, price, stock and status for each product", async () => {
    api();
    renderList();
    const row = (await screen.findByRole("link", { name: "Batom Rosa" })).closest("tr")!;
    expect(within(row).getByText("Bela")).toBeVisible();
    expect(within(row).getByText("Maquiagem")).toBeVisible();
    expect(within(row).getByText(/R\$\s*49,90/)).toBeVisible();
    expect(within(row).getByText("Sem estoque")).toBeVisible();
    expect(within(row).getByText("Publicado")).toBeVisible();
    expect(within(screen.getByRole("link", { name: "Sérum" }).closest("tr")!).getByText("3 un. · baixo")).toBeVisible();
    expect(screen.getByText(/Mostrando/)).toHaveTextContent("Mostrando 1–3 de 3 produtos");
  });

  it("filters by status on the server and by stock on screen", async () => {
    const calls = api();
    renderList();
    await screen.findByRole("link", { name: "Perfume" });
    fireEvent.click(screen.getByRole("radio", { name: "Arquivados" }));
    await waitFor(() => expect(calls.some(call => call.path === "/api/v1/products/admin/all?status=archived")).toBe(true));
    fireEvent.change(screen.getByLabelText("Estoque"), { target: { value: "out" } });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Perfume" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Batom Rosa" })).toBeVisible();
  });

  it("explains an empty catalogue and a failed load with retry", async () => {
    let fail = true;
    api(path => {
      if (!path.startsWith("/api/v1/products/admin/all")) return undefined;
      if (fail) { fail = false; return json({ detail: "Banco indisponível" }, 503); }
      return json([]);
    });
    renderList();
    expect(await screen.findByText("Banco indisponível")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhum produto cadastrado")).toBeVisible();
  });

  it("archives only after confirmation and removes the row once the API confirms", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const calls = api(path => path.endsWith("/p3/archive") ? json({ ...products[2], status: "archived", archived_at: "2026-12-02" }) : undefined);
    renderList();
    await screen.findByRole("link", { name: "Perfume" });
    const openMenu = () => {
      const trigger = screen.getByRole("button", { name: "Mais ações para Perfume" });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
      fireEvent.keyDown(trigger, { key: "Enter" });
    };
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Arquivar" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(calls.some(call => call.method === "POST")).toBe(false);
    confirm.mockReturnValue(true);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Arquivar" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Perfume" })).not.toBeInTheDocument());
    expect(calls.filter(call => call.method === "POST").map(call => call.path)).toEqual(["/api/v1/products/p3/archive"]);
  });
});
