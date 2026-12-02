import type {
  AdminCategory, AdminProduct, CreateProductPayload, ProductAttributes, UpdateProductPayload,
} from "@/features/admin/types/product";
import type { CatalogCategorySlug, CatalogProduct } from "@/features/catalog/data/catalog-products";
import { numberFieldError } from "@/features/admin/lib/product-form";

/** Form state of the product editor. Inputs keep strings so partial typing is never lost. */
export type EditorValues = {
  name: string; product_type: string; volume: string; target_audience: string;
  brand_id: string; category_ids: number[]; primary_category_id: string;
  price: string; supplier_name: string; supplier_price: string; lead_time_days: string;
  stock_quantity: string;
  description: string; usage_tips: string; ingredients: string;
  color: string; fragrance: string; skin_type: string; hair_type: string; spf: string;
  vegan: boolean; cruelty_free: boolean; hypoallergenic: boolean;
  shipping_width: string; shipping_height: string; shipping_length: string; shipping_weight: string;
};
export type EditorField = keyof EditorValues;
export type EditorErrors = Partial<Record<EditorField, string>>;
export type EditorMode = "create" | "edit";

export const LIMITS = { name: 255, description: 10000, usage_tips: 5000, ingredients: 5000, short: 80, volume: 60 } as const;

export const emptyEditorValues: EditorValues = {
  name: "", product_type: "", volume: "", target_audience: "",
  brand_id: "", category_ids: [], primary_category_id: "",
  price: "", supplier_name: "", supplier_price: "", lead_time_days: "",
  stock_quantity: "0",
  description: "", usage_tips: "", ingredients: "",
  color: "", fragrance: "", skin_type: "", hair_type: "", spf: "",
  vegan: false, cruelty_free: true, hypoallergenic: false,
  shipping_width: "", shipping_height: "", shipping_length: "", shipping_weight: "",
};

const text = (value: string | null | undefined) => value ?? "";
const num = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

export function valuesFromProduct(product: AdminProduct): EditorValues {
  return {
    name: product.name, product_type: text(product.product_type), volume: text(product.volume),
    target_audience: text(product.target_audience),
    brand_id: num(product.brand_id ?? product.brand?.id),
    category_ids: product.category_ids ?? [],
    primary_category_id: num(product.primary_category_id ?? product.category_ids?.[0]),
    price: String(product.price), supplier_name: "", supplier_price: "", lead_time_days: "",
    stock_quantity: String(product.stock_quantity),
    description: text(product.description?.text), usage_tips: text(product.description?.usage_tips),
    ingredients: text(product.description?.ingredients),
    color: text(product.color), fragrance: text(product.fragrance), skin_type: text(product.skin_type),
    hair_type: text(product.hair_type), spf: num(product.spf),
    vegan: Boolean(product.vegan), cruelty_free: Boolean(product.cruelty_free), hypoallergenic: Boolean(product.hypoallergenic),
    shipping_width: num(product.shipping_width), shipping_height: num(product.shipping_height),
    shipping_length: num(product.shipping_length), shipping_weight: num(product.shipping_weight),
  };
}

const lengthError = (value: string, max: number, label: string) =>
  value.trim().length > max ? `${label} pode ter até ${max} caracteres.` : undefined;
const numberError = (...args: Parameters<typeof numberFieldError>) => {
  const result = numberFieldError(...args);
  return result === true ? undefined : result;
};

/** Field-level validation mirroring the API contract, so errors appear next to the field. */
export function validateEditor(values: EditorValues, mode: EditorMode, baseline?: EditorValues): EditorErrors {
  const errors: EditorErrors = {};
  if (!values.name.trim()) errors.name = "Informe o nome do produto.";
  else errors.name = lengthError(values.name, LIMITS.name, "O nome");
  errors.price = numberError(values.price, { label: "O preço", required: true, min: 0 });
  if (mode === "create") errors.stock_quantity = numberError(values.stock_quantity, { label: "A quantidade", required: true, integer: true, min: 0 });
  errors.spf = numberError(values.spf, { label: "O FPS", integer: true, min: 0, max: 100 });
  errors.shipping_width = numberError(values.shipping_width, { label: "A largura", exclusiveMin: 0, max: 300 });
  errors.shipping_height = numberError(values.shipping_height, { label: "A altura", exclusiveMin: 0, max: 300 });
  errors.shipping_length = numberError(values.shipping_length, { label: "O comprimento", exclusiveMin: 0, max: 300 });
  errors.shipping_weight = numberError(values.shipping_weight, { label: "O peso", exclusiveMin: 0, max: 1000 });
  errors.description = lengthError(values.description, LIMITS.description, "A descrição");
  if (!errors.description && baseline?.description.trim() && !values.description.trim()) {
    errors.description = "A descrição não pode ficar vazia depois de cadastrada.";
  }
  errors.usage_tips = lengthError(values.usage_tips, LIMITS.usage_tips, "O modo de uso");
  errors.ingredients = lengthError(values.ingredients, LIMITS.ingredients, "Os ingredientes");
  errors.volume = lengthError(values.volume, LIMITS.volume, "O volume");
  for (const field of ["product_type", "target_audience", "color", "fragrance", "skin_type", "hair_type"] as const) {
    errors[field] = lengthError(values[field], LIMITS.short, "Este campo");
  }
  if (mode === "create") {
    if (!values.supplier_name.trim() && (values.supplier_price.trim() || values.lead_time_days.trim())) {
      errors.supplier_name = "Informe o fornecedor para registrar custo ou prazo.";
    }
    errors.supplier_price = numberError(values.supplier_price, { label: "O custo", min: 0, required: Boolean(values.supplier_name.trim()) });
    errors.lead_time_days = numberError(values.lead_time_days, { label: "O prazo", integer: true, min: 0 });
  }
  return Object.fromEntries(Object.entries(errors).filter(([, value]) => value)) as EditorErrors;
}

