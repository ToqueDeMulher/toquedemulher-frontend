import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowDown, ArrowUp, Copy, Eye, ImageOff, Images, Info, Loader2, Monitor, Plus, RotateCcw, Save, Send, Smartphone, Trash2,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import {
  cleanupBannerAssets, discardBannerDraft, getBannerDraft, publishBannerDraft, saveBannerDraft, uploadBannerAsset,
} from "@/features/store-content/api/banner-service";
import {
  BANNER_IMAGE, BANNER_LIMITS, type BannerRevision, type BannerSlide, type BannerVariant, type PublicBannerSlide,
} from "@/features/store-content/types/banner";
import { formatBytes, imageTypeError, prepareImage } from "@/features/admin/lib/image-optimizer";
import { useAdminCategories } from "@/features/admin/hooks/use-admin-categories";
import {
  CharacterCount, EmptyState, ErrorState, Field, ImageDropzone, Panel, SaveStatus, Skeleton, StatusBadge, ToggleField,
  inputClass, notify, useConfirm, useUnsavedChangesWarning, type BadgeTone, type SaveState,
} from "@/features/admin/ui";
import styles from "./BannerEditor.module.css";

type Slide = BannerSlide & { uid: string };
type SlideField = "title" | "subtitle" | "button_label" | "destination" | "alt_text" | "desktop_image_url";
type SlideErrors = Partial<Record<SlideField, string>>;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const COMPARED: (keyof BannerSlide)[] = ["title", "subtitle", "button_label", "destination", "alt_text", "desktop_image_url", "mobile_image_url", "active"];
const snapshot = (slides: Slide[]) => JSON.stringify(slides.map(slide => [...COMPARED.map(key => slide[key] ?? null), slide.banner_key]));
const fromRevision = (revision: BannerRevision): Slide[] => [...(Array.isArray(revision?.slides) ? revision.slides : [])]
  .sort((a, b) => a.sort_order - b.sort_order)
  .map(slide => ({ ...slide, uid: slide.banner_key }));

export function destinationError(value: string) {
  const destination = value.trim();
  if (!destination) return "Informe para onde o botão leva.";
  if (!destination.startsWith("/") || destination.startsWith("//") || destination.includes("\\") || /^\/[a-z]+:/i.test(destination) || [...destination].some(character => character.charCodeAt(0) < 32)) {
    return "Use um caminho interno da loja iniciado por /, como /categoria/skincare.";
  }
  if (destination.length > BANNER_LIMITS.destination) return `Use até ${BANNER_LIMITS.destination} caracteres.`;
  return undefined;
}

export function validateSlide(slide: BannerSlide): SlideErrors {
  const errors: SlideErrors = {};
  if (!slide.title.trim()) errors.title = "Informe o título.";
  else if (slide.title.trim().length > BANNER_LIMITS.title) errors.title = `Use até ${BANNER_LIMITS.title} caracteres.`;
  if ((slide.subtitle ?? "").trim().length > BANNER_LIMITS.subtitle) errors.subtitle = `Use até ${BANNER_LIMITS.subtitle} caracteres.`;
  if (!slide.button_label.trim()) errors.button_label = "Informe o texto do botão.";
  else if (slide.button_label.trim().length > BANNER_LIMITS.button) errors.button_label = `Use até ${BANNER_LIMITS.button} caracteres.`;
  errors.destination = destinationError(slide.destination);
  if (!slide.alt_text.trim()) errors.alt_text = "Descreva a imagem para quem usa leitor de tela.";
  if (!slide.desktop_image_url) errors.desktop_image_url = "Envie a imagem para computador.";
  return Object.fromEntries(Object.entries(errors).filter(([, value]) => value)) as SlideErrors;
}

/** Draft slides as the storefront receives them, for the live preview. */
export const toPreviewSlides = (slides: Slide[]): PublicBannerSlide[] => slides
  .filter(slide => slide.active && slide.desktop_image_url)
  .map((slide, index) => ({
    id: slide.uid, title: slide.title.trim() || "Título do banner", subtitle: slide.subtitle?.trim() || null,
    button_label: slide.button_label.trim() || "Ver mais", destination: slide.destination.trim() || "/",
    alt_text: slide.alt_text.trim() || slide.title.trim(), desktop_image_url: slide.desktop_image_url,
    mobile_image_url: slide.mobile_image_url || null, sort_order: index + 1,
  }));

