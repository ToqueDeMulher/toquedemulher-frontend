import { apiRequest } from "@/shared/api/api-client";

export type ManagedCategory = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  parent_id: number | null;
  image_url: string | null;
  sort_order: number;
  active: boolean;
  product_count: number;
};

export type CategoryInput = {
  name: string;
  slug?: string | null;
  description?: string | null;
  parent_id?: number | null;
  sort_order?: number;
  active?: boolean;
};

export const listManagedCategories = () => apiRequest<ManagedCategory[]>("/categories/admin");

export const createCategory = (input: CategoryInput) =>
  apiRequest<ManagedCategory>("/categories/admin", { method: "POST", body: JSON.stringify(input) });

export const updateCategory = (id: number, input: Partial<CategoryInput>) =>
  apiRequest<ManagedCategory>(`/categories/admin/${id}`, { method: "PATCH", body: JSON.stringify(input) });

export const deleteCategory = (id: number) =>
  apiRequest<void>(`/categories/admin/${id}`, { method: "DELETE" });
