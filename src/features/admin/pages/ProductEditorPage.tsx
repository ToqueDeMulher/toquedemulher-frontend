import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowLeft, ArrowRight, Check, CheckCircle2, Circle, Copy, ExternalLink, Eye, EyeOff,
  ImageOff, Loader2, Plus, Send, Star, Trash2, Warehouse,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { ApiError } from "@/shared/api/api-client";
import { routes } from "@/app/router/paths";
import {
  archiveProduct, createProduct, deleteProductImage, duplicateProduct, getAdminProduct, publishProduct, setPrimaryProductImage,
  unarchiveProduct, unpublishProduct, updateProduct, uploadProductImage,
} from "@/features/admin/api/product-service";
import { createBrand } from "@/features/admin/api/brand-service";
import type { AdminCategory, AdminProduct } from "@/features/admin/types/product";
import { useAdminCategories } from "@/features/admin/hooks/use-admin-categories";
import { useAdminBrands } from "@/features/admin/hooks/use-admin-brands";
import { CategoryLoadStatus, categoryLabel } from "@/features/admin/components/CategoryOptions";
import { StockAdjustDialog } from "@/features/admin/components/StockAdjustDialog";
import { StorePreviewDialog } from "@/features/admin/components/StorePreviewDialog";
import { ProductStatusBadge, StockBadge, productStatus } from "@/features/admin/components/ProductBadges";
import { formatBytes, imageTypeError, prepareImage } from "@/features/admin/lib/image-optimizer";
import {
  LIMITS, buildCreatePayload, buildUpdatePayload, emptyEditorValues, publishChecklist, toCatalogPreview, validateEditor,
  valuesFromProduct, type EditorField, type EditorValues,
} from "@/features/admin/lib/product-editor";
import {
  AutoTextarea, CharacterCount, EmptyState, ErrorState, Field, ImageDropzone, PageHeader, SaveStatus, Skeleton,
  StatusBadge, ToggleField, inputClass, layoutClasses, notify, selectClass, useConfirm, useMediaQuery, useUnsavedChangesWarning,
  type SaveState,
} from "@/features/admin/ui";
import styles from "./ProductEditorPage.module.css";

const SECTIONS = [
  { id: "basico", label: "Informações básicas" },
  { id: "marca-categorias", label: "Marca e categorias" },
  { id: "precos", label: "Preços" },
  { id: "estoque", label: "Estoque" },
  { id: "fotos", label: "Fotos" },
  { id: "descricao", label: "Descrição e ingredientes" },
  { id: "tecnico", label: "Informações técnicas e frete" },
  { id: "publicacao", label: "Pré-visualização e publicação" },
] as const;

const FIELD_SECTION: Partial<Record<EditorField | "images", string>> = {
  name: "basico", product_type: "basico", volume: "basico", target_audience: "basico",
  brand_id: "marca-categorias", category_ids: "marca-categorias", primary_category_id: "marca-categorias",
  price: "precos", supplier_name: "precos", supplier_price: "precos", lead_time_days: "precos",
  stock_quantity: "estoque", images: "fotos",
  description: "descricao", usage_tips: "descricao", ingredients: "descricao",
};

const MAX_IMAGE_WIDTH = 1600;
const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

type QueuedImage = {
  key: string; file: File; url: string; alt: string; note: string;
  status: "ready" | "uploading" | "done" | "error"; error?: string;
};

