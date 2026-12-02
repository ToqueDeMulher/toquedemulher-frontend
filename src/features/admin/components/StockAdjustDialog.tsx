import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, History, Loader2, SlidersHorizontal } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { ApiError } from "@/shared/api/api-client";
import { adjustProductStock, getStockMovements } from "@/features/admin/api/product-service";
import type { StockMovement } from "@/features/admin/types/product";
import { AdminDialog, ErrorState, Field, SegmentedControl, SkeletonRows, inputClass, notify, selectClass } from "@/features/admin/ui";
import styles from "./StockAdjustDialog.module.css";

type Mode = "add" | "remove" | "set";
const REASONS = ["Entrada de mercadoria", "Contagem de inventário", "Avaria ou perda", "Devolução ao fornecedor", "Correção de lançamento", "Outro motivo"];
const MOVEMENT_LABEL: Record<string, string> = { IN: "Entrada", OUT: "Saída", ADJUSTMENT: "Ajuste", RETURN: "Devolução" };

const dateTime = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));

export type StockTarget = { id: string; name: string; stock_quantity: number };

/**
 * Stock adjustment with optimistic concurrency: the balance shown is sent as
 * expected_quantity, so a sale made meanwhile is never overwritten. Success is
 * only shown with the balance the API confirmed.
 */
