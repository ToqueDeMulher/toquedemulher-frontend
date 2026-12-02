import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ProductEditorPage } from "@/features/admin/pages/ProductEditorPage";

const productId = "a1000000-0000-4000-8000-000000000001";
const categories = [{ id: 1, name: "Maquiagem", slug: "maquiagem", active: true }, { id: 2, name: "Antiga", slug: "antiga", active: false }];
const brands = [{ id: 3, name: "Bela", product_count: 1 }];
const stored = {
  id: productId, name: "Batom", slug: "batom", price: 49.9, active: false, status: "draft", brand_id: 3, brand: { id: 3, name: "Bela" },
  primary_category_id: 1, image: "/a.webp", images: [{ id: 9, url: "/a.webp", alt_text: null, order: 1, is_primary: true }],
  categories: [categories[0]], category_ids: [1], description: { text: "Cor intensa", usage_tips: null, ingredients: null },
  stock_quantity: 4, vegan: false, cruelty_free: true, hypoallergenic: false,
};

type Handler = (path: string, init?: RequestInit) => Response | Promise<Response> | undefined;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function api(handler: Handler = () => undefined) {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, init) => {
    const path = String(url);
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
    const custom = await handler(path, init);
    if (custom) return custom;
    if (path === "/api/v1/products/admin/categories") return json(categories);
    if (path === "/api/v1/brands/admin") return json(brands);
    if (path === `/api/v1/products/admin/${productId}`) return json(stored);
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, calls, writes: () => calls.filter(call => call.method !== "GET") };
}