const newSlide = (): Slide => ({
  uid: crypto.randomUUID(), banner_key: null, title: "", subtitle: "", button_label: "Conferir", destination: "/",
  alt_text: "", desktop_image_url: "", mobile_image_url: null, active: true, sort_order: 0,
});

const date = (value: string | null | undefined) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : null;

export function BannerEditor({ onWorkingChange, onDirtyChange, onOpenPreview }: {
  onWorkingChange?: (slides: PublicBannerSlide[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onOpenPreview?: () => void;
}) {
  const confirm = useConfirm();
  const categories = useAdminCategories();
  const [revision, setRevision] = useState<BannerRevision | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [slides, setSlides] = useState<Slide[]>([]);
  const [baseline, setBaseline] = useState("[]");
  const [selected, setSelected] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, SlideErrors>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "save" | "publish" | "discard" | "cleanup" | BannerVariant>(null);
  const [uploadError, setUploadError] = useState<Partial<Record<BannerVariant, string>>>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const lock = useRef(false);

  const adopt = useCallback((next: BannerRevision, keepSelection?: number) => {
    const items = fromRevision(next);
    setRevision(next);
    setSlides(items);
    setBaseline(snapshot(items));
    setErrors({});
    setSelected(items[Math.min(keepSelection ?? 0, items.length - 1)]?.uid ?? null);
  }, []);

  const fetchDraft = useCallback(async () => {
    setLoad("loading");
    try {
      adopt(await getBannerDraft());
      setLoad("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar o carrossel.");
      setLoad("error");
    }
  }, [adopt]);
  useEffect(() => { void fetchDraft(); }, [fetchDraft]);

  const dirty = load === "ready" && snapshot(slides) !== baseline;
  useUnsavedChangesWarning(dirty);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { setSaveState(previous => previous === "saving" ? previous : dirty ? "dirty" : previous === "dirty" ? "idle" : previous); }, [dirty]);
  const previewSlides = useMemo(() => toPreviewSlides(slides), [slides]);
  useEffect(() => { if (load === "ready") onWorkingChange?.(previewSlides); }, [previewSlides, load, onWorkingChange]);

  const published = useMemo(() => new Map((revision?.published?.slides ?? []).map(slide => [slide.banner_key, slide])), [revision]);
  const removedFromPublished = (revision?.published?.slides ?? []).filter(slide => !slides.some(item => item.banner_key === slide.banner_key));
  const current = slides.find(slide => slide.uid === selected) ?? null;
  const currentIndex = current ? slides.indexOf(current) : -1;
  const currentErrors = current ? errors[current.uid] ?? {} : {};
  const activeCount = slides.filter(slide => slide.active).length;
  const canPublish = !dirty && Boolean(revision?.has_unpublished_changes) && activeCount > 0 && busy === null;

  const status = (slide: Slide, index: number): { label: string; tone: BadgeTone } => {
    const live = slide.banner_key ? published.get(slide.banner_key) : undefined;
    if (!live) return { label: "Novo", tone: "brand" };
    const changed = COMPARED.some(key => (slide[key] ?? null) !== (live[key] ?? null)) || live.sort_order !== index + 1;
    return changed ? { label: "Alterado", tone: "warning" } : { label: "Publicado", tone: "success" };
  };

  const patch = (uid: string, values: Partial<Slide>) => {
    setSlides(list => list.map(slide => slide.uid === uid ? { ...slide, ...values } : slide));
    setErrors(map => {
      if (!map[uid]) return map;
      const next = { ...map[uid] };
      for (const key of Object.keys(values)) delete next[key as SlideField];
      return { ...map, [uid]: next };
    });
    setFormError(null);
  };

  const add = () => {
    if (slides.length >= BANNER_LIMITS.slides) return;
    const slide = newSlide();
    setSlides(list => [...list, slide]);
    setSelected(slide.uid);
  };

  const duplicate = (slide: Slide) => {
    if (slides.length >= BANNER_LIMITS.slides) return;
    const copy = { ...slide, uid: crypto.randomUUID(), banner_key: null, title: `${slide.title} (cópia)`.slice(0, BANNER_LIMITS.title) };
    setSlides(list => { const next = [...list]; next.splice(list.indexOf(slide) + 1, 0, copy); return next; });
    setSelected(copy.uid);
  };

  const remove = async (slide: Slide) => {
    const live = slide.banner_key && published.has(slide.banner_key);
    if (!await confirm({ title: "Remover este banner do rascunho?", tone: "danger", confirmLabel: "Remover banner",
      description: live ? "Ele continua na loja até você publicar o carrossel. Para escondê-lo sem perder o conteúdo, desative-o."
        : "As informações deste banner serão perdidas ao salvar." })) return;
    const index = slides.indexOf(slide);
    setSlides(list => list.filter(item => item.uid !== slide.uid));
    setSelected(slides[index + 1]?.uid ?? slides[index - 1]?.uid ?? null);
  };

  const move = (index: number, offset: -1 | 1) => setSlides(list => {
    const target = index + offset;
    if (target < 0 || target >= list.length) return list;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  const upload = async (variant: BannerVariant, files: File[]) => {
    const file = files[0];
    if (!current || !file || busy) return;
    const uid = current.uid;
    const typeError = imageTypeError(file);
    if (typeError) { setUploadError(map => ({ ...map, [variant]: typeError })); return; }
    setUploadError(map => ({ ...map, [variant]: undefined }));
    setBusy(variant);
    try {
      const prepared = await prepareImage(file, { maxWidth: BANNER_IMAGE[variant].maxWidth, quality: 0.88 });
      if (prepared.width && prepared.width < BANNER_IMAGE[variant].minWidth) {
        throw new Error(`A imagem tem ${prepared.width} px de largura; o mínimo para ${variant === "desktop" ? "computador" : "celular"} é ${BANNER_IMAGE[variant].minWidth} px.`);
      }
      if (prepared.file.size > MAX_UPLOAD_BYTES) throw new Error(`A imagem ficou com ${formatBytes(prepared.file.size)}; o limite é 5 MB. Escolha uma imagem menor.`);
      // The file goes to storage now, but the store only changes after saving and publishing.
      const asset = await uploadBannerAsset(prepared.file, variant);
      patch(uid, variant === "desktop" ? { desktop_image_url: asset.url } : { mobile_image_url: asset.url });
      notify.success(variant === "desktop" ? "Imagem para computador enviada" : "Imagem para celular enviada",
        `${asset.width} × ${asset.height} px · ${formatBytes(asset.size_bytes)}. Salve o rascunho para manter.`);
    } catch (error) {
      setUploadError(map => ({ ...map, [variant]: error instanceof Error ? error.message : "Não foi possível enviar a imagem." }));
    } finally {
      setBusy(null);
    }
  };

  const save = async (): Promise<boolean> => {
    if (lock.current) return false;
    const found: Record<string, SlideErrors> = {};
    for (const slide of slides) {
      const result = validateSlide(slide);
      if (Object.keys(result).length) found[slide.uid] = result;
    }
    setErrors(found);
    const firstInvalid = slides.find(slide => found[slide.uid]);
    if (firstInvalid) {
      setSelected(firstInvalid.uid);
      setFormError(`Revise o banner ${slides.indexOf(firstInvalid) + 1}: há campos obrigatórios ou inválidos.`);
      return false;
    }
    lock.current = true; setBusy("save"); setSaveState("saving"); setFormError(null);
    try {
      adopt(await saveBannerDraft(slides), currentIndex);
      setSaveState("saved"); setSavedAt(new Date());
      notify.success("Rascunho do carrossel salvo", "A loja ainda não foi alterada.");
      return true;
    } catch (error) {
      setSaveState("error");
      setFormError(notify.error(error, "Não foi possível salvar o rascunho."));
      return false;
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const publish = async () => {
    if (lock.current || !canPublish) return;
    if (!await confirm({ title: "Publicar o carrossel?", confirmLabel: "Publicar na loja",
      description: `As clientes passam a ver ${activeCount === 1 ? "1 banner" : `${activeCount} banners`} na página inicial.${removedFromPublished.length ? ` ${removedFromPublished.length} banner(s) publicado(s) sairão da loja.` : ""}` })) return;
    lock.current = true; setBusy("publish");
    try {
      adopt(await publishBannerDraft(), currentIndex);
      notify.success("Carrossel publicado", "A página inicial já mostra os novos banners.");
    } catch (error) {
      setFormError(notify.error(error, "Não foi possível publicar o carrossel."));
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const discard = async () => {
    if (lock.current) return;
    if (!await confirm({ title: "Descartar alterações do carrossel?", tone: "danger", confirmLabel: "Descartar alterações",
      description: revision?.published ? "O rascunho volta a ser igual ao carrossel publicado na loja." : "O rascunho fica vazio, e a loja continua com os destaques padrão." })) return;
    lock.current = true; setBusy("discard");
    try {
      adopt(await discardBannerDraft());
      setSaveState("idle");
      notify.success("Alterações descartadas");
    } catch (error) {
      notify.error(error, "Não foi possível descartar as alterações.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const cleanup = async () => {
    if (lock.current) return;
    if (!await confirm({ title: "Liberar imagens sem uso?", confirmLabel: "Liberar espaço",
      description: "Remove do armazenamento imagens enviadas há mais de uma hora que não estão no rascunho, no carrossel publicado nem no histórico." })) return;
    lock.current = true; setBusy("cleanup");
    try {
      const result = await cleanupBannerAssets();
      notify.success(result.deleted ? `${result.deleted} imagem(ns) removida(s)` : "Nenhuma imagem sem uso", `${result.kept_in_use} em uso foram mantidas.`);
    } catch (error) {
      notify.error(error, "Não foi possível liberar o espaço.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  if (load === "loading") return <Panel><Skeleton height={28} width={240} /><div className={styles.loadingGrid}><Skeleton height={320} /><Skeleton height={320} /></div></Panel>;
  if (load === "error") return <Panel><ErrorState title="Não foi possível carregar o carrossel" message={loadError} onRetry={() => void fetchDraft()} /></Panel>;

  const working = busy !== null;
  const destinations = ["/", "/busca", "/ajuda", "/sobre", "/carrinho", ...categories.categories
    .filter(category => category.active !== false && category.slug).map(category => `/categoria/${category.slug}`)];

  return (
    <div className={styles.editor}>
      {!revision?.published && (
        <p className={styles.info} role="note"><Info size={16} aria-hidden="true" />
          A loja exibe os destaques padrão (Perfumes e Skincare) até o primeiro carrossel ser publicado.</p>
      )}
      <div className={styles.bar}>
        <div className={styles.barStatus}>
          <SaveStatus state={saveState} savedAt={savedAt} idleLabel="Rascunho salvo" />
          {!dirty && revision?.has_unpublished_changes && <StatusBadge tone="warning">Rascunho com mudanças não publicadas</StatusBadge>}
          {!dirty && revision && !revision.has_unpublished_changes && revision.published && <StatusBadge tone="success">Igual ao publicado</StatusBadge>}
          {revision?.published?.published_at && <span className={styles.muted}>Publicado em {date(revision.published.published_at)}</span>}
        </div>
        <div className={styles.barActions}>
          <Button variant="ghost" onClick={() => void discard()} disabled={working || (!dirty && !revision?.has_unpublished_changes)}><RotateCcw aria-hidden="true" /> Descartar</Button>
          {onOpenPreview && <Button variant="outline" onClick={onOpenPreview}><Eye aria-hidden="true" /> Ver prévia</Button>}
          <Button variant="outline" onClick={() => void save()} disabled={working || !dirty}>
            {busy === "save" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />} Salvar rascunho</Button>
          <Button onClick={() => void publish()} disabled={!canPublish}
            title={dirty ? "Salve o rascunho antes de publicar." : activeCount === 0 ? "Ative ao menos um banner." : undefined}>
            {busy === "publish" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />} Publicar carrossel</Button>
        </div>
      </div>
      {dirty && <p className={styles.hint}>Salve o rascunho para poder publicar. Nada muda na loja enquanto você edita.</p>}
      {formError && <p className={styles.error} role="alert"><AlertTriangle size={15} aria-hidden="true" /> {formError}</p>}
      {removedFromPublished.length > 0 && (
        <p className={styles.warn}><AlertTriangle size={15} aria-hidden="true" />
          {removedFromPublished.length === 1 ? "1 banner publicado foi removido do rascunho e sairá" : `${removedFromPublished.length} banners publicados foram removidos do rascunho e sairão`} da loja ao publicar: {removedFromPublished.map(item => item.title).join(", ")}.</p>
      )}

      <div className={styles.layout}>
        <Panel title={`Banners (${slides.length}/${BANNER_LIMITS.slides})`} description="A ordem da lista é a ordem do carrossel." padded={false}
          actions={<Button size="sm" variant="outline" onClick={add} disabled={slides.length >= BANNER_LIMITS.slides}><Plus aria-hidden="true" /> Adicionar</Button>}>
          {slides.length === 0 ? (
            <div className={styles.state}><EmptyState icon={<Images size={22} />} title="Nenhum banner no rascunho"
              description="Adicione um banner com imagem, título e botão. Ele só aparece na loja depois de publicado."
              action={<Button onClick={add}><Plus aria-hidden="true" /> Adicionar primeiro banner</Button>} /></div>
          ) : (
            <ol className={styles.list}>
              {slides.map((slide, index) => {
                const badge = status(slide, index);
                const invalid = Boolean(errors[slide.uid] && Object.keys(errors[slide.uid]).length);
                return (
                  <li key={slide.uid} className={`${styles.item} ${slide.uid === selected ? styles.itemSelected : ""} ${invalid ? styles.itemInvalid : ""}`}>
                    <button type="button" className={styles.itemMain} onClick={() => setSelected(slide.uid)} aria-current={slide.uid === selected ? "true" : undefined}
                      aria-label={`Editar banner ${index + 1}: ${slide.title || "sem título"}`}>
                      <span className={styles.thumb}>
                        {slide.desktop_image_url ? <img src={slide.desktop_image_url} alt="" loading="lazy" /> : <ImageOff size={18} aria-hidden="true" />}
                        <span className={styles.position}>{index + 1}</span>
                      </span>
                      <span className={styles.itemText}>
                        <strong>{slide.title || "Sem título"}</strong>
                        <span className={styles.badges}>
                          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                          {!slide.active && <StatusBadge tone="neutral" dot={false}>Inativo</StatusBadge>}
                          {invalid && <StatusBadge tone="danger" dot={false}>Revisar</StatusBadge>}
                        </span>
                      </span>
                    </button>
                    <span className={styles.order}>
                      <button type="button" onClick={() => move(index, -1)} disabled={index === 0 || working} aria-label={`Mover banner ${index + 1} para cima`}><ArrowUp size={15} /></button>
                      <button type="button" onClick={() => move(index, 1)} disabled={index === slides.length - 1 || working} aria-label={`Mover banner ${index + 1} para baixo`}><ArrowDown size={15} /></button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className={styles.listFoot}>
            <Button size="sm" variant="ghost" onClick={() => void cleanup()} disabled={working}>
              {busy === "cleanup" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Liberar imagens sem uso
            </Button>
          </div>
        </Panel>

        {current ? (
          <Panel title={`Banner ${currentIndex + 1}`} description={current.title || "Novo banner"}
            actions={<>
              <Button size="sm" variant="ghost" onClick={() => duplicate(current)} disabled={slides.length >= BANNER_LIMITS.slides || working}><Copy aria-hidden="true" /> Duplicar</Button>
              <Button size="sm" variant="ghost" className={styles.danger} onClick={() => void remove(current)} disabled={working}><Trash2 aria-hidden="true" /> Remover</Button>
            </>}>
            <div className={styles.form}>
              <div className={styles.images}>
                <div className={styles.imageSlot}>
                  <h3><Monitor size={15} aria-hidden="true" /> Computador <span className={styles.required}>obrigatória</span></h3>
                  {current.desktop_image_url ? (
                    <figure className={`${styles.figure} ${styles.figureDesktop}`}>
                      <img src={current.desktop_image_url} alt={current.alt_text || ""} />
                      {busy === "desktop" && <span className={styles.figureBusy}><Loader2 className="animate-spin" aria-hidden="true" /> Enviando...</span>}
                    </figure>
                  ) : null}
                  <ImageDropzone compact={Boolean(current.desktop_image_url)} disabled={working} onFiles={files => void upload("desktop", files)}
                    title={busy === "desktop" ? "Enviando imagem..." : current.desktop_image_url ? "Substituir imagem para computador" : "Imagem para computador"}
                    hint={`Recomendado ${BANNER_IMAGE.desktop.recommended}; mínimo ${BANNER_IMAGE.desktop.minWidth} px de largura. Otimizamos antes do envio.`} />
                  {(uploadError.desktop || currentErrors.desktop_image_url) && <p className={styles.error} role="alert"><AlertTriangle size={14} aria-hidden="true" /> {uploadError.desktop ?? currentErrors.desktop_image_url}</p>}
                </div>
                <div className={styles.imageSlot}>
                  <h3><Smartphone size={15} aria-hidden="true" /> Celular <span className={styles.optional}>opcional</span></h3>
                  {current.mobile_image_url ? (
                    <figure className={`${styles.figure} ${styles.figureMobile}`}>
                      <img src={current.mobile_image_url} alt="" />
                      {busy === "mobile" && <span className={styles.figureBusy}><Loader2 className="animate-spin" aria-hidden="true" /> Enviando...</span>}
                    </figure>
                  ) : <p className={styles.hint}>Sem imagem própria, o celular usa a de computador, recortada ao centro.</p>}
                  <ImageDropzone compact disabled={working} onFiles={files => void upload("mobile", files)}
                    title={busy === "mobile" ? "Enviando imagem..." : current.mobile_image_url ? "Substituir imagem para celular" : "Imagem para celular"}
                    hint={`Recomendado ${BANNER_IMAGE.mobile.recommended}; mínimo ${BANNER_IMAGE.mobile.minWidth} px.`} />
                  {current.mobile_image_url && <Button size="sm" variant="ghost" onClick={() => patch(current.uid, { mobile_image_url: null })} disabled={working}>Usar a imagem de computador no celular</Button>}
                  {uploadError.mobile && <p className={styles.error} role="alert"><AlertTriangle size={14} aria-hidden="true" /> {uploadError.mobile}</p>}
                </div>
              </div>

              <div className={styles.fields}>
                <Field label="Título" required error={currentErrors.title} className={styles.full}
                  hint={<span className={styles.hintRow}><span>Aparece em destaque abaixo da imagem.</span><CharacterCount value={current.title} max={BANNER_LIMITS.title} /></span>}>
                  {props => <input {...props} className={inputClass} value={current.title} maxLength={BANNER_LIMITS.title} placeholder="Ex.: Seu ritual de cuidado"
                    onChange={event => patch(current.uid, { title: event.target.value })} />}
                </Field>
                <Field label="Subtítulo" optional error={currentErrors.subtitle} className={styles.full}
                  hint={<span className={styles.hintRow}><span>Uma frase curta de apoio.</span><CharacterCount value={current.subtitle ?? ""} max={BANNER_LIMITS.subtitle} /></span>}>
                  {props => <input {...props} className={inputClass} value={current.subtitle ?? ""} maxLength={BANNER_LIMITS.subtitle} placeholder="Ex.: Texturas e cuidados para um momento só seu."
                    onChange={event => patch(current.uid, { subtitle: event.target.value })} />}
                </Field>
                <Field label="Texto do botão" required error={currentErrors.button_label}
                  hint={<CharacterCount value={current.button_label} max={BANNER_LIMITS.button} />}>
                  {props => <input {...props} className={inputClass} value={current.button_label} maxLength={BANNER_LIMITS.button} placeholder="Ex.: Descobrir skincare"
                    onChange={event => patch(current.uid, { button_label: event.target.value })} />}
                </Field>
                <Field label="Destino do botão" required error={currentErrors.destination} hint="Página da loja, ex.: /categoria/skincare.">
                  {props => <input {...props} className={inputClass} value={current.destination} list="banner-destinations" maxLength={BANNER_LIMITS.destination}
                    onChange={event => patch(current.uid, { destination: event.target.value })}
                    onBlur={() => setErrors(map => ({ ...map, [current.uid]: { ...map[current.uid], destination: destinationError(current.destination) } }))} />}
                </Field>
                <datalist id="banner-destinations">{destinations.map(item => <option key={item} value={item} />)}</datalist>
                <Field label="Descrição da imagem (texto alternativo)" required error={currentErrors.alt_text} className={styles.full}
                  hint={<span className={styles.hintRow}><span>Lida por leitores de tela. Descreva o que aparece na imagem.</span><CharacterCount value={current.alt_text} max={BANNER_LIMITS.alt} /></span>}>
                  {props => <input {...props} className={inputClass} value={current.alt_text} maxLength={BANNER_LIMITS.alt} placeholder="Ex.: Frascos de sérum sobre pétalas rosadas"
                    onChange={event => patch(current.uid, { alt_text: event.target.value })} />}
                </Field>
                <div className={styles.full}>
                  <ToggleField label="Ativo no carrossel" checked={current.active} onChange={active => patch(current.uid, { active })}
                    description="Desative para guardar o banner sem exibi-lo na loja (fica arquivado no rascunho)." />
                </div>
              </div>

              <div className={styles.caption} aria-label="Como o texto aparece na loja">
                <span className={styles.captionLabel}>Texto na loja</span>
                <strong>{current.title || "Título do banner"}</strong>
                {current.subtitle && <span>{current.subtitle}</span>}
                <span className={styles.captionAction}>{current.button_label || "Texto do botão"} ↗</span>
              </div>
            </div>
          </Panel>
        ) : slides.length > 0 ? (
          <Panel><p className={styles.hint}>Selecione um banner na lista para editar.</p></Panel>
        ) : null}
      </div>
    </div>
  );
}
