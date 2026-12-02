import { ProductPage } from "@/features/catalog/pages/ProductPage";
import { routes } from "@/app/router/paths";
import { usePreviewProduct } from "./store-preview-context";
import { PreviewShell, PreviewWaiting } from "./PreviewShell";

/** Storefront product page fed by the admin editor (unsaved data included). */
export function ProductPreviewRoute() {
  const product = usePreviewProduct();
  return (
    <PreviewShell path={routes.productPreview}>
      {product ? <ProductPage previewProduct={product} /> : <PreviewWaiting />}
    </PreviewShell>
  );
}
