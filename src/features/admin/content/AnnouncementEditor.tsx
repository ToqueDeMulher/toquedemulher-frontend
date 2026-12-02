import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Megaphone, Monitor, Plus, RotateCcw, Save, Send, Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { AnnouncementBar } from "@/features/store-content/components/AnnouncementBar";
import type { AnnouncementMessage, PublicAnnouncementMessage } from "@/features/store-content/types/announcement";
import {
  discardAnnouncementDraft, getAnnouncementDraft, publishAnnouncementDraft, saveAnnouncementDraft,
} from "@/features/store-content/api/announcement-service";
import {
  CharacterCount, EmptyState, ErrorState, Field, Panel, SaveStatus, SegmentedControl, SkeletonRows, ToggleField,
  inputClass, notify, useConfirm, useUnsavedChangesWarning, type SaveState,
} from "@/features/admin/ui";
import { destinationError } from "./BannerEditor";
import styles from "./AnnouncementEditor.module.css";

const MAX_MESSAGES = 20;
const MAX_TEXT = 160;
const normalize = (messages: AnnouncementMessage[]) => messages.map((message, index) => ({ ...message, sort_order: index + 1 }));
const snapshot = (messages: AnnouncementMessage[]) => JSON.stringify(messages.map(({ text, destination, active }) => [text, destination, active]));

type MessageErrors = Partial<Record<"text" | "destination", string>>;
function validate(message: AnnouncementMessage): MessageErrors {
  const errors: MessageErrors = {};
  if (!message.text.trim()) errors.text = "Preencha o texto da mensagem.";
  else if (message.text.trim().length > MAX_TEXT) errors.text = `Use até ${MAX_TEXT} caracteres.`;
  const destination = destinationError(message.destination);
  if (destination) errors.destination = destination;
  return errors;
}

