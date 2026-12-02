import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil, Search, Tag, Trash2, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { routes } from "@/app/router/paths";
import { createBrand, deleteBrand, listManagedBrands, renameBrand, type ManagedBrand } from "@/features/admin/api/brand-service";
import {
  EmptyState, ErrorState, Field, PageHeader, Panel, SkeletonRows, inputClass, layoutClasses, notify, tableClasses, useConfirm,
} from "@/features/admin/ui";
import styles from "./BrandsPage.module.css";

const normalize = (value: string) => value.trim().replace(/\s+/g, " ");

export function BrandsPage() {
  const confirm = useConfirm();
  const [items, setItems] = useState<ManagedBrand[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string; error?: string } | null>(null);
  const [busy, setBusy] = useState<number | "create" | null>(null);
  const lock = useRef(false);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const value = await listManagedBrands();
      setItems(Array.isArray(value) ? value : []);
      setStatus("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar as marcas.");
      setStatus("error");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sorted = useMemo(() => items
    .filter(item => item.name.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR")))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")), [items, filter]);

  const run = async <T,>(id: number | "create", action: () => Promise<T>) => {
    if (lock.current) return undefined;
    lock.current = true; setBusy(id);
    try { return await action(); } finally { lock.current = false; setBusy(null); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = normalize(name);
    if (!value) { setCreateError("Informe o nome da marca."); return; }
    if (value.length > 100) { setCreateError("Use até 100 caracteres."); return; }
    setCreateError(null);
    await run("create", async () => {
      try {
        const brand = await createBrand(value);
        setItems(current => [...current, brand]);
        setName("");
        notify.success("Marca cadastrada", brand.name);
      } catch (error) {
        setCreateError(error instanceof Error ? error.message : "Não foi possível cadastrar a marca.");
      }
    });
  };

  const saveRename = async () => {
    if (!editing) return;
    const value = normalize(editing.name);
    if (!value) { setEditing({ ...editing, error: "Informe o nome da marca." }); return; }
    await run(editing.id, async () => {
      try {
        const brand = await renameBrand(editing.id, value);
        setItems(current => current.map(item => item.id === brand.id ? brand : item));
        setEditing(null);
        notify.success("Marca atualizada", brand.name);
      } catch (error) {
        setEditing(current => current ? { ...current, error: error instanceof Error ? error.message : "Não foi possível renomear." } : current);
      }
    });
  };

  const remove = async (brand: ManagedBrand) => {
    if (brand.product_count > 0) {
      notify.warning("Marca em uso", `Troque a marca dos ${brand.product_count} produtos antes de excluir.`);
      return;
    }
    if (!await confirm({ title: `Excluir a marca "${brand.name}"?`, tone: "danger", confirmLabel: "Excluir marca",
      description: "Nenhum produto usa esta marca. A exclusão não pode ser desfeita." })) return;
    await run(brand.id, async () => {
      try {
        await deleteBrand(brand.id);
        setItems(current => current.filter(item => item.id !== brand.id));
        notify.success("Marca excluída", brand.name);
      } catch (error) {
        notify.error(error, "Não foi possível excluir a marca.");
      }
    });
  };

  return (
    <div className={layoutClasses.page}>
      <PageHeader eyebrow="Catálogo" title="Marcas" description="Marcas exibidas na página dos produtos e usadas nos filtros do painel." />
      <div className={styles.layout}>
        <Panel title="Nova marca" description="O nome aparece para as clientes exatamente como cadastrado.">
          <form className={styles.form} onSubmit={event => void submit(event)} noValidate>
            <Field label="Nome da marca" required error={createError}>
              {props => <input {...props} className={inputClass} value={name} maxLength={100} placeholder="Ex.: Natura"
                onChange={event => { setName(event.target.value); setCreateError(null); }} />}
            </Field>
            <Button type="submit" disabled={busy === "create"}>{busy === "create" ? "Cadastrando..." : "Cadastrar marca"}</Button>
          </form>
        </Panel>

        <Panel title="Marcas cadastradas" padded={false}
          actions={status === "ready" && items.length > 5 ? (
            <label className={styles.search}>
              <Search size={15} aria-hidden="true" />
              <span className="sr-only">Filtrar marcas</span>
              <input className={inputClass} type="search" placeholder="Filtrar" value={filter} onChange={event => setFilter(event.target.value)} />
            </label>
          ) : undefined}>
          {status === "loading" && <div className={styles.state}><SkeletonRows rows={4} label="Carregando marcas..." /></div>}
          {status === "error" && <div className={styles.state}><ErrorState message={loadError} onRetry={() => void load()} /></div>}
          {status === "ready" && items.length === 0 && (
            <div className={styles.state}><EmptyState icon={<Tag size={22} />} title="Nenhuma marca cadastrada"
              description="Cadastre ao lado ou diretamente no formulário do produto." /></div>
          )}
          {status === "ready" && items.length > 0 && (
            <div className={tableClasses.wrap}>
              <table className={tableClasses.table}>
                <thead><tr><th scope="col">Marca</th><th scope="col" className={tableClasses.numeric}>Produtos</th><th scope="col" className={tableClasses.actions}><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>
                  {sorted.map(brand => (
                    <tr key={brand.id} aria-busy={busy === brand.id}>
                      <td>
                        {editing?.id === brand.id ? (
                          <div className={styles.rename}>
                            <Field label={`Novo nome para ${brand.name}`} error={editing.error}>
                              {props => <input {...props} className={inputClass} value={editing.name} maxLength={100} autoFocus
                                onChange={event => setEditing({ ...editing, name: event.target.value, error: undefined })}
                                onKeyDown={event => { if (event.key === "Enter") void saveRename(); if (event.key === "Escape") setEditing(null); }} />}
                            </Field>
                          </div>
                        ) : <span className={tableClasses.primary}>{brand.name}</span>}
                      </td>
                      <td className={tableClasses.numeric}>
                        {brand.product_count > 0
                          ? <Link to={`${routes.adminProducts}?marca=${brand.id}`} className={styles.count}>{brand.product_count}</Link>
                          : <span className={tableClasses.muted}>0</span>}
                      </td>
                      <td className={tableClasses.actions}>
                        <div className={styles.actions}>
                          {editing?.id === brand.id ? <>
                            <Button size="sm" onClick={() => void saveRename()} disabled={busy === brand.id}><Check aria-hidden="true" /> Salvar</Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(null)} aria-label="Cancelar edição"><X aria-hidden="true" /></Button>
                          </> : <>
                            <Button size="sm" variant="ghost" onClick={() => setEditing({ id: brand.id, name: brand.name })} disabled={busy !== null}
                              aria-label={`Renomear ${brand.name}`}><Pencil aria-hidden="true" /> Renomear</Button>
                            <Button size="sm" variant="ghost" className={styles.danger} onClick={() => void remove(brand)} disabled={busy !== null}
                              aria-label={`Excluir ${brand.name}`}><Trash2 aria-hidden="true" /></Button>
                          </>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sorted.length === 0 && <p className={styles.noMatch}>Nenhuma marca corresponde ao filtro.</p>}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
