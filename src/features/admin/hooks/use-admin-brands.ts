import { useCallback, useEffect, useState } from "react";
import { listManagedBrands, type ManagedBrand } from "@/features/admin/api/brand-service";

export type BrandsState = {
  status: "loading" | "ready" | "empty" | "error";
  brands: ManagedBrand[];
  error: string | null;
};

/** Brands for selects and filters, with explicit loading, empty and error states. */
export function useAdminBrands() {
  const [state, setState] = useState<BrandsState>({ status: "loading", brands: [], error: null });

  const reload = useCallback(async () => {
    setState(current => ({ ...current, status: "loading", error: null }));
    try {
      const value = await listManagedBrands();
      const brands = Array.isArray(value) ? [...value].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) : [];
      setState({ status: brands.length ? "ready" : "empty", brands, error: null });
    } catch (error) {
      setState({ status: "error", brands: [], error: error instanceof Error ? error.message : "Não foi possível carregar as marcas." });
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  return { ...state, reload, add: (brand: ManagedBrand) => setState(current => ({
    status: "ready", error: null,
    brands: [...current.brands.filter(item => item.id !== brand.id), brand].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  })) };
}
