import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive, ArchiveRestore, Copy, Eye, EyeOff, ImageOff, PackagePlus, Pencil, Plus, RefreshCw, Search, Send, Warehouse, X,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { routes } from "@/app/router/paths";
import {
  archiveProduct, duplicateProduct, getAdminProducts, publishProduct, unarchiveProduct, unpublishProduct,
} from "@/features/admin/api/product-service";
import type { AdminProduct } from "@/features/admin/types/product";
import { useAdminCategories } from "@/features/admin/hooks/use-admin-categories";
import { useAdminBrands } from "@/features/admin/hooks/use-admin-brands";
import { categoryLabel } from "@/features/admin/components/CategoryOptions";
import { StockAdjustDialog, type StockTarget } from "@/features/admin/components/StockAdjustDialog";
import { StorePreviewDialog } from "@/features/admin/components/StorePreviewDialog";
import { toCatalogPreview, valuesFromProduct } from "@/features/admin/lib/product-editor";
import { LOW_STOCK, ProductStatusBadge, StockBadge, productStatus } from "@/features/admin/components/ProductBadges";
import {
  ActionMenu, EmptyState, ErrorState, PageHeader, Pagination, Panel, SegmentedControl, SkeletonRows,
  inputClass, layoutClasses, notify, selectClass, tableClasses, useConfirm, useMediaQuery, type MenuAction,
} from "@/features/admin/ui";
import styles from "./ProductListPage.module.css";

const PAGE_SIZE = 20;
type Status = "all" | "published" | "draft" | "archived";
type StockFilter = "all" | "out" | "low";
type Sort = "recent" | "name" | "price_asc" | "price_desc" | "stock_asc";

const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

