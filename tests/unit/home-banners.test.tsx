import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { FALLBACK_CAMPAIGNS, resetHomeBannersCache, useHomeBanners } from "@/features/catalog/hooks/use-home-banners";
import { StorePreviewContext, type StorePreviewPayload } from "@/features/preview/store-preview-context";

const banner = {
  id: "b1", title: "Coleção", subtitle: "Nova", button_label: "Ver", destination: "/categoria/skincare", alt_text: "Frascos",
  desktop_image_url: "https://cdn.example/d.webp", mobile_image_url: "https://cdn.example/m.webp", sort_order: 1,
};
const respond = (response: () => Promise<Response>) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => resetHomeBannersCache());

describe("home carousel source", () => {
  it("uses the published carousel in order, with the mobile image", async () => {
    respond(async () => new Response(JSON.stringify({ source: "published", slides: [{ ...banner, id: "b2", sort_order: 2 }, banner] })));
    const { result } = renderHook(() => useHomeBanners());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map(item => item.key)).toEqual(["b1", "b2"]);
    expect(result.current.items[0]).toMatchObject({ image: "https://cdn.example/d.webp", mobileImage: "https://cdn.example/m.webp",
      label: "Coleção", text: "Nova", to: "/categoria/skincare", action: "Ver", alt: "Frascos" });
  });

  it("keeps the built-in campaigns before the first publication and when the API fails", async () => {
    respond(async () => new Response(JSON.stringify({ source: "fallback", slides: [] })));
    const first = renderHook(() => useHomeBanners());
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.items).toBe(FALLBACK_CAMPAIGNS);
    resetHomeBannersCache();
    respond(async () => new Response("{}", { status: 503 }));
    const second = renderHook(() => useHomeBanners());
    await waitFor(() => expect(second.result.current.loading).toBe(false));
    expect(second.result.current.items).toBe(FALLBACK_CAMPAIGNS);
  });

  it("shows the unpublished draft inside the admin preview without calling the public API", () => {
    const fetch = respond(async () => new Response("{}"));
    const payload: StorePreviewPayload = { kind: "store", banners: [banner], announcements: [] };
    const wrapper = ({ children }: { children: ReactNode }) => <StorePreviewContext.Provider value={payload}>{children}</StorePreviewContext.Provider>;
    const { result } = renderHook(() => useHomeBanners(), { wrapper });
    expect(result.current).toMatchObject({ loading: false, items: [expect.objectContaining({ key: "b1", label: "Coleção" })] });
    expect(fetch).not.toHaveBeenCalled();
  });
});
