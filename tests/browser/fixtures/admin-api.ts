import type { Page } from "@playwright/test";

/**
 * Read-only API fixture with realistic, long-ish content for layout checks.
 * Every mutation answers 500 so a layout test can never "succeed" by writing.
 */
const now = "2026-12-02T10:00:00Z";
const longName = "Lip Oil E.L.F Cosmetics Glow Reviver Plumping Hidratante com Ácido Hialurônico — Edição Limitada";
const attrs = {
  volume: "7,6 ml", target_audience: null, product_type: "Lip oil", skin_type: null, hair_type: null, color: "Rosa", fragrance: null,
  spf: null, vegan: true, cruelty_free: true, hypoallergenic: false, shipping_width: 4, shipping_height: 12, shipping_length: 4, shipping_weight: 0.08,
};

export const PRODUCT_ID = "662bbc62-27f0-4b4e-9c5a-45a0f7c079cf";

const categories = [
  { id: 1, name: "Maquiagem", slug: "maquiagem", active: true, parent_id: null, sort_order: 1, product_count: 1, description: null, image_url: null },
  { id: 2, name: "Lábios e contorno labial", slug: "labios", active: true, parent_id: 1, sort_order: 2, product_count: 1, description: null, image_url: null },
  { id: 3, name: "Skincare", slug: "skincare", active: true, parent_id: null, sort_order: 3, product_count: 1, description: null, image_url: null },
  { id: 4, name: "Perfumes", slug: "perfumes", active: false, parent_id: null, sort_order: 4, product_count: 0, description: null, image_url: null },
];
const brands = [{ id: 1, name: "e.l.f. Cosmetics", product_count: 1 }, { id: 2, name: "Byoma", product_count: 1 }];
const products = [
  {
    id: PRODUCT_ID, name: longName, slug: "lip-oil-elf", price: 79, active: true, status: "published",
    image: "/icone.png", images: [{ id: 11, url: "/icone.png", alt_text: "Lip oil rosa", order: 1, is_primary: true }],
    categories: [{ id: 1, name: "Maquiagem", active: true }, { id: 2, name: "Lábios e contorno labial", active: true }], category_ids: [1, 2], primary_category_id: 1,
    description: { text: "Óleo labial com efeito volumizador e brilho espelhado.", usage_tips: "Aplique sobre os lábios limpos.", ingredients: "Óleo de jojoba." },
    stock_quantity: 3, brand_id: 1, brand: { id: 1, name: "e.l.f. Cosmetics" }, archived_at: null, created_at: now, updated_at: now, ...attrs,
  },
  {
    id: "772bbc62-27f0-4b4e-9c5a-45a0f7c079cf", name: "Sérum Facial Byoma Hydrating", slug: "serum-byoma", price: 129.9, active: false, status: "draft",
    image: null, images: [], categories: [{ id: 3, name: "Skincare", active: true }], category_ids: [3], primary_category_id: 3,
    description: { text: "Sérum hidratante com ceramidas.", usage_tips: null, ingredients: null },
    stock_quantity: 0, brand_id: 2, brand: { id: 2, name: "Byoma" }, archived_at: null, created_at: now, updated_at: now, ...attrs, color: null,
  },
];
const slide = {
  id: "s1", banner_key: "k1", title: "Seu ritual de cuidado começa aqui", subtitle: "Texturas e cuidados para um momento só seu.",
  button_label: "Descobrir skincare", destination: "/categoria/skincare", alt_text: "Produtos de skincare", desktop_image_url: "/icone.png",
  mobile_image_url: null, active: true, sort_order: 1,
};
const dashboard = {
  generated_at: now,
  kpis: [
    { key: "revenue", title: "Receita do mês", value: "R$ 12.480,90", detail: "+18% em relação a novembro" },
    { key: "orders", title: "Pedidos pagos", value: "146", detail: "9 aguardando pagamento" },
    { key: "ticket", title: "Ticket médio", value: "R$ 85,49", detail: "Últimos 30 dias" },
    { key: "refunds", title: "Reembolsos", value: "R$ 320,00", detail: "2 pedidos" },
  ],
  sales_overview: { gross_sales: 12480.9, net_sales: 12160.9, refunded_sales: 320, pending_sales: 540, average_order_value: 85.49, total_orders: 160,
    paid_orders: 146, refunded_orders: 2, pending_orders: 9, rejected_orders: 2, cancelled_orders: 1, items_sold: 311 },
  monthly_revenue: ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((label, index) => ({
    label, current_year: 4000 + index * 700, previous_year: 3500 + index * 500, current_orders: 40 + index * 8, refunded_total: index % 3 ? 0 : 120 })),
  status_distribution: [
    { status: "approved", label: "Pagos", count: 146, amount: 12160.9, percent: 91 },
    { status: "pending", label: "Pendentes", count: 9, amount: 540, percent: 6 },
    { status: "refunded", label: "Reembolsados", count: 2, amount: 320, percent: 1 },
  ],
  recent_orders: [{ id: "o1", order_id: "TDM-2026-000148", customer: "Ana Carolina de Souza Albuquerque", customer_email: "ana.carolina.albuquerque@example.test",
    date: now, total: 249.7, status: "approved", status_label: "Pago", provider: "Mercado Pago", items_count: 3, summary: `${longName} e mais 2 itens` }],
  top_products: [{ product_id: PRODUCT_ID, name: longName, slug: "lip-oil-elf", quantity: 48, orders_count: 41, revenue: 3792, average_unit_price: 79, percent: 30, last_sale_at: now }],
};
const shipment = {
  id: "sh1", order_id: "TDM-2026-000148", service: "SEDEX", company: "Correios", price: 32.5, delivery_min: 2, delivery_max: 4, status: "pending",
  labels: [], updated_at: now, payment_status: "approved", recipient_name: "Ana Carolina de Souza Albuquerque", cost: 32.5, invoice_key: null, print_url: null, last_error: null,
};

