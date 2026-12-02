import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { FolderTree, Pencil, Plus, Power, Trash2, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { ApiError } from "@/shared/api/api-client";
import {
  createCategory, deleteCategory, listManagedCategories, updateCategory, type ManagedCategory,
} from "@/features/admin/api/category-service";
import { categoryLabel } from "@/features/admin/components/CategoryOptions";
import {
  EmptyState, ErrorState, Field, PageHeader, Panel, SkeletonRows, StatusBadge,
  inputClass, layoutClasses, notify, selectClass, tableClasses, textareaClass, useConfirm,
} from "@/features/admin/ui";
import styles from "./CategoriesPage.module.css";

type Draft = { id: number | null; name: string; slug: string; parent_id: string; sort_order: string; description: string; active: boolean };
const emptyDraft: Draft = { id: null, name: "", slug: "", parent_id: "", sort_order: "0", description: "", active: true };

function descendants(id: number, all: ManagedCategory[]): Set<number> {
  const result = new Set<number>([id]);
  let added = true;
  while (added) {
    added = false;
    for (const item of all) {
      if (item.parent_id !== null && result.has(item.parent_id) && !result.has(item.id)) {
        result.add(item.id);
        added = true;
      }
    }
  }
  return result;
}

export function CategoriesPage() {
  const confirm = useConfirm();
  const [items, setItems] = useState<ManagedCategory[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"name" | "sort_order" | "form", string>>>({});
  const [busyId, setBusyId] = useState<number | "form" | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const value = await listManagedCategories();
      setItems(Array.isArray(value) ? value : []);
      setStatus("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar as categorias.");
      setStatus("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const ordered = useMemo(() => items
    .map(item => ({ item, label: categoryLabel(item, items) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")), [items]);

  const parentOptions = useMemo(() => {
    const blocked = draft?.id ? descendants(draft.id, items) : new Set<number>();
    return ordered.filter(({ item }) => !blocked.has(item.id));
  }, [draft?.id, items, ordered]);

  const edit = (item: ManagedCategory) => {
    setErrors({});
    setDraft({ id: item.id, name: item.name, slug: item.slug, parent_id: item.parent_id ? String(item.parent_id) : "",
      sort_order: String(item.sort_order), description: item.description ?? "", active: item.active });
  };

  const replace = (updated: ManagedCategory) =>
    setItems(current => current.some(item => item.id === updated.id)
      ? current.map(item => item.id === updated.id ? updated : item) : [...current, updated]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const nextErrors: typeof errors = {};
    if (!draft.name.trim()) nextErrors.name = "Informe o nome da categoria.";
    const order = Number(draft.sort_order);
    if (!Number.isInteger(order) || order < 0) nextErrors.sort_order = "Use um número inteiro maior ou igual a 0.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusyId("form");
    const input = { name: draft.name.trim(), slug: draft.slug.trim() || null, description: draft.description.trim() || null,
      parent_id: draft.parent_id ? Number(draft.parent_id) : null, sort_order: order, active: draft.active };
    try {
      const saved = draft.id ? await updateCategory(draft.id, input) : await createCategory(input);
      replace(saved);
      notify.success(draft.id ? "Categoria atualizada." : "Categoria criada.",
        saved.active ? "Ela já pode ser selecionada nos produtos." : "Ela está inativa e não aparece na loja.");
      setDraft(null);
    } catch (error) {
      const message = notify.error(error, "Não foi possível salvar a categoria.");
      setErrors(error instanceof ApiError && error.status === 409 ? { name: message } : { form: message });
    } finally {
      setBusyId(null);
    }
  };

  const toggle = async (item: ManagedCategory) => {
    if (item.active && item.product_count > 0) {
      const ok = await confirm({
        title: `Desativar "${item.name}"?`,
        description: `${item.product_count} produto(s) continuam vinculados, mas a categoria deixa de aparecer na loja e não recebe novos produtos.`,
        confirmLabel: "Desativar",
      });
      if (!ok) return;
    }
    setBusyId(item.id);
    try {
      replace(await updateCategory(item.id, { active: !item.active }));
      notify.success(item.active ? "Categoria desativada." : "Categoria ativada.");
    } catch (error) {
      notify.error(error, "Não foi possível alterar a categoria.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (item: ManagedCategory) => {
    const ok = await confirm({
      title: `Excluir "${item.name}"?`,
      description: "A exclusão é definitiva. Categorias com produtos ou subcategorias não podem ser excluídas; desative-as.",
      confirmLabel: "Excluir categoria",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await deleteCategory(item.id);
      setItems(current => current.filter(entry => entry.id !== item.id));
      if (draft?.id === item.id) setDraft(null);
      notify.success("Categoria excluída.");
    } catch (error) {
      notify.error(error, "Não foi possível excluir a categoria.");
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = items.filter(item => item.active).length;

  return (
    <div className={layoutClasses.page}>
      <PageHeader
        eyebrow={<><FolderTree size={14} aria-hidden="true" /> Catálogo</>}
        title="Categorias"
        description="Organize a vitrine por categorias e subcategorias. Produtos só podem ser publicados com ao menos uma categoria ativa."
        actions={<Button type="button" onClick={() => { setErrors({}); setDraft(emptyDraft); }}><Plus size={16} /> Nova categoria</Button>}
      />

      {draft && (
        <Panel
          id="category-form"
          title={draft.id ? `Editar "${items.find(item => item.id === draft.id)?.name ?? "categoria"}"` : "Nova categoria"}
          description="O endereço (slug) é gerado a partir do nome quando deixado em branco."
          actions={<Button type="button" variant="ghost" size="icon" aria-label="Fechar formulário" onClick={() => setDraft(null)}><X size={18} /></Button>}
        >
          <form className={styles.form} onSubmit={submit} noValidate>
            <Field label="Nome" required error={errors.name}>
              {props => <input {...props} className={inputClass} value={draft.name} maxLength={120} autoFocus
                onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Ex.: Maquiagem" />}
            </Field>
            <Field label="Categoria pai" optional hint="Deixe em branco para uma categoria principal.">
              {props => <select {...props} className={selectClass} value={draft.parent_id}
                onChange={event => setDraft({ ...draft, parent_id: event.target.value })}>
                <option value="">Nenhuma (categoria principal)</option>
                {parentOptions.map(({ item, label }) => <option key={item.id} value={item.id}>{label}{item.active ? "" : " (inativa)"}</option>)}
              </select>}
            </Field>
            <Field label="Endereço na loja (slug)" optional hint={`Aparece em /categoria/${draft.slug.trim() || "gerado-automaticamente"}`}>
              {props => <input {...props} className={inputClass} value={draft.slug} maxLength={140}
                onChange={event => setDraft({ ...draft, slug: event.target.value })} placeholder="maquiagem" />}
            </Field>
            <Field label="Ordem de exibição" error={errors.sort_order} hint="Menores aparecem primeiro.">
              {props => <input {...props} className={inputClass} type="number" min={0} step={1} inputMode="numeric"
                value={draft.sort_order} onChange={event => setDraft({ ...draft, sort_order: event.target.value })} />}
            </Field>
            <Field label="Descrição" optional className={styles.full} hint="Até 2000 caracteres.">
              {props => <textarea {...props} className={textareaClass} rows={3} maxLength={2000} value={draft.description}
                onChange={event => setDraft({ ...draft, description: event.target.value })} />}
            </Field>
            <label className={`${styles.full} ${styles.check}`}>
              <input type="checkbox" checked={draft.active} onChange={event => setDraft({ ...draft, active: event.target.checked })} />
              <span><strong>Categoria ativa</strong><small>Inativas não aparecem na loja nem recebem novos produtos.</small></span>
            </label>
            {errors.form && <div className={styles.full}><ErrorState compact title="Não foi salvo" message={errors.form} /></div>}
            <div className={`${styles.full} ${styles.formActions}`}>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)} disabled={busyId === "form"}>Cancelar</Button>
              <Button type="submit" isLoading={busyId === "form"}>{draft.id ? "Salvar alterações" : "Criar categoria"}</Button>
            </div>
          </form>
        </Panel>
      )}

      <Panel
        title="Todas as categorias"
        description={status === "ready" ? `${items.length} cadastrada(s), ${activeCount} ativa(s).` : undefined}
        padded={status !== "ready" || items.length === 0}
      >
        {status === "loading" ? <SkeletonRows rows={4} label="Carregando categorias..." /> :
          status === "error" ? <ErrorState message={loadError} onRetry={() => void load()} /> :
          items.length === 0 ? (
            <EmptyState icon={<FolderTree size={22} />} title="Nenhuma categoria cadastrada"
              description="Crie as categorias da loja (por exemplo Maquiagem, Skincare, Perfumes). Elas aparecem no cadastro de produtos e na navegação da vitrine."
              action={<Button type="button" onClick={() => setDraft(emptyDraft)}><Plus size={16} /> Criar primeira categoria</Button>} />
          ) : (
            <div className={tableClasses.wrap}>
              <table className={tableClasses.table}>
                <thead><tr><th scope="col">Categoria</th><th scope="col">Endereço</th><th scope="col" className={tableClasses.numeric}>Produtos</th><th scope="col" className={tableClasses.numeric}>Ordem</th><th scope="col">Situação</th><th scope="col" className={tableClasses.actions}><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>
                  {ordered.map(({ item, label }) => (
                    <tr key={item.id}>
                      <td><span className={tableClasses.primary}>{label}</span></td>
                      <td className={tableClasses.muted}>/categoria/{item.slug}</td>
                      <td className={tableClasses.numeric}>{item.product_count}</td>
                      <td className={tableClasses.numeric}>{item.sort_order}</td>
                      <td><StatusBadge tone={item.active ? "success" : "neutral"}>{item.active ? "Ativa" : "Inativa"}</StatusBadge></td>
                      <td className={tableClasses.actions}>
                        <div className={styles.rowActions}>
                          <Button type="button" size="sm" variant="ghost" onClick={() => edit(item)} aria-label={`Editar ${item.name}`}><Pencil size={15} /> Editar</Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => void toggle(item)} disabled={busyId === item.id} aria-label={`${item.active ? "Desativar" : "Ativar"} ${item.name}`}><Power size={15} /> {item.active ? "Desativar" : "Ativar"}</Button>
                          <Button type="button" size="sm" variant="ghost" className={styles.danger} onClick={() => void remove(item)} disabled={busyId === item.id || item.product_count > 0} title={item.product_count > 0 ? "Possui produtos: desative em vez de excluir" : undefined} aria-label={`Excluir ${item.name}`}><Trash2 size={15} /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Panel>
    </div>
  );
}
