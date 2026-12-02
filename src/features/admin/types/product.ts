export interface CreateProductPayload {
  slug?: string | null;
  name: string;
  price: number;
  active?: boolean;
  volume?: string | null;
  shipping_width?: number | null;
  shipping_height?: number | null;
  shipping_length?: number | null;
  shipping_weight?: number | null;
  target_audience?: string | null;
  product_type?: string | null;
  skin_type?: string | null;
  hair_type?: string | null;
  color?: string | null;
  fragrance?: string | null;
  spf?: number | null;
  vegan?: boolean;
  cruelty_free?: boolean;
  hypoallergenic?: boolean;
  brand_id?: number | null;
  description_id?: number | null;
  description?: ProductDescriptionPayload | null;
  category_ids?: number[];
  primary_category_id?: number | null;
  stock_quantity?: number;
  supplier_products?: {
    supplier_name: string;
    supplier_price: number;
    lead_time_days?: number | null;
  }[] | null;
}

export interface ProductDescriptionPayload {
  text: string;
  usage_tips?: string | null;
  ingredients?: string | null;
}

export interface CreateProductResponse {
  id: string;
  slug: string;
  name: string;
  message: string;
}

export interface ProductAttributes {
  volume: string | null;
  target_audience: string | null;
  product_type: string | null;
  skin_type: string | null;
  hair_type: string | null;
  color: string | null;
  fragrance: string | null;
  spf: number | null;
  vegan: boolean;
  cruelty_free: boolean;
  hypoallergenic: boolean;
  shipping_width: number | null;
  shipping_height: number | null;
  shipping_length: number | null;
  shipping_weight: number | null;
}

export interface UpdateProductPayload extends Partial<ProductAttributes> {
  name?: string;
  price?: number;
  active?: boolean;
  slug?: string;
  brand_id?: number | null;
  description?: ProductDescriptionPayload;
  category_ids?: number[];
  primary_category_id?: number | null;
  stock_quantity?: number;
  /** Balance shown when the editor opened; the API answers 409 if it changed meanwhile. */
  expected_stock_quantity?: number;
}

export interface StockAdjustmentResult {
  product_id: string;
  previous_quantity: number;
  quantity: number;
  difference: number;
  changed: boolean;
  updated_at: string;
}

export interface StockMovement {
  id: string;
  movement_type: "IN" | "OUT" | "ADJUSTMENT" | "RETURN" | string;
  quantity: number;
  reason: string | null;
  order_id: string | null;
  created_at: string;
}

export interface UpdateProductResponse {
  id: string;
  name: string;
  price: number;
  active: boolean;
}

export interface AdminCategory {
  id: number;
  name: string;
  slug?: string;
  /** Inactive categories stay visible on products that still use them but accept no new links. */
  active?: boolean;
  parent_id?: number | null;
  sort_order?: number;
}
export interface AdminProductImage {
  id: number;
  url: string;
  alt_text: string | null;
  order: number;
  is_primary: boolean;
}
export interface AdminBrand { id: number; name: string }

export interface AdminProduct extends Partial<ProductAttributes> {
  id: string;
  name: string;
  slug: string;
  price: number;
  active: boolean;
  status: "draft" | "published" | "archived";
  brand_id?: number | null;
  brand?: AdminBrand | null;
  primary_category_id?: number | null;
  archived_at?: string | null;
  created_at?: string;
  updated_at?: string;
  image: string;
  images: AdminProductImage[];
  categories: AdminCategory[];
  category_ids: number[];
  description: ProductDescriptionPayload | null;
  stock_quantity: number;
}

export interface ProductImageResponse {
  id: number;
  url: string;
  alt_text: string | null;
  is_primary: boolean;
  sort_order: number;
  order: number;
}

export interface UploadProductImageOptions {
  alt_text?: string | null;
  order?: number;
}