export function StockAdjustDialog({ product, onClose, onAdjusted }: {
  product: StockTarget | null;
  onClose: () => void;
  onAdjusted: (productId: string, quantity: number) => void;
}) {
  const [current, setCurrent] = useState(0);
  const [mode, setMode] = useState<Mode>("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<{ status: "loading" | "ready" | "error"; items: StockMovement[]; error?: string }>({ status: "loading", items: [] });
  const busy = useRef(false);

  const loadHistory = useCallback(async (productId: string) => {
    setHistory({ status: "loading", items: [] });
    try {
      const items = await getStockMovements(productId, 10);
      setHistory({ status: "ready", items: Array.isArray(items) ? items : [] });
    } catch (caught) {
      setHistory({ status: "error", items: [], error: caught instanceof Error ? caught.message : "Não foi possível carregar o histórico." });
    }
  }, []);

  useEffect(() => {
    if (!product) return;
    setCurrent(product.stock_quantity); setMode("add"); setAmount(""); setReason(REASONS[0]); setNote(""); setError(null);
    void loadHistory(product.id);
  }, [product, loadHistory]);

  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isInteger(value) && value >= 0;
  const target = !valid ? null : mode === "add" ? current + value : mode === "remove" ? current - value : value;
  const fieldError = error ?? (amount.trim() && !valid ? "Use um número inteiro maior ou igual a zero."
    : target !== null && target < 0 ? `Não é possível retirar mais que o saldo atual (${current}).`
    : target !== null && target > 1_000_000 ? "O saldo máximo é 1.000.000 unidades." : null);
  const canSave = Boolean(product) && target !== null && target >= 0 && target <= 1_000_000 && target !== current && !fieldError && !saving
    && (reason !== "Outro motivo" || note.trim().length > 0);

  const submit = async () => {
    if (!product || !canSave || target === null || busy.current) return;
    busy.current = true; setSaving(true); setError(null);
    const description = reason === "Outro motivo" ? note.trim() : [reason, note.trim()].filter(Boolean).join(": ");
    try {
      const result = await adjustProductStock(product.id, { quantity: target, expected_quantity: current, reason: description.slice(0, 200) });
      onAdjusted(product.id, result.quantity);
      notify.success("Estoque atualizado", `${product.name}: ${result.previous_quantity} → ${result.quantity} unidades.`);
      onClose();
    } catch (caught) {
      const live = caught instanceof ApiError && caught.status === 409 ? caught.detail?.current_quantity : undefined;
      if (typeof live === "number") {
        setCurrent(live);
        onAdjusted(product.id, live);
        setError(`O saldo mudou para ${live} enquanto você editava (venda, reserva ou outro ajuste). Nada foi salvo: revise e confirme de novo.`);
        void loadHistory(product.id);
      } else {
        setError(notify.error(caught, "Não foi possível ajustar o estoque."));
      }
    } finally {
      busy.current = false; setSaving(false);
    }
  };

  return (
    <AdminDialog open={Boolean(product)} onOpenChange={open => { if (!open && !saving) onClose(); }} size="md"
      title="Ajustar estoque" description={product ? product.name : undefined}
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button onClick={() => void submit()} disabled={!canSave}>
          {saving ? <><Loader2 className="animate-spin" /> Salvando...</> : "Confirmar ajuste"}
        </Button>
      </>}>
      <div className={styles.summary}>
        <div><span>Saldo atual</span><strong>{current}</strong></div>
        <ArrowUpRight aria-hidden="true" className={styles.summaryArrow} />
        <div><span>Novo saldo</span><strong className={target !== null && target !== current ? styles.changed : ""}>{target ?? "—"}</strong></div>
      </div>
      <div className={styles.form}>
        <SegmentedControl label="Tipo de ajuste" value={mode} onChange={next => { setMode(next); setError(null); }} options={[
          { value: "add", label: <><ArrowUpRight size={15} aria-hidden="true" /> Entrada</> },
          { value: "remove", label: <><ArrowDownRight size={15} aria-hidden="true" /> Saída</> },
          { value: "set", label: <><SlidersHorizontal size={15} aria-hidden="true" /> Definir total</> },
        ]} />
        <Field label={mode === "set" ? "Saldo contado" : "Quantidade"} suffix="un." required error={fieldError}
          hint={mode === "set" ? "Use após uma contagem física: o saldo passa a ser exatamente este valor." : undefined}>
          {props => <input {...props} className={inputClass} type="number" inputMode="numeric" min={0} step={1}
            value={amount} disabled={saving} onChange={event => { setAmount(event.target.value); setError(null); }}
            onKeyDown={event => { if (event.key === "Enter") void submit(); }} />}
        </Field>
        <div className={styles.row}>
          <Field label="Motivo" required>
            {props => <select {...props} className={selectClass} value={reason} disabled={saving} onChange={event => setReason(event.target.value)}>
              {REASONS.map(item => <option key={item}>{item}</option>)}
            </select>}
          </Field>
          <Field label="Observação" optional={reason !== "Outro motivo"} required={reason === "Outro motivo"}
            hint="Fica registrada no histórico de movimentações.">
            {props => <input {...props} className={inputClass} maxLength={120} value={note} disabled={saving}
              placeholder={reason === "Outro motivo" ? "Descreva o motivo" : "Ex.: nota fiscal 1234"} onChange={event => setNote(event.target.value)} />}
          </Field>
        </div>
      </div>
      <section className={styles.history} aria-labelledby="stock-history-title">
        <h3 id="stock-history-title"><History size={15} aria-hidden="true" /> Últimas movimentações</h3>
        {history.status === "loading" && <SkeletonRows rows={3} label="Carregando histórico..." />}
        {history.status === "error" && product && <ErrorState compact message={history.error ?? ""} onRetry={() => void loadHistory(product.id)} />}
        {history.status === "ready" && (history.items.length === 0
          ? <p className={styles.historyEmpty}>Nenhuma movimentação registrada ainda.</p>
          : <ul className={styles.historyList}>{history.items.map(item => (
              <li key={item.id}>
                <span className={`${styles.movement} ${item.quantity < 0 || item.movement_type === "OUT" ? styles.movementOut : styles.movementIn}`}>
                  {MOVEMENT_LABEL[item.movement_type] ?? item.movement_type}
                </span>
                <span className={styles.historyText}>
                  <strong>{item.quantity > 0 && item.movement_type !== "OUT" ? `+${item.quantity}` : item.quantity} un.</strong>
                  {item.reason && <span>{item.reason}</span>}
                </span>
                <time dateTime={item.created_at}>{dateTime(item.created_at)}</time>
              </li>
            ))}</ul>)}
      </section>
    </AdminDialog>
  );
}
