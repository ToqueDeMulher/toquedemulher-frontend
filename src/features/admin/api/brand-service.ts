import { apiRequest } from "@/shared/api/api-client";

export type ManagedBrand = { id: number; name: string; product_count: number };

export const listManagedBrands = () => apiRequest<ManagedBrand[]>("/brands/admin");

export const createBrand = (name: string) =>
  apiRequest<ManagedBrand>("/brands/admin", { method: "POST", body: JSON.stringify({ name }) });

export const renameBrand = (id: number, name: string) =>
  apiRequest<ManagedBrand>(`/brands/admin/${id}`, { method: "PATCH", body: JSON.stringify({ name }) });

export const deleteBrand = (id: number) => apiRequest<void>(`/brands/admin/${id}`, { method: "DELETE" });
