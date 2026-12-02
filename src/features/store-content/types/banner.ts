export type BannerVariant = "desktop" | "mobile";

export type BannerSlide = {
  id?: string;
  /** Stable identity across revisions; lets the editor mark published, changed and new banners. */
  banner_key: string | null;
  title: string;
  subtitle: string | null;
  button_label: string;
  destination: string;
  alt_text: string;
  desktop_image_url: string;
  mobile_image_url: string | null;
  active: boolean;
  sort_order: number;
};

export type BannerRevision = {
  id: string;
  status: "draft" | "published" | "archived";
  updated_at: string;
  published_at: string | null;
  slides: (BannerSlide & { id: string; banner_key: string })[];
  published: { published_at: string | null; slides: (BannerSlide & { id: string; banner_key: string })[] } | null;
  has_unpublished_changes: boolean;
};

export type PublicBannerSlide = {
  id: string;
  title: string;
  subtitle: string | null;
  button_label: string;
  destination: string;
  alt_text: string;
  desktop_image_url: string;
  mobile_image_url: string | null;
  sort_order: number;
};

export type PublicBanners = { source: "fallback" | "published"; slides: PublicBannerSlide[] };

export type BannerAsset = {
  id: string;
  url: string;
  width: number;
  height: number;
  size_bytes: number;
  content_type: string;
  variant: BannerVariant;
  created_at: string;
  in_use: boolean;
};

export const BANNER_LIMITS = { slides: 8, title: 80, subtitle: 160, button: 40, alt: 200, destination: 500 } as const;
/** Minimum widths enforced by the API; recommended sizes follow the storefront hero proportions. */
export const BANNER_IMAGE = {
  desktop: { minWidth: 1200, maxWidth: 2400, recommended: "2400 × 1000 px (proporção 2,4:1)" },
  mobile: { minWidth: 600, maxWidth: 1200, recommended: "1200 × 730 px (proporção 1,65:1)" },
} as const;