function respond(path: string): unknown {
  if (path === "/api/v1/store") return { free_shipping_threshold: 199 };
  if (path === "/api/v1/admin/dashboard") return dashboard;
  if (path === "/api/v1/products/admin/all") return products;
  if (path === "/api/v1/products/admin/categories" || path === "/api/v1/categories/admin") return categories;
  if (path === "/api/v1/categories") return categories.filter(category => category.active);
  if (path.endsWith("/stock/movements")) return [
    { id: "mv1", movement_type: "OUT", quantity: 1, reason: "Venda", order_id: "o1", created_at: now },
    { id: "mv2", movement_type: "ADJUSTMENT", quantity: 5, reason: "Recebimento conferido (Antes: 8, depois: 13)", order_id: null, created_at: now },
  ];
  if (path.startsWith("/api/v1/products/admin/")) return products.find(product => path.endsWith(product.id)) ?? products[0];
  if (path === "/api/v1/brands/admin" || path === "/api/v1/brands") return brands;
  if (path === "/api/v1/announcements/admin/draft") return { id: "e1", status: "draft", updated_at: now, published_at: null, messages: [
    { id: "m1", text: "Frete grátis para todo o Brasil em compras acima de R$ 199", destination: "/carrinho", active: true, sort_order: 1 }] };
  if (path === "/api/v1/announcements") return { source: "published", messages: [] };
  if (path === "/api/v1/banners/admin/draft") return { id: "r1", status: "draft", updated_at: now, published_at: null, has_unpublished_changes: false,
    published: { published_at: now, slides: [slide] }, slides: [slide] };
  if (path === "/api/v1/banners/admin/assets") return [];
  if (path === "/api/v1/banners") return { source: "published", slides: [slide] };
  if (path === "/api/v1/shipping/admin/connection") return { environment: "sandbox", configured: true, connected: true, expires_at: now };
  if (path === "/api/v1/shipping/admin/shipments") return [shipment];
  if (path === "/api/v1/shipping/admin/products") return products.map(({ id, name }) => ({ id, name, shipping_width: 4, shipping_height: 12, shipping_length: 4, shipping_weight: 0.08 }));
  return [];
}

export async function mockAdminApi(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("tdm_access_token", "fixture-admin-token");
    localStorage.setItem("tdm_auth_user", JSON.stringify({ id: "b1000000-0000-4000-8000-000000000001",
      name: "Admin de teste", email: "admin@example.test", role: "admin" }));
  });
  await page.route("**/api/v1/**", route => {
    if (route.request().method() !== "GET") return route.fulfill({ status: 500, json: { detail: "Unexpected mutation" } });
    return route.fulfill({ json: respond(new URL(route.request().url()).pathname) });
  });
}
