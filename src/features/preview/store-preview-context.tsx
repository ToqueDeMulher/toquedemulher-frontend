import { createContext, useContext, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { routes } from "@/app/router/paths";
import type { CatalogProduct } from "@/features/catalog/data/catalog-products";
import type { PublicBannerSlide } from "@/features/store-content/types/banner";
import type { PublicAnnouncementMessage } from "@/features/store-content/types/announcement";
import { usePreviewPayload } from "./preview-channel";

/** Unpublished store content sent by the admin to the storefront preview iframe. */
export type StorePreviewPayload = {
  kind: "store";
  banners: PublicBannerSlide[];
  announcements: PublicAnnouncementMessage[];
};
/** Product as the storefront would receive it, possibly with unsaved edits. */
export type ProductPreviewPayload = { kind: "product"; product: CatalogProduct };
export type PreviewPayload = StorePreviewPayload | ProductPreviewPayload;

export const StorePreviewContext = createContext<StorePreviewPayload | null>(null);
export const ProductPreviewContext = createContext<CatalogProduct | null>(null);

/** Inside /previa/loja, components read draft content from here instead of the public API. */
export function useStorePreview() {
  return useContext(StorePreviewContext);
}

/** Inside /previa/produto, the product being previewed. */
export function usePreviewProduct() {
  return useContext(ProductPreviewContext);
}

export const isPreviewPath = (pathname: string) => pathname === routes.storePreview || pathname === routes.productPreview;

/** Wraps the storefront layout on preview routes so the header, breadcrumbs and pages all see the same draft. */
export function StorePreviewProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const active = isPreviewPath(pathname);
  const payload = usePreviewPayload<PreviewPayload>(active);
  const store = active && payload?.kind === "store" ? payload : null;
  const product = active && payload?.kind === "product" ? payload.product : null;
  return (
    <StorePreviewContext.Provider value={store}>
      <ProductPreviewContext.Provider value={product}>{children}</ProductPreviewContext.Provider>
    </StorePreviewContext.Provider>
  );
}
