import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { CategoryLoadStatus, CategoryOptions } from "@/features/admin/components/CategoryOptions";
import { useAdminCategories } from "@/features/admin/hooks/use-admin-categories";
import { CategoriesPage } from "@/features/admin/pages/CategoriesPage";
import { ConfirmProvider } from "@/features/admin/ui";

function Picker() {
  const state = useAdminCategories();
  return <MemoryRouter>
    <select aria-label="Categoria"><CategoryOptions state={state} selected={[4]} /></select>
    <CategoryLoadStatus state={state} />
  </MemoryRouter>;
}

describe("category selection states", () => {
  it("guides the admin when the catalogue has no active category", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ id: 9, name: "Antiga", active: false }]))));
    render(<Picker />);
    expect(await screen.findByRole("link", { name: "Cadastre a primeira categoria" })).toHaveAttribute("href", "/admin/catalogo/categorias");
    expect(screen.getByRole("option", { name: "Nenhuma categoria cadastrada" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Antiga/ })).not.toBeInTheDocument();
  });

  it("shows hierarchy, marks a selected inactive category and offers retry after a failure", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Banco indisponível" }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { id: 1, name: "Maquiagem", active: true, parent_id: null },
        { id: 2, name: "Lábios", active: true, parent_id: 1 },
        { id: 4, name: "Perfumes", active: false, parent_id: null },
      ])));
    vi.stubGlobal("fetch", fetch);
    render(<Picker />);

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Banco indisponível")).toBeVisible();
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByRole("option", { name: "Maquiagem › Lábios" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Perfumes (inativa)" })).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("categories page", () => {
  it("creates the first category and confirms before deleting", async () => {
    let items: object[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, options) => {
      const path = String(url);
      if (path === "/api/v1/categories/admin" && !options?.method) return new Response(JSON.stringify(items));
      if (path === "/api/v1/categories/admin" && options?.method === "POST") {
        const body = JSON.parse(String(options.body));
        expect(body).toMatchObject({ name: "Skincare", parent_id: null, sort_order: 0, active: true });
        items = [{ id: 7, slug: "skincare", description: null, image_url: null, product_count: 0, ...body }];
        return new Response(JSON.stringify(items[0]), { status: 201 });
      }
      if (path === "/api/v1/categories/admin/7" && options?.method === "DELETE") return new Response(null, { status: 204 });
      throw new Error(`Unexpected ${options?.method ?? "GET"} ${path}`);
    });
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter><ConfirmProvider><CategoriesPage /></ConfirmProvider></MemoryRouter>);

    expect(await screen.findByText("Nenhuma categoria cadastrada")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Criar primeira categoria" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(await screen.findByText("Informe o nome da categoria.")).toBeVisible();
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Skincare" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(await screen.findByRole("cell", { name: "Skincare" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Excluir Skincare" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir categoria" }));
    await waitFor(() => expect(screen.queryByRole("cell", { name: "Skincare" })).not.toBeInTheDocument());
    expect(fetch).toHaveBeenCalledWith("/api/v1/categories/admin/7", expect.objectContaining({ method: "DELETE" }));
  });
});
