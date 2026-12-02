import { useEffect, useMemo, useState } from "react";
import { routes } from "@/app/router/paths";
import { resolveApiAssetUrl } from "@/shared/api/api-client";
import { getPublicBanners } from "@/features/store-content/api/banner-service";
import type { PublicBannerSlide } from "@/features/store-content/types/banner";
import { useStorePreview } from "@/features/preview/store-preview-context";
import skincareImage from "@/shared/assets/banner-off-season/Skincare.png";

export type HeroItem = {
  key: string;
  /** null renders the built-in perfume composition (no photo). */
  image: string | null;
  mobileImage: string | null;
  alt: string;
  label: string;
  text: string;
  to: string;
  action: string;
};

/** Built-in campaigns: shown until the first carousel is published, or when the API is unavailable. */
export const FALLBACK_CAMPAIGNS: HeroItem[] = [
  {
    key: "fallback-perfumes",
    image: null,
    mobileImage: null,
    alt: "Seleção de perfumes",
    label: "Um toque de desejo",
    text: "Encontre seu novo favorito na nossa seleção de beleza.",
    to: routes.category("perfumes"),
    action: "Explorar perfumes",
  },
  {
    key: "fallback-skincare",
    image: skincareImage,
    mobileImage: null,
    alt: "Seleção de skincare Toque de Mulher",
    label: "Seu ritual de cuidado",
    text: "Texturas e cuidados para um momento só seu.",
    to: routes.category("skincare"),
    action: "Descobrir skincare",
  },
];

export const toHeroItem = (slide: PublicBannerSlide): HeroItem => ({
  key: slide.id,
  image: resolveApiAssetUrl(slide.desktop_image_url),
  mobileImage: slide.mobile_image_url ? resolveApiAssetUrl(slide.mobile_image_url) : null,
  alt: slide.alt_text,
  label: slide.title,
  text: slide.subtitle ?? "",
  to: slide.destination,
  action: slide.button_label,
});

const TIMEOUT_MS = 4000;
// Survives navigation, so returning to the home page does not flash a placeholder.
let cached: HeroItem[] | null = null;

/** Published carousel → built-in campaigns. Inside the admin preview, the unpublished draft wins. */
export function useHomeBanners(): { items: HeroItem[]; loading: boolean } {
  const preview = useStorePreview();
  const [items, setItems] = useState<HeroItem[] | null>(cached);

  useEffect(() => {
    if (preview) return;
    let disposed = false;
    const controller = new AbortController();
    // A slow API must not hold the hero: after the timeout the built-in campaigns are shown.
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    getPublicBanners(controller.signal)
      .then(response => {
        const slides = response?.source === "published" && Array.isArray(response.slides)
          ? [...response.slides].sort((a, b) => a.sort_order - b.sort_order) : [];
        cached = slides.length ? slides.map(toHeroItem) : FALLBACK_CAMPAIGNS;
      })
      .catch(() => { if (!disposed) cached = cached ?? FALLBACK_CAMPAIGNS; })
      .finally(() => { window.clearTimeout(timer); if (!disposed) setItems(cached); });
    return () => { disposed = true; window.clearTimeout(timer); controller.abort(); };
  }, [preview]);

  const previewItems = useMemo(() => preview
    ? (preview.banners.length ? [...preview.banners].sort((a, b) => a.sort_order - b.sort_order).map(toHeroItem) : FALLBACK_CAMPAIGNS)
    : null, [preview]);

  if (previewItems) return { items: previewItems, loading: false };
  return { items: items ?? FALLBACK_CAMPAIGNS, loading: items === null };
}

/** Test helper: forget the cached carousel between tests. */
export function resetHomeBannersCache() { cached = null; }