export type ChecklistItem = { key: string; label: string; ok: boolean; target: EditorField | "images" };

/** Same requirements the API enforces before publishing. */
export function publishChecklist(values: EditorValues, imageCount: number, stock: number): ChecklistItem[] {
  return [
    { key: "description", label: "Descrição principal", ok: Boolean(values.description.trim()), target: "description" },
    { key: "category", label: "Categoria", ok: values.category_ids.length > 0, target: "category_ids" },
    { key: "image", label: "Ao menos uma foto", ok: imageCount > 0, target: "images" },
    { key: "stock", label: "Estoque disponível", ok: stock > 0, target: "stock_quantity" },
    { key: "price", label: "Preço maior que zero", ok: Number(values.price) > 0, target: "price" },
  ];
}

const nullableText = (value: string) => value.trim() || null;
const nullableNumber = (value: string) => (value.trim() ? Number(value) : null);

function attributes(values: EditorValues): ProductAttributes {
  return {
    volume: nullableText(values.volume), target_audience: nullableText(values.target_audience),
    product_type: nullableText(values.product_type), skin_type: nullableText(values.skin_type),
    hair_type: nullableText(values.hair_type), color: nullableText(values.color),
    fragrance: nullableText(values.fragrance), spf: nullableNumber(values.spf),
    vegan: values.vegan, cruelty_free: values.cruelty_free, hypoallergenic: values.hypoallergenic,
    shipping_width: nullableNumber(values.shipping_width), shipping_height: nullableNumber(values.shipping_height),
    shipping_length: nullableNumber(values.shipping_length), shipping_weight: nullableNumber(values.shipping_weight),
  };
}

function primaryCategory(values: EditorValues) {
  const primary = Number(values.primary_category_id);
  return values.category_ids.includes(primary) ? primary : values.category_ids[0] ?? null;
}

export function buildCreatePayload(values: EditorValues): CreateProductPayload {
  return {
    name: values.name.trim(), price: Number(values.price), active: false,
    brand_id: nullableNumber(values.brand_id),
    ...attributes(values),
    ...(values.description.trim() ? { description: {
      text: values.description.trim(), usage_tips: nullableText(values.usage_tips), ingredients: nullableText(values.ingredients),
    } } : {}),
    category_ids: values.category_ids,
    primary_category_id: primaryCategory(values),
    stock_quantity: Number(values.stock_quantity) || 0,
    ...(values.supplier_name.trim() ? { supplier_products: [{
      supplier_name: values.supplier_name.trim(), supplier_price: Number(values.supplier_price),
      lead_time_days: nullableNumber(values.lead_time_days),
    }] } : {}),
  };
}

/** Only the fields that changed, so concurrent edits elsewhere (and stock) are never overwritten. */
export function buildUpdatePayload(values: EditorValues, baseline: EditorValues): UpdateProductPayload {
  const payload: UpdateProductPayload = {};
  if (values.name.trim() !== baseline.name.trim()) payload.name = values.name.trim();
  if (Number(values.price) !== Number(baseline.price)) payload.price = Number(values.price);
  if (values.brand_id !== baseline.brand_id) payload.brand_id = nullableNumber(values.brand_id);
  const next = attributes(values);
  const before = attributes(baseline);
  for (const key of Object.keys(next) as (keyof ProductAttributes)[]) {
    if (next[key] !== before[key]) Object.assign(payload, { [key]: next[key] });
  }
  if (["description", "usage_tips", "ingredients"].some(key => values[key as EditorField] !== baseline[key as EditorField])
      && values.description.trim()) {
    payload.description = { text: values.description.trim(), usage_tips: nullableText(values.usage_tips), ingredients: nullableText(values.ingredients) };
  }
  const sameCategories = values.category_ids.length === baseline.category_ids.length
    && values.category_ids.every(id => baseline.category_ids.includes(id));
  if (!sameCategories || primaryCategory(values) !== primaryCategory(baseline)) {
    payload.category_ids = values.category_ids;
    payload.primary_category_id = primaryCategory(values);
  }
  return payload;
}

export const PREVIEW_PRODUCT_ID = "00000000-0000-4000-8000-000000000000";

/** Maps the editor state to exactly what the storefront receives from GET /products. */
export function toCatalogPreview({ values, productId, slug, images, stock, categories, brandName }: {
  values: EditorValues; productId?: string | null; slug?: string; images: { url: string; alt: string }[];
  stock: number; categories: AdminCategory[]; brandName?: string | null;
}): CatalogProduct {
  const selected = categories.filter(category => values.category_ids.includes(category.id) && category.active !== false);
  const primary = selected.find(category => category.id === primaryCategory(values)) ?? selected[0];
  const price = Number(values.price) || 0;
  return {
    id: productId ?? PREVIEW_PRODUCT_ID,
    slug: slug ?? "previa",
    name: values.name.trim() || "Nome do produto",
    price,
    image: images[0]?.url ?? "",
    images,
    brand: brandName ?? null,
    rating: 0,
    reviews: 0,
    category: (primary?.slug ?? null) as CatalogCategorySlug | null,
    categories: selected.map(category => category.slug ?? String(category.id)).sort(),
    subcategory: values.product_type.trim(),
    description: values.description.trim(),
    composition: values.ingredients.trim(),
    howToUse: values.usage_tips.trim(),
    benefits: "",
    volume: nullableText(values.volume),
    color: nullableText(values.color),
    fragrance: nullableText(values.fragrance),
    available: stock > 0 && price > 0,
    stockQuantity: Math.max(0, stock),
  };
}