function Thumb({ product, size = 48 }: { product: AdminProduct; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = product.images?.[0]?.url ?? product.image;
  return (
    <span className={styles.thumb} style={{ width: size, height: size }}>
      {src && !failed
        ? <img src={src} alt="" loading="lazy" width={size} height={size} onError={() => setFailed(true)} />
        : <ImageOff size={18} aria-hidden="true" />}
    </span>
  );
}

export function ProductListPage() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const compact = useMediaQuery("(max-width: 899px)");
  const categories = useAdminCategories();
  const brands = useAdminBrands();
  const [params, setParams] = useSearchParams();
  const status = (["published", "draft", "archived"].includes(params.get("status") ?? "") ? params.get("status") : "all") as Status;
  const categoryId = params.get("categoria") ?? "";
  const brandId = params.get("marca") ?? "";
  const stockFilter = (params.get("estoque") ?? "all") as StockFilter;
  const sort = (params.get("ordem") ?? "recent") as Sort;
  const page = Math.max(1, Number(params.get("pagina")) || 1);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [stockTarget, setStockTarget] = useState<StockTarget | null>(null);
  const [preview, setPreview] = useState<AdminProduct | null>(null);
  const request = useRef(0);

  const update = useCallback((changes: Record<string, string | null>) => {
    setParams(current => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "" || value === "all" || (key === "ordem" && value === "recent")) next.delete(key);
        else next.set(key, value);
      }
      if (!("pagina" in changes)) next.delete("pagina");
      return next;
    }, { replace: true });
  }, [setParams]);

  const query = params.get("q") ?? "";
  const load = useCallback(async () => {
    const id = ++request.current;
    setState("loading");
    try {
      const items = await getAdminProducts({
        search: query, status, categoryId: categoryId ? Number(categoryId) : undefined, brandId: brandId ? Number(brandId) : undefined,
      });
      if (id !== request.current) return;
      setProducts(Array.isArray(items) ? items : []);
      setState("ready");
    } catch (error) {
      if (id !== request.current) return;
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar os produtos.");
      setState("error");
    }
  }, [query, status, categoryId, brandId]);

  useEffect(() => { void load(); }, [load]);

  // Search runs on the server; typing is debounced so each keystroke is not a request.
  useEffect(() => {
    if (search.trim() === query) return;
    const timer = window.setTimeout(() => update({ q: search.trim() || null }), 350);
    return () => window.clearTimeout(timer);
  }, [search, query, update]);

  const visible = useMemo(() => {
    const filtered = products.filter(product =>
      stockFilter === "out" ? product.stock_quantity <= 0
        : stockFilter === "low" ? product.stock_quantity > 0 && product.stock_quantity <= LOW_STOCK : true);
    const sorted = [...filtered];
    const time = (product: AdminProduct) => Date.parse(product.created_at ?? "") || 0;
    sorted.sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, "pt-BR")
      : sort === "price_asc" ? a.price - b.price
      : sort === "price_desc" ? b.price - a.price
      : sort === "stock_asc" ? a.stock_quantity - b.stock_quantity
      : time(b) - time(a));
    return sorted;
  }, [products, stockFilter, sort]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const filtered = Boolean(query || categoryId || brandId || stockFilter !== "all" || status !== "all");

  const replace = (updated: AdminProduct) => setProducts(current => {
    const next = current.map(item => item.id === updated.id ? updated : item);
    // Keep the list consistent with the active status filter.
    return status === "all" ? next.filter(item => productStatus(item) !== "archived")
      : next.filter(item => productStatus(item) === status);
  });

  const run = async (product: AdminProduct, action: () => Promise<AdminProduct>, success: string, fallback: string) => {
    if (busyId) return;
    setBusyId(product.id);
    try {
      replace(await action());
      notify.success(success, product.name);
    } catch (error) {
      notify.error(error, fallback);
    } finally {
      setBusyId(null);
    }
  };

  const actions = (product: AdminProduct): MenuAction[] => {
    const current = productStatus(product);
    const list: MenuAction[] = [
      { label: "Editar", icon: <Pencil size={15} />, onSelect: () => navigate(routes.productEdit(product.id)) },
      { label: "Pré-visualizar", icon: <Eye size={15} />, onSelect: () => setPreview(product) },
      { label: "Duplicar", icon: <Copy size={15} />, onSelect: () => void duplicate(product) },
    ];
    if (current === "draft") list.push({ label: "Publicar", icon: <Send size={15} />, onSelect: () =>
      void run(product, () => publishProduct(product.id), "Produto publicado na vitrine", "Não foi possível publicar.") });
    if (current === "published") list.push({ label: "Retirar da vitrine", icon: <EyeOff size={15} />, onSelect: () => void unpublish(product) });
    if (current !== "archived") list.push({ label: "Ajustar estoque", icon: <Warehouse size={15} />, onSelect: () => setStockTarget(product) });
    list.push(current === "archived"
      ? { label: "Restaurar como rascunho", icon: <ArchiveRestore size={15} />, separatorBefore: true, onSelect: () =>
          void run(product, () => unarchiveProduct(product.id), "Produto restaurado como rascunho", "Não foi possível restaurar.") }
      : { label: "Arquivar", icon: <Archive size={15} />, tone: "danger", separatorBefore: true, onSelect: () => void archive(product) });
    return list;
  };

  const unpublish = async (product: AdminProduct) => {
    if (!await confirm({ title: "Retirar da vitrine?", description: `"${product.name}" deixa de aparecer para as clientes até ser publicado de novo. Pedidos existentes não são afetados.`,
      confirmLabel: "Retirar da vitrine" })) return;
    await run(product, () => unpublishProduct(product.id), "Produto retirado da vitrine", "Não foi possível retirar da vitrine.");
  };

  const archive = async (product: AdminProduct) => {
    if (!await confirm({ title: "Arquivar produto?", tone: "danger", confirmLabel: "Arquivar",
      description: `"${product.name}" sai da vitrine e da lista principal. Pedidos, estoque e histórico são mantidos, e você pode restaurá-lo pelo filtro "Arquivados".` })) return;
    await run(product, () => archiveProduct(product.id), "Produto arquivado", "Não foi possível arquivar.");
  };

  const duplicate = async (product: AdminProduct) => {
    if (busyId) return;
    setBusyId(product.id);
    try {
      const copy = await duplicateProduct(product.id);
      if (status === "all" || status === "draft") setProducts(current => [copy, ...current]);
      notify.success("Cópia criada como rascunho", `${copy.name} — estoque zerado, revise antes de publicar.`);
    } catch (error) {
      notify.error(error, "Não foi possível duplicar o produto.");
    } finally {
      setBusyId(null);
    }
  };

  const category = (product: AdminProduct) => {
    const primary = product.categories.find(item => item.id === product.primary_category_id) ?? product.categories[0];
    return primary ? categoryLabel(primary, categories.categories.length ? categories.categories : product.categories) : null;
  };

  const previewPayload = useMemo(() => preview ? { kind: "product" as const, product: toCatalogPreview({
    values: valuesFromProduct(preview), productId: preview.id, slug: preview.slug,
    images: (preview.images ?? []).map(image => ({ url: image.url, alt: image.alt_text || preview.name })),
    stock: preview.stock_quantity, categories: preview.categories, brandName: preview.brand?.name ?? null,
  }) } : null, [preview]);

  const clearFilters = () => {
    setSearch("");
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className={layoutClasses.page}>
      <PageHeader eyebrow="Catálogo" title="Produtos"
        description="Cadastre, edite, publique e acompanhe o estoque dos produtos da loja."
        actions={<Button asChild><Link to={routes.productCreate}><Plus aria-hidden="true" /> Novo produto</Link></Button>} />

      <Panel padded={false}>
        <div className={styles.toolbar}>
          <SegmentedControl label="Filtrar por status" value={status} onChange={value => update({ status: value })} options={[
            { value: "all", label: "Todos" }, { value: "published", label: "Publicados" },
            { value: "draft", label: "Rascunhos" }, { value: "archived", label: "Arquivados" },
          ]} />
          <div className={styles.filters}>
            <label className={styles.search}>
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Pesquisar produtos</span>
              <input className={inputClass} type="search" placeholder="Buscar por nome" value={search}
                onChange={event => setSearch(event.target.value)} />
            </label>
            <label className={styles.filter}>
              <span>Categoria</span>
              <select className={selectClass} value={categoryId} onChange={event => update({ categoria: event.target.value })}
                disabled={categories.status === "loading"}>
                <option value="">{categories.status === "error" ? "Erro ao carregar" : "Todas"}</option>
                {categories.categories.map(item => <option key={item.id} value={item.id}>{categoryLabel(item, categories.categories)}</option>)}
              </select>
            </label>
            <label className={styles.filter}>
              <span>Marca</span>
              <select className={selectClass} value={brandId} onChange={event => update({ marca: event.target.value })}
                disabled={brands.status === "loading"}>
                <option value="">{brands.status === "error" ? "Erro ao carregar" : "Todas"}</option>
                {brands.brands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className={styles.filter}>
              <span>Estoque</span>
              <select className={selectClass} value={stockFilter} onChange={event => update({ estoque: event.target.value })}>
                <option value="all">Todos</option>
                <option value="low">Baixo (até {LOW_STOCK} un.)</option>
                <option value="out">Sem estoque</option>
              </select>
            </label>
            <label className={styles.filter}>
              <span>Ordenar</span>
              <select className={selectClass} value={sort} onChange={event => update({ ordem: event.target.value })}>
                <option value="recent">Mais recentes</option>
                <option value="name">Nome (A–Z)</option>
                <option value="price_asc">Menor preço</option>
                <option value="price_desc">Maior preço</option>
                <option value="stock_asc">Menor estoque</option>
              </select>
            </label>
          </div>
          <div className={styles.toolbarFoot}>
            <p className={styles.count} aria-live="polite">
              {state === "ready" ? `${visible.length} ${visible.length === 1 ? "produto" : "produtos"}` : state === "loading" ? "Carregando..." : ""}
            </p>
            <div className={styles.toolbarActions}>
              {filtered && <Button variant="ghost" size="sm" onClick={clearFilters}><X aria-hidden="true" /> Limpar filtros</Button>}
              <Button variant="outline" size="sm" onClick={() => void load()} disabled={state === "loading"}>
                <RefreshCw aria-hidden="true" className={state === "loading" ? "animate-spin" : ""} /> Atualizar
              </Button>
            </div>
          </div>
        </div>

        {state === "loading" && <div className={styles.state}><SkeletonRows rows={6} label="Carregando produtos..." /></div>}
        {state === "error" && <div className={styles.state}><ErrorState title="Não foi possível carregar os produtos" message={loadError} onRetry={() => void load()} /></div>}
        {state === "ready" && visible.length === 0 && (
          <div className={styles.state}>
            {filtered
              ? <EmptyState icon={<Search size={22} />} title="Nenhum produto encontrado" description="Ajuste a busca ou os filtros para ver outros produtos."
                  action={<Button variant="outline" onClick={clearFilters}>Limpar filtros</Button>} />
              : <EmptyState icon={<PackagePlus size={22} />} title="Nenhum produto cadastrado" description="Cadastre o primeiro produto para começar a montar a vitrine."
                  action={<Button asChild><Link to={routes.productCreate}>Cadastrar produto</Link></Button>} />}
          </div>
        )}

        {state === "ready" && visible.length > 0 && (compact ? (
          <ul className={styles.cards} aria-label="Produtos">
            {pageItems.map(product => {
              const current = productStatus(product);
              return (
                <li key={product.id} className={styles.card} aria-busy={busyId === product.id}>
                  <Thumb product={product} size={64} />
                  <div className={styles.cardBody}>
                    <Link to={routes.productEdit(product.id)} className={styles.name}>{product.name}</Link>
                    <p className={styles.meta}>{[product.brand?.name, category(product)].filter(Boolean).join(" · ") || "Sem marca e categoria"}</p>
                    <div className={styles.cardRow}>
                      <strong className={styles.price}>{money(product.price)}</strong>
                      <StockBadge quantity={product.stock_quantity} />
                      <ProductStatusBadge status={current} />
                    </div>
                  </div>
                  <ActionMenu label={`Ações para ${product.name}`} actions={actions(product)} />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={tableClasses.wrap}>
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th scope="col">Produto</th>
                  <th scope="col">Marca</th>
                  <th scope="col">Categoria</th>
                  <th scope="col" className={tableClasses.numeric}>Preço</th>
                  <th scope="col">Estoque</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={tableClasses.actions}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map(product => {
                  const current = productStatus(product);
                  return (
                    <tr key={product.id} aria-busy={busyId === product.id}>
                      <td>
                        <div className={styles.productCell}>
                          <Thumb product={product} />
                          <div className={styles.productText}>
                            <Link to={routes.productEdit(product.id)} className={styles.name}>{product.name}</Link>
                            <span className={tableClasses.muted}>{product.volume || product.product_type || product.slug}</span>
                          </div>
                        </div>
                      </td>
                      <td>{product.brand?.name ?? <span className={tableClasses.muted}>—</span>}</td>
                      <td>{category(product) ?? <span className={styles.missing}>Sem categoria</span>}</td>
                      <td className={tableClasses.numeric}>{money(product.price)}</td>
                      <td>
                        <button type="button" className={styles.stockButton} disabled={current === "archived"}
                          onClick={() => setStockTarget(product)} aria-label={`Ajustar estoque de ${product.name}: ${product.stock_quantity} unidades`}>
                          <StockBadge quantity={product.stock_quantity} />
                        </button>
                      </td>
                      <td><ProductStatusBadge status={current} /></td>
                      <td className={tableClasses.actions}>
                        <div className={styles.rowActions}>
                          <Button variant="ghost" size="sm" asChild><Link to={routes.productEdit(product.id)} aria-label={`Editar ${product.name}`}><Pencil aria-hidden="true" /> Editar</Link></Button>
                          <ActionMenu label={`Mais ações para ${product.name}`} actions={actions(product)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        {state === "ready" && (
          <Pagination page={currentPage} pageCount={pageCount} total={visible.length} pageSize={PAGE_SIZE} itemLabel="produtos"
            onPageChange={next => update({ pagina: String(next) })} />
        )}
      </Panel>

      <StockAdjustDialog product={stockTarget} onClose={() => setStockTarget(null)}
        onAdjusted={(id, quantity) => setProducts(current => current.map(item => item.id === id ? { ...item, stock_quantity: quantity } : item))} />
      {preview && previewPayload && (
        <StorePreviewDialog open onOpenChange={open => { if (!open) setPreview(null); }} title={`Prévia: ${preview.name}`}
          src={routes.productPreview} payload={previewPayload}
          description={productStatus(preview) === "published"
            ? "Como as clientes veem este produto agora. Visualizar não altera nada."
            : "Este produto ainda não está visível na loja. Visualizar não publica."}
          footer={<Button variant="outline" asChild><Link to={routes.productEdit(preview.id)}>Abrir no editor</Link></Button>} />
      )}
    </div>
  );
}
