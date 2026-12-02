import type { AdminProduct } from "@/features/admin/types/product";
import { StatusBadge, type BadgeTone } from "@/features/admin/ui";
import styles from "./ProductBadges.module.css";

export const LOW_STOCK = 5;

export const productStatus = (product: AdminProduct): AdminProduct["status"] =>
  product.status ?? (product.archived_at ? "archived" : product.active ? "published" : "draft");

export const PRODUCT_STATUS: Record<AdminProduct["status"], { label: string; tone: BadgeTone }> = {
  published: { label: "Publicado", tone: "success" },
  draft: { label: "Rascunho", tone: "neutral" },
  archived: { label: "Arquivado", tone: "warning" },
};

export function ProductStatusBadge({ status }: { status: AdminProduct["status"] }) {
  return <StatusBadge tone={PRODUCT_STATUS[status].tone}>{PRODUCT_STATUS[status].label}</StatusBadge>;
}

export function StockBadge({ quantity }: { quantity: number }) {
  if (quantity <= 0) return <StatusBadge tone="danger">Sem estoque</StatusBadge>;
  if (quantity <= LOW_STOCK) return <StatusBadge tone="warning">{quantity} un. · baixo</StatusBadge>;
  return <span className={styles.stock}>{quantity} un.</span>;
}