function Section({ index, id, title, description, children, aside }: {
  index: number; id: string; title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <header className={styles.sectionHeader}>
        <span className={styles.sectionIndex} aria-hidden="true">{index}</span>
        <div className={styles.sectionHeading}>
          <h2 id={`${id}-title`} className={styles.sectionTitle}>{title}</h2>
          {description && <p className={styles.sectionDescription}>{description}</p>}
        </div>
        {aside}
      </header>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

export function ProductEditorPage({ mode }: { mode: "create" | "edit" }) {
  const { productId = "" } = useParams();
  return <ProductEditor key={mode === "edit" ? productId : "new"} mode={mode} productId={mode === "edit" ? productId : null} />;
}

function ProductEditor({ mode, productId }: { mode: "create" | "edit"; productId: string | null }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const categoryState = useAdminCategories();
  const brands = useAdminBrands();
  const compact = useMediaQuery("(max-width: 1099px)");
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "error" | "missing">(mode === "edit" ? "loading" : "ready");
  const [loadError, setLoadError] = useState("");
  const [values, setValues] = useState<EditorValues>(emptyEditorValues);
  const [baseline, setBaseline] = useState<EditorValues>(emptyEditorValues);
  const [touched, setTouched] = useState<Partial<Record<EditorField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [creationUnconfirmed, setCreationUnconfirmed] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "publish" | "status" | "images">(null);
  const [queue, setQueue] = useState<QueuedImage[]>([]);
  const [uploading, setUploading] = useState<string[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [stockOpen, setStockOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [newBrand, setNewBrand] = useState<string | null>(null);
  const [brandError, setBrandError] = useState<string | null>(null);
  const lock = useRef(false);
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const adopt = useCallback((loaded: AdminProduct) => {
    const next = valuesFromProduct(loaded);
    setProduct(loaded);
    setValues(next);
    setBaseline(next);
    setTouched({});
    setSubmitted(false);
  }, []);

  const fetchProduct = useCallback(async () => {
    if (!productId) return;
    setLoad("loading");
    try {
      adopt(await getAdminProduct(productId));
      setLoad("ready");
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setLoad("missing");
      else { setLoadError(error instanceof Error ? error.message : "Não foi possível carregar o produto."); setLoad("error"); }
    }
  }, [productId, adopt]);

  useEffect(() => { void fetchProduct(); }, [fetchProduct]);
  useEffect(() => () => queueRef.current.forEach(item => URL.revokeObjectURL(item.url)), []);

  const errors = useMemo(() => validateEditor(values, mode, mode === "edit" ? baseline : undefined), [values, mode, baseline]);
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline) || (mode === "create" && queue.length > 0);
  useUnsavedChangesWarning(dirty && busy === null);
  useEffect(() => {
    setSaveState(previous => previous === "saving" ? previous : dirty ? "dirty" : previous === "dirty" ? "idle" : previous);
  }, [dirty]);

  const status = product ? productStatus(product) : "draft";
  const stock = mode === "edit" ? product?.stock_quantity ?? 0 : Number(values.stock_quantity) || 0;
  const imageCount = mode === "edit" ? product?.images.length ?? 0 : queue.length;
  const checklist = publishChecklist(values, imageCount, stock);
  const publishable = checklist.every(item => item.ok) && Object.keys(errors).length === 0;
  const selectedBrand = brands.brands.find(item => String(item.id) === values.brand_id);
  const categories = categoryState.categories;
  const inactiveSelected = categories.filter(item => item.active === false && values.category_ids.includes(item.id));

  const previewImages = useMemo(() => mode === "edit"
    ? (product?.images ?? []).map(image => ({ url: image.url, alt: image.alt_text || values.name }))
    : queue.map(item => ({ url: item.url, alt: item.alt.trim() || values.name })), [mode, product, queue, values.name]);
  const brandName = values.brand_id ? selectedBrand?.name ?? product?.brand?.name ?? null : null;
  const previewPayload = useMemo(() => toCatalogPreview({
    values, productId: product?.id, slug: product?.slug, images: previewImages, stock,
    categories: categories.length ? categories : product?.categories ?? [], brandName,
  }), [values, product, previewImages, stock, categories, brandName]);
  const productPreviewPayload = useMemo(() => ({ kind: "product" as const, product: previewPayload }), [previewPayload]);

  const set = <K extends EditorField>(field: K, value: EditorValues[K]) => {
    setValues(current => ({ ...current, [field]: value }));
    setFormError(null);
  };
  const touch = (field: EditorField) => setTouched(current => ({ ...current, [field]: true }));
  const errorFor = (field: EditorField) => (touched[field] || submitted ? errors[field] : undefined);

  const focusField = (field: EditorField | "images") => {
    const element = document.querySelector<HTMLElement>(`[data-field="${field}"]`);
    const section = FIELD_SECTION[field];
    (element ?? (section ? document.getElementById(section) : null))?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => element?.focus({ preventScroll: true }), 250);
  };

  const validateAll = () => {
    setSubmitted(true);
    const first = Object.keys(errors)[0] as EditorField | undefined;
    if (first) {
      setFormError("Revise os campos destacados antes de salvar.");
      focusField(first);
      return false;
    }
    return true;
  };

  // ---- Images -----------------------------------------------------------
  const addFiles = async (files: File[]) => {
    setImageError(null);
    const invalid = files.map(imageTypeError).filter(Boolean) as string[];
    const valid = files.filter(file => !imageTypeError(file));
    if (invalid.length) setImageError(invalid.join(" "));
    if (!valid.length) return;
    if (mode === "create") {
      const prepared = await Promise.all(valid.map(async file => {
        const result = await prepareImage(file, { maxWidth: MAX_IMAGE_WIDTH });
        const note = result.optimized ? `${formatBytes(file.size)} → ${formatBytes(result.file.size)}` : formatBytes(file.size);
        return { key: crypto.randomUUID(), file: result.file, url: URL.createObjectURL(result.file), alt: "", note, status: "ready" as const };
      }));
      setQueue(current => [...current, ...prepared]);
      return;
    }
    if (!product || lock.current) return;
    lock.current = true; setBusy("images"); setUploading(valid.map(file => file.name));
    const failures: string[] = [];
    try {
      for (const file of valid) {
        try {
          const { file: optimized } = await prepareImage(file, { maxWidth: MAX_IMAGE_WIDTH });
          await uploadProductImage(product.id, optimized, { alt_text: values.name.trim() || product.name });
        } catch (error) {
          failures.push(`${file.name}: ${error instanceof Error ? error.message : "falha no envio"}`);
        } finally {
          setUploading(current => current.filter(name => name !== file.name));
        }
      }
      const fresh = await getAdminProduct(product.id);
      setProduct(fresh);
      const sent = valid.length - failures.length;
      if (sent) notify.success(sent === 1 ? "Foto enviada" : `${sent} fotos enviadas`, status === "published" ? "Já aparecem na loja." : undefined);
      if (failures.length) setImageError(`Não enviadas: ${failures.join("; ")}`);
    } catch (error) {
      setImageError(notify.error(error, "Não foi possível atualizar as fotos."));
    } finally {
      lock.current = false; setBusy(null); setUploading([]);
    }
  };

  const imageAction = async (action: () => Promise<AdminProduct>, success: string, fallback: string) => {
    if (lock.current) return;
    lock.current = true; setBusy("images"); setImageError(null);
    try {
      setProduct(await action());
      notify.success(success);
    } catch (error) {
      setImageError(notify.error(error, fallback));
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const removeServerImage = async (imageId: number) => {
    if (!product) return;
    if (!await confirm({ title: "Remover esta foto?", tone: "danger", confirmLabel: "Remover foto",
      description: status === "published" ? "A foto sai da página do produto na loja imediatamente." : "A foto deixa de fazer parte do produto." })) return;
    await imageAction(() => deleteProductImage(product.id, imageId), "Foto removida", "Não foi possível remover a foto.");
  };

  const moveQueued = (index: number, target: number) => setQueue(current => {
    if (target < 0 || target >= current.length) return current;
    const next = [...current];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    return next;
  });
  const dropQueued = (key: string) => setQueue(current => {
    const item = current.find(entry => entry.key === key);
    if (item) URL.revokeObjectURL(item.url);
    return current.filter(entry => entry.key !== key);
  });

  // ---- Save / publish ----------------------------------------------------
  const create = async (publish: boolean) => {
    if (lock.current || !validateAll()) return;
    if (publish && !publishable) {
      setFormError("Complete os itens do checklist para publicar, ou salve como rascunho.");
      const missing = checklist.find(item => !item.ok);
      if (missing) focusField(missing.target);
      return;
    }
    lock.current = true; setBusy(publish ? "publish" : "save"); setSaveState("saving"); setFormError(null); setCreationUnconfirmed(false);
    let createdId: string | null = null;
    try {
      const created = await createProduct(buildCreatePayload(values)).catch(error => {
        // No response or a 5xx does not prove the insert was rolled back.
        setCreationUnconfirmed(!(error instanceof ApiError) || error.status >= 500);
        throw error;
      });
      if (!created?.id) {
        setCreationUnconfirmed(true);
        throw new Error("Não foi possível confirmar o produto criado.");
      }
      createdId = created.id;
      const failed: string[] = [];
      for (const [index, item] of queue.entries()) {
        setQueue(current => current.map(entry => entry.key === item.key ? { ...entry, status: "uploading" } : entry));
        try {
          await uploadProductImage(created.id, item.file, { order: index + 1, alt_text: item.alt.trim() || values.name.trim() });
          setQueue(current => current.map(entry => entry.key === item.key ? { ...entry, status: "done" } : entry));
        } catch (error) {
          failed.push(item.file.name);
          setQueue(current => current.map(entry => entry.key === item.key
            ? { ...entry, status: "error", error: error instanceof Error ? error.message : "Falha no envio" } : entry));
        }
      }
      let published = false;
      let publishError: string | null = null;
      if (publish && !failed.length) {
        try { await publishProduct(created.id); published = true; }
        catch (error) { publishError = error instanceof Error ? error.message : "Não foi possível publicar."; }
      }
      setBaseline(values);
      setQueue([]);
      queue.forEach(item => URL.revokeObjectURL(item.url));
      setSaveState("saved");
      if (failed.length) {
        notify.warning("Produto salvo como rascunho", `${failed.length === 1 ? "1 foto não foi enviada" : `${failed.length} fotos não foram enviadas`}. Reenvie na seção Fotos${publish ? " e publique em seguida" : ""}.`);
      } else if (publishError) {
        notify.warning("Produto salvo como rascunho", `Não foi possível publicar: ${publishError}`);
      } else {
        notify.success(published ? "Produto criado e publicado" : "Rascunho salvo", published ? "Já está visível na loja." : "Ele ainda não aparece para as clientes.");
      }
      navigate(routes.productEdit(created.id), { replace: true });
    } catch (error) {
      setSaveState("error");
      if (!createdId) setFormError(notify.error(error, "Não foi possível criar o produto."));
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const save = async (): Promise<boolean> => {
    if (!product || lock.current) return false;
    if (!validateAll()) return false;
    const payload = buildUpdatePayload(values, baseline);
    if (!Object.keys(payload).length) return true;
    lock.current = true; setBusy("save"); setSaveState("saving"); setFormError(null);
    try {
      await updateProduct(product.id, payload);
      // Re-read so the screen shows exactly what the API stored.
      adopt(await getAdminProduct(product.id));
      setSaveState("saved"); setSavedAt(new Date());
      notify.success("Alterações salvas", status === "published" ? "A loja já mostra a versão atualizada." : undefined);
      return true;
    } catch (error) {
      setSaveState("error");
      setFormError(notify.error(error, "Não foi possível salvar as alterações."));
      return false;
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const changeStatus = async (action: "publish" | "unpublish" | "archive" | "unarchive") => {
    if (!product || lock.current) return;
    if (action === "publish") {
      if (!publishable) {
        setFormError("Complete os itens do checklist para publicar.");
        const missing = checklist.find(item => !item.ok);
        if (missing) focusField(missing.target);
        return;
      }
      if (dirty && !await save()) return;
    }
    if (action === "unpublish" && !await confirm({ title: "Retirar da vitrine?", confirmLabel: "Retirar da vitrine",
      description: "O produto deixa de aparecer para as clientes até ser publicado de novo." })) return;
    if (action === "archive" && !await confirm({ title: "Arquivar produto?", tone: "danger", confirmLabel: "Arquivar",
      description: "Ele sai da vitrine e da lista principal. Pedidos, estoque e histórico são mantidos; dá para restaurar depois." })) return;
    lock.current = true; setBusy("status"); setFormError(null);
    const run = { publish: publishProduct, unpublish: unpublishProduct, archive: archiveProduct, unarchive: unarchiveProduct }[action];
    try {
      const updated = await run(product.id);
      setProduct(current => current ? { ...current, ...updated } : updated);
      notify.success({
        publish: "Produto publicado na loja", unpublish: "Produto retirado da vitrine",
        archive: "Produto arquivado", unarchive: "Produto restaurado como rascunho",
      }[action]);
    } catch (error) {
      setFormError(notify.error(error, "Não foi possível alterar o status do produto."));
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const duplicate = async () => {
    if (!product || lock.current) return;
    if (dirty && !await confirm({ title: "Duplicar sem salvar?", confirmLabel: "Duplicar mesmo assim",
      description: "A cópia usa a última versão salva. As alterações desta tela não entram na cópia." })) return;
    lock.current = true; setBusy("status");
    try {
      const copy = await duplicateProduct(product.id);
      notify.success("Cópia criada como rascunho", "Estoque zerado. Revise antes de publicar.");
      lock.current = false;
      navigate(routes.productEdit(copy.id));
    } catch (error) {
      notify.error(error, "Não foi possível duplicar o produto.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const leave = async () => {
    if (dirty && !await confirm({ title: "Sair sem salvar?", tone: "danger", confirmLabel: "Descartar alterações",
      cancelLabel: "Continuar editando", description: "As alterações feitas nesta tela serão perdidas." })) return;
    navigate(routes.adminProducts);
  };

  const discard = async () => {
    if (!dirty || !await confirm({ title: "Descartar alterações?", tone: "danger", confirmLabel: "Descartar",
      cancelLabel: "Continuar editando", description: "Os campos voltam para a última versão salva." })) return;
    setValues(baseline);
    if (mode === "create") { queue.forEach(item => URL.revokeObjectURL(item.url)); setQueue([]); }
    setTouched({}); setSubmitted(false); setFormError(null); setSaveState("idle");
  };

  const addBrand = async () => {
    const name = (newBrand ?? "").trim().replace(/\s+/g, " ");
    if (!name) { setBrandError("Informe o nome da marca."); return; }
    setBrandError(null);
    try {
      const brand = await createBrand(name);
      brands.add(brand);
      set("brand_id", String(brand.id));
      setNewBrand(null);
      notify.success("Marca cadastrada", brand.name);
    } catch (error) {
      setBrandError(error instanceof Error ? error.message : "Não foi possível cadastrar a marca.");
    }
  };

  const toggleCategory = (category: AdminCategory, checked: boolean) => {
    touch("category_ids");
    setValues(current => {
      const ids = checked ? [...current.category_ids, category.id] : current.category_ids.filter(id => id !== category.id);
      const primary = ids.includes(Number(current.primary_category_id)) ? current.primary_category_id : ids[0] ? String(ids[0]) : "";
      return { ...current, category_ids: ids, primary_category_id: primary };
    });
  };

  // ---- Field helpers -----------------------------------------------------
  const textField = (field: EditorField, label: string, options: {
    placeholder?: string; hint?: ReactNode; required?: boolean; optional?: boolean; max?: number; type?: "text" | "number";
    prefix?: string; suffix?: string; step?: string; inputMode?: "decimal" | "numeric"; list?: string; className?: string;
  } = {}) => (
    <Field label={label} required={options.required} optional={options.optional} hint={options.hint} error={errorFor(field)}
      prefix={options.prefix} suffix={options.suffix} className={options.className}>
      {props => (
        <input {...props} data-field={field} className={inputClass} type={options.type ?? "text"} value={values[field] as string}
          placeholder={options.placeholder} step={options.step} min={options.type === "number" ? 0 : undefined}
          inputMode={options.inputMode} list={options.list} maxLength={options.type === "number" ? undefined : options.max}
          onChange={event => set(field, event.target.value as EditorValues[typeof field])} onBlur={() => touch(field)} />
      )}
    </Field>
  );

  const textArea = (field: "description" | "usage_tips" | "ingredients", label: string, max: number, options: { hint?: string; required?: boolean; placeholder?: string; minRows?: number }) => (
    <Field label={label} required={options.required} optional={!options.required} error={errorFor(field)}
      hint={<span className={styles.hintRow}><span>{options.hint}</span><CharacterCount value={values[field]} max={max} /></span>}>
      {props => <AutoTextarea {...props} data-field={field} value={values[field]} minRows={options.minRows ?? 3} maxRows={14}
        maxLength={max} placeholder={options.placeholder} onChange={event => set(field, event.target.value)} onBlur={() => touch(field)} />}
    </Field>
  );

  // ---- Render --------------------------------------------------------------
  if (load === "loading") {
    return (
      <div className={layoutClasses.page} aria-busy="true">
        <Skeleton width={220} height={30} />
        <div className={styles.layout}>
          <div className={styles.main}>{[0, 1, 2].map(index => <div key={index} className={styles.section}><Skeleton height={140} /></div>)}</div>
          <div className={styles.aside}><div className={styles.section}><Skeleton height={260} /></div></div>
        </div>
        <span className="sr-only" role="status">Carregando produto...</span>
      </div>
    );
  }
  if (load === "missing") {
    return <div className={layoutClasses.page}><EmptyState icon={<ImageOff size={22} />} title="Produto não encontrado"
      description="Ele pode ter sido excluído. Volte para a lista e confira os filtros, inclusive os arquivados."
      action={<Button asChild><Link to={routes.adminProducts}>Voltar para produtos</Link></Button>} /></div>;
  }
  if (load === "error") {
    return <div className={layoutClasses.page}><ErrorState title="Não foi possível abrir o produto" message={loadError} onRetry={() => void fetchProduct()} /></div>;
  }

  const working = busy !== null;
  const margin = Number(values.price) > 0 && values.supplier_price.trim() && !errors.supplier_price
    ? Math.round((1 - Number(values.supplier_price) / Number(values.price)) * 100) : null;
  const mainImage = previewImages[0]?.url;

  return (
    <div className={layoutClasses.page}>
      <PageHeader
        eyebrow={<Link to={routes.adminProducts} className={styles.back} onClick={event => { if (dirty) { event.preventDefault(); void leave(); } }}>
          <ArrowLeft size={14} aria-hidden="true" /> Produtos</Link>}
        title={mode === "create" ? "Novo produto" : values.name.trim() || product?.name || "Editar produto"}
        status={mode === "edit" ? <ProductStatusBadge status={status} /> : <StatusBadge tone="neutral">Novo rascunho</StatusBadge>}
        description={mode === "create"
          ? "Preencha as seções abaixo. O produto é salvo como rascunho e só aparece na loja quando você publicar."
          : status === "published" ? "Este produto está visível na loja. Alterações salvas aparecem para as clientes imediatamente." : "Este produto não aparece na loja até ser publicado."}
        actions={mode === "edit" && product ? <>
          {status === "published" && <Button variant="outline" asChild><a href={routes.product(product.id)} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" /> Ver na loja</a></Button>}
          <Button variant="outline" onClick={() => void duplicate()} disabled={working}><Copy aria-hidden="true" /> Duplicar</Button>
        </> : undefined} />

      <nav className={styles.sectionNav} aria-label="Seções do formulário">
        {SECTIONS.map((section, index) => (
          <a key={section.id} href={`#${section.id}`} onClick={event => { event.preventDefault(); document.getElementById(section.id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
            <span aria-hidden="true">{index + 1}</span> {section.label}
          </a>
        ))}
      </nav>

      {status === "archived" && (
        <div className={styles.notice} role="status">
          <Archive size={18} aria-hidden="true" />
          <p>Produto arquivado: não aparece na loja nem na lista principal. Restaure para voltar a publicá-lo.</p>
          <Button size="sm" variant="outline" onClick={() => void changeStatus("unarchive")} disabled={working}><ArchiveRestore aria-hidden="true" /> Restaurar</Button>
        </div>
      )}
      {creationUnconfirmed && (
        <div className={`${styles.notice} ${styles.noticeWarning}`} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <p>A criação pode ter sido concluída, mas a resposta não chegou. Confira a <Link to={routes.adminProducts}>lista de produtos</Link> antes de tentar de novo, para não duplicar o cadastro.</p>
        </div>
      )}

      <form className={styles.layout} noValidate onSubmit={event => { event.preventDefault(); void (mode === "create" ? create(false) : save()); }}>
        <div className={styles.main}>
          <Section index={1} id="basico" title="Informações básicas" description="Como o produto aparece na vitrine e nas buscas.">
            <div className={styles.grid}>
              <Field label="Nome do produto" required error={errorFor("name")} className={styles.full}
                hint={<span className={styles.hintRow}><span>Use o nome comercial completo, ex.: “Batom Matte Vermelho Power”.</span><CharacterCount value={values.name} max={LIMITS.name} /></span>}>
                {props => <input {...props} data-field="name" className={inputClass} value={values.name} maxLength={LIMITS.name}
                  placeholder="Nome comercial" onChange={event => set("name", event.target.value)} onBlur={() => touch("name")} />}
              </Field>
              {textField("product_type", "Tipo de produto", { optional: true, placeholder: "Ex.: batom líquido, sérum", max: LIMITS.short, hint: "Aparece como subcategoria." })}
              {textField("volume", "Volume ou peso", { optional: true, placeholder: "Ex.: 30 ml, 4 g", max: LIMITS.volume })}
              {textField("target_audience", "Público", { optional: true, placeholder: "Ex.: feminino, unissex", max: LIMITS.short, list: "audience-options" })}
              <datalist id="audience-options"><option value="Feminino" /><option value="Masculino" /><option value="Unissex" /><option value="Infantil" /></datalist>
            </div>
          </Section>

          <Section index={2} id="marca-categorias" title="Marca e categorias" description="Organizam a navegação da loja e os filtros.">
            <div className={styles.grid}>
              <div className={styles.full}>
                <Field label="Marca" optional error={brandError}
                  hint={brands.status === "empty" ? "Nenhuma marca cadastrada ainda. Crie a primeira aqui mesmo." : <>Gerencie todas em <Link to={routes.adminBrands}>Catálogo › Marcas</Link>.</>}>
                  {props => (
                    <div className={styles.inline}>
                      <select {...props} data-field="brand_id" className={selectClass} value={values.brand_id} disabled={brands.status === "loading"}
                        onChange={event => set("brand_id", event.target.value)}>
                        <option value="">{brands.status === "loading" ? "Carregando marcas..." : "Sem marca"}</option>
                        {brands.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
                        {product?.brand && !brands.brands.some(item => item.id === product.brand?.id) && <option value={product.brand.id}>{product.brand.name}</option>}
                      </select>
                      {newBrand === null && <Button type="button" variant="outline" onClick={() => { setNewBrand(""); setBrandError(null); }}><Plus aria-hidden="true" /> Nova marca</Button>}
                    </div>
                  )}
                </Field>
                {brands.status === "error" && <ErrorState compact title="Marcas indisponíveis" message={brands.error ?? ""} onRetry={() => void brands.reload()} />}
                {newBrand !== null && (
                  <div className={styles.inlineForm}>
                    <Field label="Nome da nova marca" required>
                      {props => <input {...props} className={inputClass} value={newBrand} maxLength={100} autoFocus
                        onChange={event => setNewBrand(event.target.value)}
                        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void addBrand(); } if (event.key === "Escape") setNewBrand(null); }} />}
                    </Field>
                    <div className={styles.inlineActions}>
                      <Button type="button" onClick={() => void addBrand()}>Cadastrar marca</Button>
                      <Button type="button" variant="ghost" onClick={() => { setNewBrand(null); setBrandError(null); }}>Cancelar</Button>
                    </div>
                  </div>
                )}
              </div>
              <fieldset className={`${styles.full} ${styles.fieldset}`} aria-describedby="categories-hint" data-field="category_ids" tabIndex={-1}>
                <legend className={styles.legend}>Categorias <span className={styles.legendNote}>(obrigatória para publicar)</span></legend>
                <p id="categories-hint" className={styles.hint}>Marque uma ou mais. A principal define onde o produto aparece primeiro.</p>
                <CategoryLoadStatus state={categoryState} />
                {categoryState.status === "loading" && <Skeleton height={88} />}
                {categories.length > 0 && (
                  <div className={styles.checks}>
                    {categories.filter(item => item.active !== false || values.category_ids.includes(item.id)).map(category => {
                      const checked = values.category_ids.includes(category.id);
                      return (
                        <label key={category.id} className={`${styles.check} ${checked ? styles.checkOn : ""}`}>
                          <input type="checkbox" checked={checked} onChange={event => toggleCategory(category, event.target.checked)}
                            disabled={category.active === false && !checked} />
                          <span>{categoryLabel(category, categories)}{category.active === false && <em> (inativa)</em>}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                {inactiveSelected.length > 0 && <p className={styles.warn}><AlertTriangle size={14} aria-hidden="true" /> Categorias inativas não aparecem na loja. Escolha também uma categoria ativa.</p>}
              </fieldset>
              {values.category_ids.length > 1 && (
                <Field label="Categoria principal" hint="Usada no menu, no caminho da página e em produtos relacionados.">
                  {props => <select {...props} data-field="primary_category_id" className={selectClass} value={values.primary_category_id}
                    onChange={event => set("primary_category_id", event.target.value)}>
                    {categories.filter(item => values.category_ids.includes(item.id)).map(item => <option key={item.id} value={item.id}>{categoryLabel(item, categories)}</option>)}
                  </select>}
                </Field>
              )}
            </div>
          </Section>

          <Section index={3} id="precos" title="Preços" description="Valores em reais. Use vírgula ou ponto para centavos.">
            <div className={styles.grid}>
              {textField("price", "Preço de venda", { required: true, type: "number", prefix: "R$", step: "0.01", inputMode: "decimal", placeholder: "0,00",
                hint: Number(values.price) > 0 ? `Na loja: ${money(Number(values.price))}` : "Precisa ser maior que zero para publicar." })}
              {mode === "create" ? <>
                {textField("supplier_name", "Fornecedor", { optional: true, placeholder: "Nome do fornecedor", max: 120, hint: "Opcional. Vincula custo e prazo de reposição. Contato e e-mail do fornecedor ainda não são cadastrados pelo painel." })}
                {textField("supplier_price", "Custo de compra", { type: "number", prefix: "R$", step: "0.01", inputMode: "decimal", optional: !values.supplier_name.trim(), required: Boolean(values.supplier_name.trim()),
                  hint: margin !== null ? `Margem estimada: ${margin}%` : "Não aparece para as clientes." })}
                {textField("lead_time_days", "Prazo de reposição", { type: "number", suffix: "dias", step: "1", inputMode: "numeric", optional: true })}
              </> : (
                <p className={`${styles.hint} ${styles.full}`}>Fornecedor e custo são registrados no cadastro do produto; a edição deles ainda não está disponível no painel.</p>
              )}
            </div>
          </Section>

          <Section index={4} id="estoque" title="Estoque" description={mode === "create" ? "Quantidade disponível para venda ao salvar." : "Saldo atual, já descontadas vendas e reservas."}>
            {mode === "create" ? (
              <div className={styles.grid}>
                {textField("stock_quantity", "Quantidade inicial", { required: true, type: "number", suffix: "un.", step: "1", inputMode: "numeric",
                  hint: "Depois do cadastro, ajustes ficam registrados no histórico. Validade por lote ainda não é registrada pelo painel." })}
              </div>
            ) : product && (
              <div className={styles.stockRow}>
                <div>
                  <span className={styles.stockValue}>{product.stock_quantity}</span>
                  <span className={styles.stockUnit}> unidades</span>
                  <div><StockBadge quantity={product.stock_quantity} /></div>
                </div>
                <p className={styles.hint}>O saldo é ajustado separadamente, com motivo e histórico. Se uma venda acontecer enquanto você edita, nada é sobrescrito.</p>
                <Button type="button" variant="outline" onClick={() => setStockOpen(true)} disabled={status === "archived"}><Warehouse aria-hidden="true" /> Ajustar estoque</Button>
              </div>
            )}
          </Section>

          <Section index={5} id="fotos" title="Fotos" description="A primeira foto é a principal. Recomendado: quadrada, a partir de 1000 × 1000 px."
            aside={<span className={styles.counter}>{imageCount} {imageCount === 1 ? "foto" : "fotos"}</span>}>
            <div data-field="images" tabIndex={-1} className={styles.photoArea}>
              <ImageDropzone multiple onFiles={files => void addFiles(files)} disabled={working}
                title={mode === "create" ? "Arraste fotos ou escolha arquivos" : "Adicionar fotos"}
                hint={mode === "create" ? "JPG, PNG ou WEBP. Otimizamos antes do envio; as fotos sobem quando você salvar." : "JPG, PNG ou WEBP. Otimizamos e enviamos na hora."} />
              {imageError && <p className={styles.error} role="alert"><AlertTriangle size={14} aria-hidden="true" /> {imageError}</p>}
              {uploading.length > 0 && <p className={styles.uploading} role="status"><Loader2 className="animate-spin" size={15} aria-hidden="true" /> Enviando {uploading.length === 1 ? uploading[0] : `${uploading.length} fotos`}...</p>}
              {mode === "edit" && product && product.images.length > 0 && (
                <ul className={styles.photos}>
                  {product.images.map(image => (
                    <li key={image.id} className={styles.photo}>
                      <img src={image.url} alt={image.alt_text || product.name} loading="lazy" />
                      {image.is_primary && <span className={styles.primaryTag}><Star size={12} aria-hidden="true" /> Principal</span>}
                      <div className={styles.photoActions}>
                        {!image.is_primary && <button type="button" onClick={() => void imageAction(() => setPrimaryProductImage(product.id, image.id), "Foto principal atualizada", "Não foi possível alterar a foto principal.")} disabled={working}>
                          <Star size={14} aria-hidden="true" /> Tornar principal</button>}
                        <button type="button" className={styles.dangerText} onClick={() => void removeServerImage(image.id)} disabled={working}
                          aria-label={`Remover foto ${image.order}`}><Trash2 size={14} aria-hidden="true" /> Remover</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {mode === "create" && queue.length > 0 && (
                <ul className={styles.photos}>
                  {queue.map((item, index) => (
                    <li key={item.key} className={`${styles.photo} ${item.status === "error" ? styles.photoError : ""}`}>
                      <img src={item.url} alt="" />
                      {index === 0 && <span className={styles.primaryTag}><Star size={12} aria-hidden="true" /> Principal</span>}
                      {item.status === "uploading" && <span className={styles.photoOverlay}><Loader2 className="animate-spin" aria-hidden="true" /> Enviando</span>}
                      {item.status === "done" && <span className={styles.photoOverlay}><Check aria-hidden="true" /> Enviada</span>}
                      <div className={styles.photoMeta}>
                        <span>{item.note}</span>
                        <input className={inputClass} aria-label={`Descrição da foto ${index + 1} (texto alternativo)`} placeholder="Descrição da foto (opcional)"
                          value={item.alt} maxLength={200} onChange={event => setQueue(current => current.map(entry => entry.key === item.key ? { ...entry, alt: event.target.value } : entry))} />
                      </div>
                      <div className={styles.photoActions}>
                        {index > 0 && <button type="button" onClick={() => moveQueued(index, 0)} disabled={working}><Star size={14} aria-hidden="true" /> Principal</button>}
                        <button type="button" onClick={() => moveQueued(index, index - 1)} disabled={working || index === 0} aria-label={`Mover foto ${index + 1} para a esquerda`}><ArrowLeft size={14} aria-hidden="true" /></button>
                        <button type="button" onClick={() => moveQueued(index, index + 1)} disabled={working || index === queue.length - 1} aria-label={`Mover foto ${index + 1} para a direita`}><ArrowRight size={14} aria-hidden="true" /></button>
                        <button type="button" className={styles.dangerText} onClick={() => dropQueued(item.key)} disabled={working} aria-label={`Remover foto ${index + 1}`}><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section index={6} id="descricao" title="Descrição e ingredientes" description="Textos da página do produto. Os campos crescem conforme você escreve.">
            <div className={styles.stack}>
              {textArea("description", "Descrição", LIMITS.description, { required: true, minRows: 4, hint: "Obrigatória para publicar. Destaque benefícios e diferenciais.", placeholder: "Conte o que o produto faz e para quem é indicado." })}
              {textArea("usage_tips", "Modo de uso", LIMITS.usage_tips, { hint: "Aparece em “Como usar”.", placeholder: "Ex.: aplique sobre a pele limpa..." })}
              {textArea("ingredients", "Ingredientes e composição", LIMITS.ingredients, { hint: "Aparece em “Composição”. Copie da embalagem.", placeholder: "Ex.: Aqua, Glycerin..." })}
            </div>
          </Section>

          <Section index={7} id="tecnico" title="Informações técnicas e frete" description="Atributos exibidos na página e medidas usadas para cotar o frete.">
            <div className={styles.grid}>
              {textField("color", "Cor ou tom", { optional: true, placeholder: "Ex.: nude rosado", max: LIMITS.short })}
              {textField("fragrance", "Fragrância", { optional: true, placeholder: "Ex.: floral", max: LIMITS.short })}
              {textField("skin_type", "Tipo de pele", { optional: true, placeholder: "Ex.: todos, oleosa", max: LIMITS.short })}
              {textField("hair_type", "Tipo de cabelo", { optional: true, placeholder: "Ex.: cacheado", max: LIMITS.short })}
              {textField("spf", "Proteção solar", { optional: true, type: "number", prefix: "FPS", step: "1", inputMode: "numeric" })}
            </div>
            <div className={styles.toggles}>
              <ToggleField label="Vegano" description="Sem ingredientes de origem animal." checked={values.vegan} onChange={value => set("vegan", value)} />
              <ToggleField label="Cruelty-free" description="Não testado em animais." checked={values.cruelty_free} onChange={value => set("cruelty_free", value)} />
              <ToggleField label="Hipoalergênico" description="Formulado para peles sensíveis." checked={values.hypoallergenic} onChange={value => set("hypoallergenic", value)} />
            </div>
            <h3 className={styles.subheading}>Embalagem para envio</h3>
            <div className={styles.gridFour}>
              {textField("shipping_width", "Largura", { optional: true, type: "number", suffix: "cm", step: "0.1", inputMode: "decimal" })}
              {textField("shipping_height", "Altura", { optional: true, type: "number", suffix: "cm", step: "0.1", inputMode: "decimal" })}
              {textField("shipping_length", "Comprimento", { optional: true, type: "number", suffix: "cm", step: "0.1", inputMode: "decimal" })}
              {textField("shipping_weight", "Peso", { optional: true, type: "number", suffix: "kg", step: "0.01", inputMode: "decimal" })}
            </div>
            <p className={styles.hint}>Até 300 cm por lado e 1000 kg. Informe a embalagem já pronta para envio.</p>
          </Section>
        </div>

        <aside className={styles.aside} aria-labelledby="publicacao-title" id="publicacao">
          <div className={styles.asideCard}>
            <header className={styles.asideHeader}>
              <span className={styles.sectionIndex} aria-hidden="true">8</span>
              <h2 id="publicacao-title" className={styles.sectionTitle}>Pré-visualização e publicação</h2>
            </header>
            <div className={styles.cover}>
              {mainImage ? <img src={mainImage} alt="" /> : <span><ImageOff size={22} aria-hidden="true" /> Sem foto principal</span>}
            </div>
            <div className={styles.coverText}>
              <strong>{values.name.trim() || "Nome do produto"}</strong>
              <span>{[brandName, Number(values.price) > 0 ? money(Number(values.price)) : null].filter(Boolean).join(" · ") || "Preço não informado"}</span>
            </div>
            <Button type="button" variant="outline" className={styles.wide} onClick={() => setPreviewOpen(true)}>
              <Eye aria-hidden="true" /> Pré-visualizar como cliente
            </Button>

            <div className={styles.checklist}>
              <p className={styles.checklistTitle}>Para publicar</p>
              <ul>
                {checklist.map(item => (
                  <li key={item.key} className={item.ok ? styles.ok : styles.pending}>
                    {item.ok ? <CheckCircle2 size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                    {item.ok ? <span>{item.label}</span>
                      : <button type="button" onClick={() => focusField(item.target)}>{item.label}</button>}
                    <span className="sr-only">{item.ok ? "(concluído)" : "(pendente)"}</span>
                  </li>
                ))}
              </ul>
            </div>

            {formError && <p className={styles.error} role="alert"><AlertTriangle size={14} aria-hidden="true" /> {formError}</p>}
            <div className={styles.saveRow}><SaveStatus state={saveState} savedAt={savedAt} idleLabel={mode === "create" ? "Ainda não salvo" : "Tudo salvo"} /></div>

            {mode === "create" ? (
              <div className={styles.actions}>
                <Button type="button" className={styles.wide} onClick={() => void create(true)} disabled={working || !publishable}>
                  {busy === "publish" ? <><Loader2 className="animate-spin" aria-hidden="true" /> Publicando...</> : <><Send aria-hidden="true" /> Salvar e publicar</>}
                </Button>
                <Button type="submit" variant="outline" className={styles.wide} disabled={working}>
                  {busy === "save" ? <><Loader2 className="animate-spin" aria-hidden="true" /> Salvando...</> : "Salvar como rascunho"}
                </Button>
                {dirty && <Button type="button" variant="ghost" className={styles.wide} onClick={() => void discard()} disabled={working}>Descartar</Button>}
              </div>
            ) : product && (
              <div className={styles.actions}>
                <Button type="submit" className={styles.wide} disabled={working || !dirty}>
                  {busy === "save" ? <><Loader2 className="animate-spin" aria-hidden="true" /> Salvando...</> : "Salvar alterações"}
                </Button>
                {status === "draft" && <Button type="button" variant="outline" className={styles.wide} onClick={() => void changeStatus("publish")} disabled={working || !publishable}>
                  <Send aria-hidden="true" /> {dirty ? "Salvar e publicar" : "Publicar na loja"}</Button>}
                {status === "published" && <Button type="button" variant="outline" className={styles.wide} onClick={() => void changeStatus("unpublish")} disabled={working}>
                  <EyeOff aria-hidden="true" /> Retirar da vitrine</Button>}
                {dirty && <Button type="button" variant="ghost" className={styles.wide} onClick={() => void discard()} disabled={working}>Descartar alterações</Button>}
                {status !== "archived" && <Button type="button" variant="ghost" className={`${styles.wide} ${styles.dangerText}`} onClick={() => void changeStatus("archive")} disabled={working}>
                  <Archive aria-hidden="true" /> Arquivar produto</Button>}
              </div>
            )}
            {!publishable && <p className={styles.hint}>A publicação fica disponível quando todos os itens acima estiverem completos.</p>}
          </div>
        </aside>

        {compact && <div className={styles.mobileBar}>
          <SaveStatus state={saveState} savedAt={savedAt} idleLabel={mode === "create" ? "Ainda não salvo" : "Tudo salvo"} />
          <Button type="submit" size="sm" disabled={working || (mode === "edit" && !dirty)}>
            {busy === "save" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {mode === "create" ? "Salvar rascunho" : "Salvar"}
          </Button>
        </div>}
      </form>

      {product && <StockAdjustDialog product={stockOpen ? product : null} onClose={() => setStockOpen(false)}
        onAdjusted={(_, quantity) => setProduct(current => current ? { ...current, stock_quantity: quantity } : current)} />}
      <StorePreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} src={routes.productPreview} payload={productPreviewPayload}
        title={`Prévia: ${values.name.trim() || "novo produto"}`}
        description={dirty || mode === "create"
          ? "Mostra o que está na tela, inclusive alterações ainda não salvas. Visualizar não salva nem publica."
          : "Como as clientes veem este produto. Visualizar não altera nada."} />
    </div>
  );
}
