import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Boxes, PackageX, RefreshCw, Search, Warehouse } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { routes } from "@/app/router/paths";
import { getAdminProducts } from "@/features/admin/api/product-service";
import type { AdminProduct } from "@/features/admin/types/product";
import { LOW_STOCK, ProductStatusBadge, StockBadge, productStatus } from "@/features/admin/components/ProductBadges";
import { StockAdjustDialog, type StockTarget } from "@/features/admin/components/StockAdjustDialog";
import {
  EmptyState, ErrorState, PageHeader, Pagination, Panel, SegmentedControl, SkeletonRows, inputClass, layoutClasses, tableClasses,
} from "@/features/admin/ui";
import styles from "./StockPage.module.css";

type Filter = "attention" | "out" | "low" | "all";
const PAGE_SIZE = 25;

export function StockPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<Filter>("attention");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<StockTarget | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const items = await getAdminProducts();
      setProducts(Array.isArray(items) ? items : []);
      setStatus("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar o estoque.");
      setStatus("error");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [filter, search]);

  const counts = useMemo(() => ({
    out: products.filter(item => item.stock_quantity <= 0).length,
    low: products.filter(item => item.stock_quantity > 0 && item.stock_quantity <= LOW_STOCK).length,
    units: products.reduce((sum, item) => sum + Math.max(0, item.stock_quantity), 0),
    publishedOut: products.filter(item => productStatus(item) === "published" && item.stock_quantity <= 0).length,
  }), [products]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return products
      .filter(item => !term || item.name.toLocaleLowerCase("pt-BR").includes(term))
      .filter(item => filter === "out" ? item.stock_quantity <= 0
        : filter === "low" ? item.stock_quantity > 0 && item.stock_quantity <= LOW_STOCK
        : filter === "attention" ? item.stock_quantity <= LOW_STOCK : true)
      .sort((a, b) => a.stock_quantity - b.stock_quantity || a.name.localeCompare(b.name, "pt-BR"));
  }, [products, filter, search]);
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);

  return (
    <div className={layoutClasses.page}>
      <PageHeader eyebrow="Operação" title="Estoque"
        description="Saldos atuais já descontam vendas e reservas. Cada ajuste fica registrado com motivo no histórico."
        actions={<Button variant="outline" onClick={() => void load()} disabled={status === "loading"}>
          <RefreshCw aria-hidden="true" className={status === "loading" ? "animate-spin" : ""} /> Atualizar</Button>} />

      <div className={styles.kpis}>
        <div className={styles.kpi}><Boxes aria-hidden="true" /><span>Unidades em estoque</span><strong>{status === "ready" ? counts.units.toLocaleString("pt-BR") : "—"}</strong></div>
        <div className={`${styles.kpi} ${counts.out ? styles.kpiDanger : ""}`}><PackageX aria-hidden="true" /><span>Sem estoque</span><strong>{status === "ready" ? counts.out : "—"}</strong></div>
        <div className={`${styles.kpi} ${counts.low ? styles.kpiWarning : ""}`}><AlertTriangle aria-hidden="true" /><span>Estoque baixo (até {LOW_STOCK})</span><strong>{status === "ready" ? counts.low : "—"}</strong></div>
      </div>
      {status === "ready" && counts.publishedOut > 0 && (
        <p className={styles.alert} role="status"><AlertTriangle size={16} aria-hidden="true" />
          {counts.publishedOut === 1 ? "1 produto publicado está" : `${counts.publishedOut} produtos publicados estão`} sem estoque e aparece{counts.publishedOut === 1 ? "" : "m"} como indisponível na loja.</p>
      )}

      <Panel padded={false}>
        <div className={styles.toolbar}>
          <SegmentedControl label="Filtrar estoque" value={filter} onChange={setFilter} options={[
            { value: "attention", label: "Precisa de atenção", count: status === "ready" ? counts.out + counts.low : undefined },
            { value: "out", label: "Sem estoque" }, { value: "low", label: "Baixo" }, { value: "all", label: "Todos" },
          ]} />
          <label className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Buscar produto</span>
            <input className={inputClass} type="search" placeholder="Buscar produto" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
        </div>
        {status === "loading" && <div className={styles.state}><SkeletonRows rows={6} label="Carregando estoque..." /></div>}
        {status === "error" && <div className={styles.state}><ErrorState message={loadError} onRetry={() => void load()} /></div>}
        {status === "ready" && visible.length === 0 && (
          <div className={styles.state}>
            <EmptyState icon={<Warehouse size={22} />}
              title={products.length === 0 ? "Nenhum produto cadastrado" : filter === "attention" ? "Nenhum produto precisa de atenção" : "Nada encontrado"}
              description={products.length === 0 ? "Cadastre produtos para controlar o estoque." : filter === "attention" ? "Todos os produtos têm mais de " + LOW_STOCK + " unidades." : "Ajuste a busca ou o filtro."}
              action={products.length === 0 ? <Button asChild><Link to={routes.productCreate}>Cadastrar produto</Link></Button> : undefined} />
          </div>
        )}
        {status === "ready" && visible.length > 0 && (
          <div className={tableClasses.wrap}>
            <table className={tableClasses.table}>
              <thead><tr>
                <th scope="col">Produto</th><th scope="col">Status</th><th scope="col">Saldo</th>
                <th scope="col" className={tableClasses.actions}><span className="sr-only">Ações</span></th>
              </tr></thead>
              <tbody>
                {visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(item => (
                  <tr key={item.id}>
                    <td><Link to={routes.productEdit(item.id)} className={styles.name}>{item.name}</Link></td>
                    <td><ProductStatusBadge status={productStatus(item)} /></td>
                    <td><StockBadge quantity={item.stock_quantity} /></td>
                    <td className={tableClasses.actions}>
                      <Button size="sm" variant="outline" onClick={() => setTarget(item)} aria-label={`Ajustar estoque de ${item.name}`}>
                        <Warehouse aria-hidden="true" /> Ajustar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {status === "ready" && <Pagination page={current} pageCount={pageCount} total={visible.length} pageSize={PAGE_SIZE} itemLabel="produtos" onPageChange={setPage} />}
      </Panel>

      <StockAdjustDialog product={target} onClose={() => setTarget(null)}
        onAdjusted={(id, quantity) => setProducts(list => list.map(item => item.id === id ? { ...item, stock_quantity: quantity } : item))} />
    </div>
  );
}
