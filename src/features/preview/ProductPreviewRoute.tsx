import type { CatalogProduct } from "@/features/catalog/data/catalog-products";
import { ProductPage } from "@/features/catalog/pages/ProductPage";
import { usePreviewPayload } from "./preview-channel";
import { PreviewShell, PreviewWaiting } from "./PreviewShell";
import { routes } from "@/app/router/paths";

/** Storefront product page fed by the admin editor (unsaved data included). */
export function ProductPreviewRoute() {
  const product = usePreviewPayload<CatalogProduct>();
  return (
    <PreviewShell path={routes.productPreview}>
      {product ? <ProductPage previewProduct={product} /> : <PreviewWaiting />}
    </PreviewShell>
  );
}
