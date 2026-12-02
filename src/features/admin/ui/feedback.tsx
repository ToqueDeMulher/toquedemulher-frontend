import { useEffect, useId, type ReactNode } from "react";
import { AlertCircle, Check, CircleDashed, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/button";
import styles from "./admin-ui.module.css";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const saveCopy: Record<Exclude<SaveState, "idle">, string> = {
  dirty: "Alterações não salvas",
  saving: "Salvando...",
  saved: "Salvo",
  error: "Erro ao salvar",
};

/** Persistent save indicator. "Salvo" is only shown after the backend confirmed. */
export function SaveStatus({ state, savedAt, idleLabel }: { state: SaveState; savedAt?: Date | null; idleLabel?: string }) {
  if (state === "idle" && !idleLabel) return <span className="sr-only" role="status" aria-live="polite" />;
  const label = state === "idle" ? idleLabel : saveCopy[state];
  const time = state === "saved" && savedAt
    ? ` às ${savedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "";
  const Icon = state === "saving" ? Loader2 : state === "saved" ? Check : state === "error" ? AlertCircle : CircleDashed;
  return (
    <span className={`${styles.saveStatus} ${styles[`save_${state}`] ?? ""}`} role={state === "error" ? "alert" : "status"} aria-live="polite">
      <Icon size={14} className={state === "saving" ? styles.spin : undefined} aria-hidden="true" />
      {label}{time}
    </span>
  );
}

/** Warns before closing the tab while there are unsaved edits. */
export function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

export function Skeleton({ width, height = 16, radius, className }: { width?: number | string; height?: number | string; radius?: number; className?: string }) {
  return <span className={`${styles.skeleton} ${className ?? ""}`} style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

/** Loading placeholder for lists and tables; announces progress to screen readers. */
export function SkeletonRows({ rows = 4, label = "Carregando..." }: { rows?: number; label?: string }) {
  return (
    <div className={styles.skeletonRows} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={styles.skeletonRow}>
          <Skeleton width={48} height={48} radius={10} />
          <div className={styles.skeletonLines}><Skeleton width="45%" /><Skeleton width="28%" height={12} /></div>
          <Skeleton width={72} height={24} radius={999} />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.emptyState}>
      {icon && <div className={styles.emptyIcon} aria-hidden="true">{icon}</div>}
      <p className={styles.emptyTitle}>{title}</p>
      {description && <div className={styles.emptyText}>{description}</div>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Não foi possível carregar", message, onRetry, compact = false }: {
  title?: string; message: string; onRetry?: () => void; compact?: boolean;
}) {
  return (
    <div className={compact ? styles.errorCompact : styles.errorState} role="alert">
      <AlertCircle size={compact ? 16 : 22} aria-hidden="true" className={styles.errorIcon} />
      <div className={styles.errorBody}>
        <p className={styles.errorTitle}>{title}</p>
        <p className={styles.errorText}>{message}</p>
      </div>
      {onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}><RefreshCw size={14} /> Tentar novamente</Button>}
    </div>
  );
}

type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; "aria-required"?: boolean };

/**
 * Labelled form field: visible label, optional unit, help text and an error
 * rendered next to the control and linked through aria-describedby.
 */
export function Field({ label, required, optional, hint, error, prefix, suffix, children, className }: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  prefix?: string;
  suffix?: string;
  className?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  const control = children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, "aria-required": required || undefined });
  return (
    <div className={`${styles.field} ${className ?? ""}`}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className={styles.required} aria-hidden="true"> *</span>}
        {optional && <span className={styles.optional}> (opcional)</span>}
      </label>
      {prefix || suffix ? (
        <div className={`${styles.affixWrap} ${error ? styles.affixInvalid : ""}`}>
          {prefix && <span className={styles.affix} aria-hidden="true">{prefix}</span>}
          {control}
          {suffix && <span className={styles.affix} aria-hidden="true">{suffix}</span>}
        </div>
      ) : control}
      {error && <p id={errorId} className={styles.fieldError}><AlertCircle size={13} aria-hidden="true" /> {error}</p>}
      {hint && <p id={hintId} className={styles.hint}>{hint}</p>}
    </div>
  );
}

export const inputClass = styles.input;
export const selectClass = styles.select;
export const textareaClass = styles.textarea;
