import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminCategories } from "@/features/admin/api/product-service";
import type { AdminCategory } from "@/features/admin/types/product";
import { errorMessage } from "@/features/admin/ui/notify";

export type CategoriesState =
  | { status: "loading"; categories: AdminCategory[]; error: null }
  | { status: "ready" | "empty"; categories: AdminCategory[]; error: null }
  | { status: "error"; categories: AdminCategory[]; error: string };

/**
 * Categories for product forms. Distinguishes "still loading", "the database
 * has no active category" and "the request failed" so the UI never shows a
 * lone "Selecione" without explanation.
 */
export function useAdminCategories() {
  const [state, setState] = useState<CategoriesState>({ status: "loading", categories: [], error: null });
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    setState(previous => ({ status: "loading", categories: previous.categories, error: null }));
    try {
      const value = await getAdminCategories();
      if (id !== request.current) return;
      const categories = Array.isArray(value) ? value : [];
      const usable = categories.filter(category => category.active !== false);
      setState({ status: usable.length ? "ready" : "empty", categories, error: null });
    } catch (error) {
      if (id !== request.current) return;
      setState(previous => ({ status: "error", categories: previous.categories,
        error: errorMessage(error, "Não foi possível carregar as categorias.") }));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return { ...state, reload: load };
}