function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }
function renderEditor(path = "/admin/produtos/novo") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/produtos/novo" element={<ProductEditorPage mode="create" />} />
        <Route path="/admin/produtos/:productId" element={<><ProductEditorPage mode="edit" /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillRequired() {
  fireEvent.change(screen.getByLabelText(/Nome do produto/), { target: { value: "Batom Rosa" } });
  fireEvent.change(screen.getByLabelText(/Preço de venda/), { target: { value: "49.9" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Maquiagem" }));
  fireEvent.change(screen.getByRole("textbox", { name: /^Descrição/ }), { target: { value: "Cor intensa" } });
  fireEvent.change(screen.getByLabelText(/Quantidade inicial/), { target: { value: "6" } });
}
const addPhotos = (...names: string[]) => fireEvent.change(document.querySelector('input[type="file"]')!, {
  target: { files: names.map(name => new File(["fixture"], name, { type: "image/png" })) },
});

beforeEach(() => {
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("scrollTo", vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("product editor — create", () => {
  it("shows errors next to the fields and sends nothing when required data is missing", async () => {
    const server = api();
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Salvar como rascunho" }));
    expect(await screen.findByText("Informe o nome do produto.")).toBeVisible();
    expect(screen.getByLabelText(/Nome do produto/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Preço de venda/)).toHaveAccessibleDescription(/O preço é obrigatório/);
    expect(server.writes()).toHaveLength(0);
  });

  it("keeps publishing disabled until the checklist is complete", async () => {
    api();
    renderEditor();
    const publish = await screen.findByRole("button", { name: "Salvar e publicar" });
    expect(publish).toBeDisabled();
    await fillRequired();
    expect(publish).toBeDisabled();
    addPhotos("frente.png");
    await waitFor(() => expect(publish).toBeEnabled());
  });

  it("creates the draft, uploads photos in the chosen order, publishes and only then opens the editor", async () => {
    const uploads: FormData[] = [];
    const server = api((path, init) => {
      if (path === "/api/v1/products" && init?.method === "POST") return json({ id: productId, slug: "batom-rosa", name: "Batom Rosa", message: "ok" });
      if (path.endsWith("/images/upload")) {
        uploads.push(init?.body as FormData);
        return json({ id: uploads.length, url: `/img/${uploads.length}`, order: uploads.length, sort_order: uploads.length, is_primary: uploads.length === 1, alt_text: null });
      }
      if (path.endsWith("/publish")) return json({ ...stored, active: true, status: "published" });
      return undefined;
    });
    renderEditor();
    await fillRequired();
    addPhotos("frente.png", "verso.png");
    fireEvent.click(await screen.findByRole("button", { name: "Mover foto 2 para a esquerda" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar e publicar" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(`/admin/produtos/${productId}`));
    const create = server.calls.find(call => call.path === "/api/v1/products" && call.method === "POST")!;
    expect(create.body).toMatchObject({ name: "Batom Rosa", price: 49.9, active: false, category_ids: [1], primary_category_id: 1, stock_quantity: 6 });
    expect(uploads.map(body => [(body.get("file") as File).name, body.get("order")])).toEqual([["verso.png", "1"], ["frente.png", "2"]]);
    const order = server.writes().map(call => call.path.replace(`/api/v1/products/${productId}`, ""));
    expect(order).toEqual(["/api/v1/products", "/images/upload", "/images/upload", "/publish"]);
  });

  it("does not publish when a photo fails and keeps the product as a draft", async () => {
    const server = api((path, init) => {
      if (path === "/api/v1/products" && init?.method === "POST") return json({ id: productId, slug: "batom", name: "Batom", message: "ok" });
      if (path.endsWith("/images/upload")) return json({ detail: "Armazenamento indisponível." }, 503);
      return undefined;
    });
    renderEditor();
    await fillRequired();
    addPhotos("frente.png");
    fireEvent.click(await screen.findByRole("button", { name: "Salvar e publicar" }));
    await waitFor(() => expect(screen.getByTestId("where")).toBeInTheDocument());
    expect(server.writes().some(call => call.path.endsWith("/publish"))).toBe(false);
  });

  it("keeps everything typed and explains a backend rejection", async () => {
    const server = api((path, init) => path === "/api/v1/products" && init?.method === "POST"
      ? json({ detail: "Já existe um produto com este slug." }, 409) : undefined);
    renderEditor();
    await fillRequired();
    fireEvent.click(screen.getByRole("button", { name: "Salvar como rascunho" }));
    expect(await screen.findByText("Já existe um produto com este slug.")).toBeVisible();
    expect(screen.getByLabelText(/Nome do produto/)).toHaveValue("Batom Rosa");
    expect(screen.getByText("Erro ao salvar")).toBeVisible();
    expect(server.writes()).toHaveLength(1);
  });

  it("warns that a creation may have happened when the response is lost", async () => {
    api((path, init) => { if (path === "/api/v1/products" && init?.method === "POST") throw new TypeError("Failed to fetch"); return undefined; });
    renderEditor();
    await fillRequired();
    fireEvent.click(screen.getByRole("button", { name: "Salvar como rascunho" }));
    expect(await screen.findByText(/A criação pode ter sido concluída/)).toBeVisible();
  });

  it("creates a brand inline and selects it", async () => {
    const server = api((path, init) => path === "/api/v1/brands/admin" && init?.method === "POST" ? json({ id: 8, name: "Nova Marca", product_count: 0 }, 201) : undefined);
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Nova marca" }));
    fireEvent.change(screen.getByLabelText(/Nome da nova marca/), { target: { value: "  Nova   Marca " } });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar marca" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: /^Marca/ })).toHaveValue("8"));
    expect(server.writes()[0].body).toEqual({ name: "Nova Marca" });
  });

  it("guides the admin when no category exists and offers a retry on errors", async () => {
    let fail = true;
    api(path => {
      if (path !== "/api/v1/products/admin/categories") return undefined;
      if (fail) { fail = false; return json({ detail: "Falha temporária" }, 500); }
      return json([]);
    });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("link", { name: /Cadastre a primeira categoria/ })).toBeVisible();
  });
});

describe("product editor — edit", () => {
  it("saves only the changed fields, re-reads the product and never sends stock", async () => {
    const server = api((path, init) => {
      if (path === `/api/v1/products/${productId}` && init?.method === "PATCH") return json({ ...stored, price: 55 });
      return undefined;
    });
    renderEditor(`/admin/produtos/${productId}`);
    const price = await screen.findByLabelText(/Preço de venda/);
    fireEvent.change(price, { target: { value: "55" } });
    expect(screen.getByText("Alterações não salvas")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(screen.getAllByText(/^Salvo/).length).toBeGreaterThan(0));
    expect(server.writes()).toEqual([{ path: `/api/v1/products/${productId}`, method: "PATCH", body: { price: 55 } }]);
    expect(server.calls.filter(call => call.path === `/api/v1/products/admin/${productId}`)).toHaveLength(2);
  });

  it("does not report success when saving fails", async () => {
    api((path, init) => path === `/api/v1/products/${productId}` && init?.method === "PATCH" ? json({ detail: "Serviço indisponível" }, 503) : undefined);
    renderEditor(`/admin/produtos/${productId}`);
    fireEvent.change(await screen.findByLabelText(/Preço de venda/), { target: { value: "55" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Erro ao salvar")).toBeVisible();
    expect(screen.queryByText(/^Salvo/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Preço de venda/)).toHaveValue(55);
  });

  it("opens the preview without saving or publishing anything", async () => {
    const server = api();
    renderEditor(`/admin/produtos/${productId}`);
    fireEvent.change(await screen.findByLabelText(/Preço de venda/), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Pré-visualizar como cliente" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTitle(/Prévia: Batom — computador/)).toHaveAttribute("src", "/previa/produto");
    expect(within(dialog).getByText(/Visualizar não salva nem publica/)).toBeVisible();
    expect(server.writes()).toHaveLength(0);
  });

  it("adjusts stock in its own dialog, guarded by the balance on screen", async () => {
    const server = api((path, init) => {
      if (path.endsWith("/stock/movements?limit=10")) return json([]);
      if (path.endsWith("/stock/adjustments") && init?.method === "POST") {
        return json({ product_id: productId, previous_quantity: 4, quantity: 10, difference: 6, changed: true, updated_at: "2026-12-02T10:00:00Z" });
      }
      return undefined;
    });
    renderEditor(`/admin/produtos/${productId}`);
    fireEvent.click(await screen.findByRole("button", { name: "Ajustar estoque" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Quantidade/), { target: { value: "6" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar ajuste" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(server.writes()[0].body).toEqual({ quantity: 10, expected_quantity: 4, reason: "Entrada de mercadoria" });
    expect(screen.getByText("10")).toBeVisible();
  });

  it("asks before archiving and only archives after confirmation", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const server = api(path => path.endsWith("/archive") ? json({ ...stored, status: "archived", archived_at: "2026-12-02T10:00:00Z" }) : undefined);
    renderEditor(`/admin/produtos/${productId}`);
    fireEvent.click(await screen.findByRole("button", { name: "Arquivar produto" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(server.writes()).toHaveLength(0);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Arquivar produto" }));
    expect(await screen.findByText(/Produto arquivado: não aparece na loja/)).toBeVisible();
  });
});
