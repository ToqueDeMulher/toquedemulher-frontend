import {
  Boxes,
  ClipboardList,
  FileUp,
  FolderTree,
  LayoutDashboard,
  PackagePlus,
  PackageSearch,
  Palette,
  Tags,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { routes } from "@/app/router/paths";

export type AdminNavItem = {
  label: string;
  icon: LucideIcon;
  to?: string;
  /** Decides which single item is current, so two entries are never highlighted together. */
  match?: (pathname: string) => boolean;
  /** Visible but not navigable: the feature is not implemented yet. */
  pending?: string;
};

export type AdminNavGroup = { label: string; items: AdminNavItem[] };

const startsWith = (prefix: string) => (pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: "Dashboard",
    items: [{ label: "Visão geral", icon: LayoutDashboard, to: routes.adminDashboard, match: path => path === routes.adminDashboard }],
  },
  {
    label: "Catálogo",
    items: [
      {
        label: "Produtos", icon: PackageSearch, to: routes.adminProducts,
        match: path => startsWith(routes.adminProducts)(path) && path !== routes.productCreate,
      },
      { label: "Novo produto", icon: PackagePlus, to: routes.productCreate, match: path => path === routes.productCreate },
      { label: "Categorias", icon: FolderTree, to: routes.adminCategories, match: startsWith(routes.adminCategories) },
      { label: "Marcas", icon: Tags, to: routes.adminBrands, match: startsWith(routes.adminBrands) },
      { label: "Importar produtos", icon: FileUp, pending: "Em breve" },
    ],
  },
  {
    label: "Personalização",
    items: [{ label: "Conteúdo da loja", icon: Palette, to: routes.adminStoreContent, match: path => path.startsWith("/admin/personalizacao") || path.startsWith("/admin/conteudo") }],
  },
  {
    label: "Operação",
    items: [
      { label: "Estoque", icon: Boxes, to: routes.adminStock, match: startsWith(routes.adminStock) },
      { label: "Pedidos", icon: ClipboardList, pending: "Em breve" },
      { label: "Envios e etiquetas", icon: Truck, to: routes.adminShipping, match: startsWith(routes.adminShipping) },
    ],
  },
];

export function currentNavItem(pathname: string) {
  for (const group of adminNavGroups) {
    const item = group.items.find(entry => entry.match?.(pathname));
    if (item) return { group, item };
  }
  return null;
}
