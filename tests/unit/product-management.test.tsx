import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProductManagementPage } from "@/features/admin/pages/ProductManagementPage";

const product = {
  id: "a1000000-0000-4000-8000-000000000001", name: "Batom", slug: "batom", price: 20,
  active: false, status: "draft", image: "", images: [], categories: [{ id: 1, name: "Maquiagem" }],
  category_ids: [1], description: { text: "Cor intensa", usage_tips: null, ingredients: null }, stock_quantity: 5,
};
const categories = [{ id: 1, name: "Maquiagem", active: true }];

function respond(handler: (path: string, options?: RequestInit) => Response | undefined) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, options) => {
    const path = String(url);
    const custom = handler(path, options);
    if (custom) return custom;
    if (path === "/api/v1/products/admin/all") return new Response(JSON.stringify([product]));
    if (path === "/api/v1/products/admin/categories") return new Response(JSON.stringify(categories));
    throw new Error(`Unexpected request: ${path}`);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function openEditor() {
  render(<MemoryRouter><ProductManagementPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /editar/i }));
}

describe("product management persistence", () => {
  beforeEach(() => vi.stubGlobal("confirm", vi.fn(() => true)));

  it("sends the stock with the balance it was based on and confirms with a fresh read", async () => {
    const fetch = respond((path, options) => {
      if (path === `/api/v1/products/${product.id}` && options?.method === "PATCH") {
        const body = JSON.parse(String(options.body));
        expect(body).toMatchObject({ stock_quantity: 12, expected_stock_quantity: 5 });
        return new Response(JSON.stringify({ ...product, stock_quantity: 12 }));
      }
      if (path === `/api/v1/products/admin/${product.id}`) return new Response(JSON.stringify({ ...product, stock_quantity: 12 }));
    });
    await openEditor();
    fireEvent.change(screen.getByLabelText("Estoque do produto"), { target: { value: "12" } });
    expect(screen.getByText("Alterações não salvas")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByText(/12 em estoque/)).toBeVisible());
    expect(fetch).toHaveBeenCalledWith(`/api/v1/products/admin/${product.id}`, expect.anything());
    expect(screen.getByText("Salvo")).toBeVisible();
  });

  it("does not resend an unchanged balance when other fields are edited", async () => {
    respond((path, options) => {
      if (options?.method === "PATCH") {
        const body = JSON.parse(String(options.body));
        expect(body).not.toHaveProperty("stock_quantity");
        expect(body).not.toHaveProperty("expected_stock_quantity");
        return new Response(JSON.stringify({ ...product, price: 25 }));
      }
      if (path === `/api/v1/products/admin/${product.id}`) return new Response(JSON.stringify({ ...product, price: 25 }));
    });
    await openEditor();
    fireEvent.change(screen.getByLabelText("Preço do produto"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByText(/R\$\s?25,00/)).toBeVisible());
  });

  it("explains a stock conflict next to the field and adopts the live balance", async () => {
    let patches = 0;
    respond((_path, options) => {
      if (options?.method === "PATCH") {
        patches += 1;
        return new Response(JSON.stringify({ detail: { message: "O estoque mudou", current_quantity: 3 } }), { status: 409 });
      }
    });
    await openEditor();
    fireEvent.change(screen.getByLabelText("Estoque do produto"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const field = screen.getByLabelText("Estoque do produto");
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getAllByText(/O estoque mudou para 3 enquanto você editava/)[0]).toBeVisible();
    expect(screen.getByText("Erro ao salvar")).toBeVisible();
    expect(field).toHaveValue(12);
    expect(patches).toBe(1);
  });

  it("keeps the editor open and exposes a specific backend error", async () => {
    respond((_path, options) => {
      if (options?.method === "PATCH") return new Response(JSON.stringify({ detail: "Categoria inativa" }), { status: 422 });
    });
    await openEditor();
    fireEvent.change(screen.getByLabelText("Estoque do produto"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Categoria inativa")).toBeVisible();
    expect(screen.getByText("Erro ao salvar")).toBeVisible();
    expect(screen.getByLabelText("Estoque do produto")).toHaveValue(12);
  });
});
