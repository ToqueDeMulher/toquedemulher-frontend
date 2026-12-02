import { describe, expect, it } from "vitest";
import {
  buildCreatePayload, buildUpdatePayload, emptyEditorValues, publishChecklist, toCatalogPreview, validateEditor, valuesFromProduct,
} from "@/features/admin/lib/product-editor";
import type { AdminProduct } from "@/features/admin/types/product";

const product: AdminProduct = {
  id: "a1000000-0000-4000-8000-000000000001", name: "Batom", slug: "batom", price: 49.9, active: true, status: "published",
  brand_id: 3, brand: { id: 3, name: "Marca" }, primary_category_id: 2, image: "/a.webp",
  images: [{ id: 1, url: "/a.webp", alt_text: null, order: 1, is_primary: true }],
  categories: [{ id: 1, name: "Maquiagem", slug: "maquiagem", active: true }, { id: 2, name: "Lábios", slug: "labios", active: true, parent_id: 1 }],
  category_ids: [1, 2], description: { text: "Cor intensa", usage_tips: "Aplique", ingredients: null }, stock_quantity: 7,
  volume: "4 g", spf: null, vegan: true, cruelty_free: true, hypoallergenic: false, color: "Vermelho",
};

describe("product editor model", () => {
  it("creates drafts with numbers, nulls for blanks, categories and the supplier link", () => {
    const payload = buildCreatePayload({
      ...emptyEditorValues, name: " Batom ", price: "49.9", brand_id: "3", category_ids: [2, 1], primary_category_id: "1",
      stock_quantity: "12", description: " Cor ", supplier_name: " Distribuidora ", supplier_price: "20", lead_time_days: "",
      shipping_weight: "0.2", spf: "",
    });
    expect(payload).toMatchObject({
      name: "Batom", price: 49.9, active: false, brand_id: 3, category_ids: [2, 1], primary_category_id: 1, stock_quantity: 12,
      description: { text: "Cor", usage_tips: null, ingredients: null }, shipping_weight: 0.2, spf: null, volume: null,
      supplier_products: [{ supplier_name: "Distribuidora", supplier_price: 20, lead_time_days: null }],
    });
  });

  it("sends only changed fields on update and never touches stock", () => {
    const baseline = valuesFromProduct(product);
    expect(buildUpdatePayload(baseline, baseline)).toEqual({});
    const payload = buildUpdatePayload({ ...baseline, price: "55", color: "", category_ids: [1], stock_quantity: "999" }, baseline);
    expect(payload).toEqual({ price: 55, color: null, category_ids: [1], primary_category_id: 1 });
    expect(payload).not.toHaveProperty("stock_quantity");
    expect(buildUpdatePayload({ ...baseline, usage_tips: "Novo modo" }, baseline))
      .toEqual({ description: { text: "Cor intensa", usage_tips: "Novo modo", ingredients: null } });
  });

  it("validates next to each field, including limits the API enforces", () => {
    const errors = validateEditor({ ...emptyEditorValues, price: "", spf: "120", shipping_width: "0", stock_quantity: "1.5" }, "create");
    expect(errors).toMatchObject({
      name: "Informe o nome do produto.", price: "O preço é obrigatório.", spf: "O FPS deve ser no máximo 100.",
      shipping_width: "A largura deve ser maior que 0.", stock_quantity: "A quantidade deve ser um número inteiro.",
    });
    const baseline = valuesFromProduct(product);
    expect(validateEditor({ ...baseline, description: " " }, "edit", baseline).description).toMatch(/não pode ficar vazia/);
    expect(validateEditor({ ...emptyEditorValues, name: "A", price: "1", supplier_price: "3" }, "create").supplier_name).toMatch(/fornecedor/);
  });

  it("mirrors the API publish requirements", () => {
    const values = valuesFromProduct(product);
    expect(publishChecklist(values, 1, 7).every(item => item.ok)).toBe(true);
    const missing = publishChecklist({ ...values, description: "", category_ids: [], price: "0" }, 0, 0).filter(item => !item.ok).map(item => item.key);
    expect(missing).toEqual(["description", "category", "image", "stock", "price"]);
  });

  it("maps editor state to exactly what the storefront receives", () => {
    const preview = toCatalogPreview({
      values: valuesFromProduct(product), productId: product.id, slug: product.slug, stock: 7, brandName: "Marca",
      images: [{ url: "/a.webp", alt: "Batom" }], categories: product.categories,
    });
    expect(preview).toMatchObject({
      id: product.id, name: "Batom", brand: "Marca", price: 49.9, image: "/a.webp", category: "labios",
      categories: ["labios", "maquiagem"], description: "Cor intensa", howToUse: "Aplique", composition: "", volume: "4 g",
      color: "Vermelho", available: true, stockQuantity: 7,
    });
    expect(toCatalogPreview({ values: { ...emptyEditorValues, price: "10" }, images: [], stock: 0, categories: [] }))
      .toMatchObject({ name: "Nome do produto", available: false, image: "" });
  });
});
