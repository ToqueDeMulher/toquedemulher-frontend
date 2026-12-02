import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProductManagementPage } from "@/features/admin/pages/ProductManagementPage";

const product = {
  id: "a1000000-0000-4000-8000-000000000001", name: "Batom", slug: "batom", price: 20,
  active: false, status: "draft", image: "", images: [], categories: [{ id: 1, name: "Maquiagem" }],
  category_ids: [1], description: { text: "Cor intensa", usage_tips: null, ingredients: null }, stock_quantity: 5,
};

describe("product management persistence", () => {
  beforeEach(() => vi.stubGlobal("confirm", vi.fn(() => true)));

  it("confirms a stock adjustment with a fresh server read", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, options) => {
      const path = String(url);
      if (path === "/api/v1/products/admin/all") return new Response(JSON.stringify([product]));
      if (path === "/api/v1/products/admin/categories") return new Response(JSON.stringify(product.categories));
      if (path === `/api/v1/products/${product.id}` && options?.method === "PATCH") {
        expect(JSON.parse(String(options.body)).stock_quantity).toBe(12);
        return new Response(JSON.stringify({ ...product, stock_quantity: 12 }));
      }
      if (path === `/api/v1/products/admin/${product.id}`) return new Response(JSON.stringify({ ...product, stock_quantity: 12 }));
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter><ProductManagementPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /editar/i }));
    fireEvent.change(screen.getByLabelText("Estoque do produto"), { target: { value: "12" } });
    expect(screen.getByText("Existem alterações não salvas.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByText(/12 em estoque/)).toBeVisible());
    expect(fetch).toHaveBeenCalledWith(`/api/v1/products/admin/${product.id}`, expect.anything());
    expect(screen.getByText("Salvo.")).toBeVisible();
  });

  it("keeps the editor open and exposes a specific backend error", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, options) => {
      if (String(url) === "/api/v1/products/admin/all") return new Response(JSON.stringify([product]));
      if (String(url) === "/api/v1/products/admin/categories") return new Response(JSON.stringify(product.categories));
      if (options?.method === "PATCH") return new Response(JSON.stringify({ detail: "Estoque em atualização concorrente" }), { status: 409 });
      throw new Error(`Unexpected request: ${url}`);
    }));
    render(<MemoryRouter><ProductManagementPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /editar/i }));
    fireEvent.change(screen.getByLabelText("Estoque do produto"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Estoque em atualização concorrente")).toBeVisible();
    expect(screen.getByText("Erro ao salvar.")).toBeVisible();
    expect(screen.getByLabelText("Estoque do produto")).toHaveValue(12);
  });
});
