import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BannerEditor, destinationError, toPreviewSlides } from "@/features/admin/content/BannerEditor";

const optimizer = vi.hoisted(() => ({ width: 2400 }));
vi.mock("@/features/admin/lib/image-optimizer", async loadOriginal => ({
  ...await loadOriginal<typeof import("@/features/admin/lib/image-optimizer")>(),
  prepareImage: vi.fn(async (file: File) => ({ file, width: optimizer.width, height: 1000, optimized: false })),
}));

const slide = (key: string, values: Record<string, unknown> = {}) => ({
  id: `id-${key}`, banner_key: key, title: `Banner ${key}`, subtitle: null, button_label: "Ver", destination: "/categoria/skincare",
  alt_text: `Imagem ${key}`, desktop_image_url: `https://cdn.example/${key}.webp`, mobile_image_url: null, active: true, sort_order: 1, ...values,
});
const published = [slide("a"), slide("b", { sort_order: 2 })];
const draft = (slides: unknown[], extra: Record<string, unknown> = {}) => ({
  id: "rev", status: "draft", updated_at: "2026-12-02T10:00:00Z", published_at: null, slides,
  published: { published_at: "2026-12-01T10:00:00Z", slides: published }, has_unpublished_changes: true, ...extra,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Call = { path: string; method: string; body?: unknown };
function api(initial: unknown, handler: (call: Call) => Response | undefined = () => undefined) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockImplementation(async (url, init) => {
    const call = { path: String(url), method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body };
    calls.push(call);
    const custom = handler(call);
    if (custom) return custom;
    if (call.path === "/api/v1/banners/admin/draft" && call.method === "GET") return json(initial);
    if (call.path === "/api/v1/products/admin/categories") return json([{ id: 1, name: "Skincare", slug: "skincare", active: true }]);
    throw new Error(`Unexpected request: ${call.method} ${call.path}`);
  }));
  return { calls, writes: () => calls.filter(call => call.method !== "GET") };
}
const renderEditor = (props: Parameters<typeof BannerEditor>[0] = {}) => render(<MemoryRouter><BannerEditor {...props} /></MemoryRouter>);

beforeEach(() => {
  optimizer.width = 2400;
  vi.stubGlobal("confirm", vi.fn(() => true));
});

