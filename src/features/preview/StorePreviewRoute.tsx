import { HomePage } from "@/features/catalog/pages/HomePage";
import { routes } from "@/app/router/paths";
import { useStorePreview } from "./store-preview-context";
import { PreviewShell, PreviewWaiting } from "./PreviewShell";

/** Real home page fed with the draft carousel and announcement bar (see StorePreviewProvider). */
export function StorePreviewRoute() {
  const preview = useStorePreview();
  return <PreviewShell path={routes.storePreview}>{preview ? <HomePage /> : <PreviewWaiting />}</PreviewShell>;
}
