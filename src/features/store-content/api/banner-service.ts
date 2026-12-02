import { apiRequest } from "@/shared/api/api-client";
import type {
  BannerAsset, BannerRevision, BannerSlide, BannerVariant, PublicBanners,
} from "@/features/store-content/types/banner";

export const getPublicBanners = (signal?: AbortSignal) =>
  apiRequest<PublicBanners>("/banners", { signal, cache: "no-store" });

export const getBannerDraft = () => apiRequest<BannerRevision>("/banners/admin/draft");

export const saveBannerDraft = (slides: BannerSlide[]) =>
  apiRequest<BannerRevision>("/banners/admin/draft", {
    method: "PUT",
    body: JSON.stringify({
      slides: slides.map((slide, index) => ({
        ...(slide.banner_key ? { banner_key: slide.banner_key } : {}),
        title: slide.title.trim(),
        subtitle: slide.subtitle?.trim() || null,
        button_label: slide.button_label.trim(),
        destination: slide.destination.trim(),
        alt_text: slide.alt_text.trim(),
        desktop_image_url: slide.desktop_image_url,
        mobile_image_url: slide.mobile_image_url || null,
        active: slide.active,
        sort_order: index + 1,
      })),
    }),
  });

export const discardBannerDraft = () => apiRequest<BannerRevision>("/banners/admin/discard", { method: "POST" });

export const publishBannerDraft = () => apiRequest<BannerRevision>("/banners/admin/publish", { method: "POST" });

export const listBannerAssets = () => apiRequest<BannerAsset[]>("/banners/admin/assets");

export function uploadBannerAsset(file: File, variant: BannerVariant) {
  const body = new FormData();
  body.append("file", file);
  body.append("variant", variant);
  return apiRequest<BannerAsset>("/banners/admin/assets", { method: "POST", body });
}

export const cleanupBannerAssets = () =>
  apiRequest<{ deleted: number; kept_in_use: number }>("/banners/admin/assets/cleanup", { method: "POST" });