describe("banner editor", () => {
  it("marks published, changed and new banners against the live carousel", async () => {
    api(draft([slide("b", { sort_order: 1 }), slide("a", { sort_order: 2, title: "Banner a editado" }), slide("c", { sort_order: 3, active: false })]));
    renderEditor();
    const list = await screen.findByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(within(items[0]).getByText("Alterado")).toBeVisible(); // moved from position 2 to 1
    expect(within(items[1]).getByText("Alterado")).toBeVisible();
    expect(within(items[2]).getByText("Novo")).toBeVisible();
    expect(within(items[2]).getByText("Inativo")).toBeVisible();
    expect(screen.getByText("Rascunho com mudanças não publicadas")).toBeVisible();
  });

  it("explains the built-in campaigns before the first publication", async () => {
    api(draft([], { published: null, has_unpublished_changes: false }));
    renderEditor();
    expect(await screen.findByText(/exibe os destaques padrão/)).toBeVisible();
    expect(screen.getByText("Nenhum banner no rascunho")).toBeVisible();
    expect(screen.getByRole("button", { name: /Publicar carrossel/ })).toBeDisabled();
  });

  it("uploads an optimized image, validates fields next to them and saves a sequential draft", async () => {
    const server = api(draft([slide("a")]), call => {
      if (call.path === "/api/v1/banners/admin/assets" && call.method === "POST") {
        const body = call.body as FormData;
        expect(body.get("variant")).toBe("desktop");
        return json({ id: "asset", url: "https://cdn.example/novo.webp", width: 2400, height: 1000, size_bytes: 180000,
          content_type: "image/webp", variant: "desktop", created_at: "2026-12-02T10:00:00Z", in_use: false }, 201);
      }
      if (call.path === "/api/v1/banners/admin/draft" && call.method === "PUT") {
        const slides = (call.body as { slides: Record<string, unknown>[] }).slides;
        return json(draft(slides.map((item, index) => ({ ...item, id: `s${index}`, banner_key: item.banner_key ?? "new-key" }))));
      }
      return undefined;
    });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: /^Adicionar$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(await screen.findByText(/Revise o banner 2/)).toBeVisible();
    expect(screen.getByText("Informe o título.")).toBeVisible();
    expect(screen.getByText("Envie a imagem para computador.")).toBeVisible();
    expect(server.writes()).toHaveLength(0);

    fireEvent.change(screen.getAllByLabelText(/Imagem para computador/)[0], {
      target: { files: [new File(["png"], "banner.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /Editar banner 2/ }).querySelector("img")).toHaveAttribute("src", "https://cdn.example/novo.webp"));
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Coleção de verão" } });
    fireEvent.change(screen.getByLabelText(/Descrição da imagem/), { target: { value: "Frascos ao sol" } });
    fireEvent.change(screen.getByLabelText(/Destino do botão/), { target: { value: "https://fora.example" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(await screen.findByText(/caminho interno da loja/)).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Destino do botão/), { target: { value: "/categoria/skincare" } });
    fireEvent.click(screen.getByRole("button", { name: "Mover banner 2 para cima" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() => expect(server.writes().some(call => call.method === "PUT")).toBe(true));
    const put = server.writes().find(call => call.method === "PUT")!.body as { slides: Record<string, unknown>[] };
    expect(put.slides.map(item => [item.title, item.sort_order, item.banner_key ?? null])).toEqual([["Coleção de verão", 1, null], ["Banner a", 2, "a"]]);
    expect(put.slides[0]).toMatchObject({ desktop_image_url: "https://cdn.example/novo.webp", alt_text: "Frascos ao sol", mobile_image_url: null });
  });

  it("rejects an image narrower than the minimum before uploading", async () => {
    optimizer.width = 900;
    const server = api(draft([slide("a")]));
    renderEditor();
    fireEvent.change((await screen.findAllByLabelText(/para computador/))[0], {
      target: { files: [new File(["png"], "pequena.png", { type: "image/png" })] },
    });
    expect(await screen.findByText(/900 px de largura; o mínimo para computador é 1200 px/)).toBeVisible();
    expect(server.writes()).toHaveLength(0);
  });

  it("publishes only a saved draft, after confirmation, and never while editing", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const server = api(draft([slide("a")]), call => call.path.endsWith("/publish")
      ? json(draft([slide("a")], { has_unpublished_changes: false, published: { published_at: "2026-12-02T11:00:00Z", slides: [slide("a")] } })) : undefined);
    renderEditor();
    const publish = await screen.findByRole("button", { name: /Publicar carrossel/ });
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Editando" } });
    expect(publish).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Banner a" } });
    expect(publish).toBeEnabled();
    fireEvent.click(publish);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(server.writes()).toHaveLength(0);
    confirm.mockReturnValue(true);
    fireEvent.click(publish);
    expect(await screen.findByText("Igual ao publicado")).toBeVisible();
    expect(server.writes().map(call => call.path)).toEqual(["/api/v1/banners/admin/publish"]);
  });

  it("reports only active banners with an image to the live preview", async () => {
    const onWorkingChange = vi.fn();
    api(draft([slide("a"), slide("b", { sort_order: 2, active: false })]));
    renderEditor({ onWorkingChange });
    await waitFor(() => expect(onWorkingChange).toHaveBeenLastCalledWith([expect.objectContaining({ id: "a", sort_order: 1 })]));
  });
});

describe("banner helpers", () => {
  it("accepts only internal destinations", () => {
    expect(destinationError("/categoria/skincare")).toBeUndefined();
    expect(destinationError("/busca?q=batom vermelho")).toBeUndefined();
    for (const value of ["", "https://x.example", "//x.example", "categoria", "/\\x", "/javascript:alert(1)"]) {
      expect(destinationError(value)).toBeTruthy();
    }
  });

  it("keeps unsaved order in the preview", () => {
    const slides = [{ ...slide("x"), uid: "x" }, { ...slide("y"), uid: "y", desktop_image_url: "" }, { ...slide("z"), uid: "z" }];
    expect(toPreviewSlides(slides).map(item => [item.id, item.sort_order])).toEqual([["x", 1], ["z", 2]]);
  });
});