export function AnnouncementEditor({ onWorkingChange, onDirtyChange }: {
  onWorkingChange?: (messages: PublicAnnouncementMessage[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const confirm = useConfirm();
  const [messages, setMessages] = useState<AnnouncementMessage[]>([]);
  const [baseline, setBaseline] = useState("[]");
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<"save" | "publish" | "discard" | null>(null);
  const [errors, setErrors] = useState<Record<string, MessageErrors>>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const lock = useRef(false);

  const adopt = (next: AnnouncementMessage[]) => {
    const items = normalize(next);
    setMessages(items);
    setBaseline(snapshot(items));
    setErrors({});
  };

  const fetchDraft = useCallback(async () => {
    setLoad("loading");
    try {
      const draft = await getAnnouncementDraft();
      const items = normalize(draft.messages);
      setMessages(items);
      setBaseline(snapshot(items));
      setLoad("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar a faixa de avisos.");
      setLoad("error");
    }
  }, []);
  useEffect(() => { void fetchDraft(); }, [fetchDraft]);

  const dirty = load === "ready" && snapshot(messages) !== baseline;
  useUnsavedChangesWarning(dirty);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { setSaveState(previous => previous === "saving" ? previous : dirty ? "dirty" : previous === "dirty" ? "idle" : previous); }, [dirty]);

  const activePreview = useMemo(
    () => messages.filter(message => message.active && message.text.trim()).map(({ active: _, ...message }) => ({ ...message, text: message.text.trim() })),
    [messages],
  );
  useEffect(() => { if (load === "ready") onWorkingChange?.(activePreview); }, [activePreview, load, onWorkingChange]);

  const update = (id: string, values: Partial<AnnouncementMessage>) => {
    setMessages(current => current.map(message => message.id === id ? { ...message, ...values } : message));
    setErrors(map => map[id] ? { ...map, [id]: { ...map[id], ...Object.fromEntries(Object.keys(values).map(key => [key, undefined])) } } : map);
  };
  const add = () => setMessages(current => current.length >= MAX_MESSAGES ? current : normalize([...current,
    { id: `draft-${crypto.randomUUID()}`, text: "", destination: "/", active: true, sort_order: current.length + 1 }]));
  const remove = (id: string) => setMessages(current => normalize(current.filter(message => message.id !== id)));
  const move = (index: number, offset: -1 | 1) => setMessages(current => {
    const target = index + offset;
    if (target < 0 || target >= current.length) return current;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    return normalize(next);
  });

  const save = async () => {
    if (lock.current) return;
    const found: Record<string, MessageErrors> = {};
    for (const message of messages) {
      const result = validate(message);
      if (Object.keys(result).length) found[message.id] = result;
    }
    setErrors(found);
    if (Object.keys(found).length) { notify.warning("Revise as mensagens destacadas", "Nada foi salvo."); return; }
    lock.current = true; setBusy("save"); setSaveState("saving");
    try {
      const draft = await saveAnnouncementDraft(messages);
      adopt(draft.messages);
      setSaveState("saved"); setSavedAt(new Date());
      notify.success("Rascunho salvo. A loja ainda não foi alterada.");
    } catch (error) {
      setSaveState("error");
      notify.error(error, "Não foi possível salvar o rascunho.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const publish = async () => {
    if (lock.current || dirty) return;
    lock.current = true; setBusy("publish");
    try {
      await publishAnnouncementDraft();
      adopt((await getAnnouncementDraft()).messages);
      notify.success("Faixa de avisos publicada na loja.");
    } catch (error) {
      notify.error(error, "Não foi possível publicar a faixa de avisos.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  const discard = async () => {
    if (lock.current) return;
    if (!await confirm({ title: "Descartar alterações pendentes?", tone: "danger", confirmLabel: "Descartar alterações",
      description: "O rascunho volta a ser igual à faixa publicada na loja. Esta ação não pode ser desfeita." })) return;
    lock.current = true; setBusy("discard");
    try {
      adopt((await discardAnnouncementDraft()).messages);
      setSaveState("idle");
      notify.success("Alterações pendentes descartadas.");
    } catch (error) {
      notify.error(error, "Não foi possível descartar as alterações.");
    } finally {
      lock.current = false; setBusy(null);
    }
  };

  if (load === "loading") return <Panel><SkeletonRows rows={3} label="Carregando faixa de avisos..." /></Panel>;
  if (load === "error") return <Panel><ErrorState title="Não foi possível carregar a faixa de avisos" message={loadError} onRetry={() => void fetchDraft()} /></Panel>;

  return (
    <div className={styles.editor}>
      <div className={styles.bar}>
        <SaveStatus state={saveState} savedAt={savedAt} idleLabel="Rascunho salvo" />
        <div className={styles.barActions}>
          <Button variant="ghost" onClick={() => void discard()} disabled={busy !== null} isLoading={busy === "discard"}><RotateCcw aria-hidden="true" /> Descartar pendências</Button>
          <Button variant="outline" onClick={() => void save()} disabled={busy !== null || !dirty} isLoading={busy === "save"}><Save aria-hidden="true" /> Salvar rascunho</Button>
          <Button onClick={() => void publish()} disabled={busy !== null || dirty} isLoading={busy === "publish"}
            title={dirty ? "Salve o rascunho antes de publicar." : undefined}><Send aria-hidden="true" /> Publicar na loja</Button>
        </div>
      </div>
      {dirty && <p className={styles.hint}>Salve o rascunho para poder publicar. Nada muda na loja enquanto você edita.</p>}

      <Panel title="Faixa de avisos" description={`Mensagens que passam no topo da loja. Até ${MAX_MESSAGES}, com ${MAX_TEXT} caracteres cada.`}
        actions={<Button variant="outline" size="sm" onClick={add} disabled={messages.length >= MAX_MESSAGES}><Plus aria-hidden="true" /> Adicionar mensagem</Button>}>
        {messages.length === 0 ? (
          <EmptyState icon={<Megaphone size={22} />} title="Nenhuma mensagem no rascunho"
            description="Ao publicar assim, a faixa fica oculta na loja." />
        ) : (
          <ol className={styles.list}>
            {messages.map((message, index) => {
              const messageErrors = errors[message.id] ?? {};
              return (
                <li key={message.id} className={`${styles.card} ${!message.active ? styles.inactive : ""}`}>
                  <div className={styles.order}>
                    <strong aria-hidden="true">{index + 1}</strong>
                    <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Mover mensagem ${index + 1} para cima`}><ArrowUp size={15} /></button>
                    <button type="button" onClick={() => move(index, 1)} disabled={index === messages.length - 1} aria-label={`Mover mensagem ${index + 1} para baixo`}><ArrowDown size={15} /></button>
                  </div>
                  <div className={styles.fields}>
                    <Field label={`Mensagem ${index + 1}`} error={messageErrors.text} hint={<CharacterCount value={message.text} max={MAX_TEXT} />}>
                      {props => <input {...props} className={inputClass} value={message.text} maxLength={MAX_TEXT} placeholder="Ex.: Frete grátis acima de R$ 199"
                        onChange={event => update(message.id, { text: event.target.value })} />}
                    </Field>
                    <Field label={`Destino da mensagem ${index + 1}`} error={messageErrors.destination} hint="Caminho da loja iniciado por /.">
                      {props => <input {...props} className={inputClass} value={message.destination} placeholder="/carrinho"
                        onChange={event => update(message.id, { destination: event.target.value })} />}
                    </Field>
                  </div>
                  <div className={styles.actions}>
                    <ToggleField label={message.active ? "Ativa" : "Inativa"} checked={message.active} onChange={active => update(message.id, { active })} />
                    <Button size="icon" variant="ghost" className={styles.danger} onClick={() => remove(message.id)} aria-label={`Remover mensagem ${index + 1}`}><Trash2 size={17} /></Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>

      <Panel title="Pré-visualização" description="Usa o mesmo componente da loja e mostra o que está preenchido agora, mesmo antes de salvar."
        actions={<SegmentedControl label="Tamanho da pré-visualização" size="sm" value={device} onChange={setDevice} options={[
          { value: "desktop", label: <><Monitor size={14} aria-hidden="true" /> Computador</> },
          { value: "mobile", label: <><Smartphone size={14} aria-hidden="true" /> Celular</> },
        ]} />}>
        <div className={`${styles.preview} ${device === "mobile" ? styles.previewMobile : ""}`}>
          {activePreview.length > 0 ? <AnnouncementBar messages={activePreview} preview />
            : <p className={styles.hidden}><AlertTriangle size={15} aria-hidden="true" /> A faixa ficará oculta porque não há mensagens ativas.</p>}
        </div>
      </Panel>
    </div>
  );
}
