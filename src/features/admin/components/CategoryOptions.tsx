import { Link } from "react-router-dom";
import { FolderPlus } from "lucide-react";
import { routes } from "@/app/router/paths";
import type { AdminCategory } from "@/features/admin/types/product";
import type { CategoriesState } from "@/features/admin/hooks/use-admin-categories";
import { ErrorState } from "@/features/admin/ui";
import styles from "./CategoryOptions.module.css";

/** "Maquiagem › Lábios" style labels so subcategories are recognisable in a flat select. */
export function categoryLabel(category: AdminCategory, all: AdminCategory[]) {
  const byId = new Map(all.map(item => [item.id, item]));
  const names = [category.name];
  let parent = category.parent_id ? byId.get(category.parent_id) : undefined;
  const seen = new Set([category.id]);
  while (parent && !seen.has(parent.id)) {
    names.unshift(parent.name);
    seen.add(parent.id);
    parent = parent.parent_id ? byId.get(parent.parent_id) : undefined;
  }
  return names.join(" › ");
}

/** Options for a category <select>; inactive categories only appear when already selected. */
export function CategoryOptions({ state, selected = [], placeholder = "Selecione uma categoria" }: {
  state: CategoriesState;
  selected?: (string | number)[];
  placeholder?: string;
}) {
  const chosen = new Set(selected.map(String));
  const visible = state.categories
    .filter(category => category.active !== false || chosen.has(String(category.id)))
    .map(category => ({ category, label: categoryLabel(category, state.categories) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  return <>
    <option value="">{state.status === "loading" ? "Carregando categorias..." : state.status === "empty" ? "Nenhuma categoria cadastrada" : placeholder}</option>
    {visible.map(({ category, label }) => (
      <option key={category.id} value={category.id} disabled={category.active === false}>
        {label}{category.active === false ? " (inativa)" : ""}
      </option>
    ))}
  </>;
}

/** Explains why the select is empty and how to fix it. Renders nothing when categories are ready. */
export function CategoryLoadStatus({ state }: { state: CategoriesState & { reload: () => void } }) {
  if (state.status === "error") {
    return <ErrorState compact title="Categorias indisponíveis" message={state.error} onRetry={() => void state.reload()} />;
  }
  if (state.status === "empty") {
    return (
      <div className={styles.empty} role="status">
        <FolderPlus size={18} aria-hidden="true" />
        <p>
          Ainda não há categorias ativas no catálogo. <Link to={routes.adminCategories}>Cadastre a primeira categoria</Link>
          {" "}e volte para selecioná-la. Você pode salvar este produto como rascunho sem categoria.
        </p>
      </div>
    );
  }
  return null;
}
