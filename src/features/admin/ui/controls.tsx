import { useEffect, useId, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from "react";
import { ChevronLeft, ChevronRight, ImagePlus } from "lucide-react";
import styles from "./controls.module.css";
import uiStyles from "./admin-ui.module.css";

/** Single-choice button group (filters, device toggles). */
export function SegmentedControl<T extends string>({ label, value, onChange, options, size = "md" }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
  size?: "sm" | "md";
}) {
  return (
    <div className={`${styles.segmented} ${size === "sm" ? styles.segmentedSm : ""}`} role="radiogroup" aria-label={label}>
      {options.map(option => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
          className={styles.segment} onClick={() => onChange(option.value)}
          onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
            event.preventDefault();
            const index = options.findIndex(item => item.value === value);
            const next = options[(index + (event.key === "ArrowRight" ? 1 : -1) + options.length) % options.length];
            onChange(next.value);
            (event.currentTarget.parentElement?.querySelector(`[data-value="${next.value}"]`) as HTMLElement | null)?.focus();
          }}
          data-value={option.value} tabIndex={value === option.value ? 0 : -1}>
          {option.label}
          {typeof option.count === "number" && <span className={styles.segmentCount}>{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Switch with a visible label and description; the whole card is clickable. */
export function ToggleField({ label, description, checked, onChange, disabled }: {
  label: string; description?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className={`${styles.toggle} ${disabled ? styles.toggleDisabled : ""}`} htmlFor={id}>
      <span className={styles.toggleText}>
        <span className={styles.toggleLabel}>{label}</span>
        {description && <span className={styles.toggleDescription} id={`${id}-d`}>{description}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" className={styles.switchInput} checked={checked} disabled={disabled}
        aria-describedby={description ? `${id}-d` : undefined} onChange={event => onChange(event.target.checked)} />
      <span className={styles.switch} aria-hidden="true"><span className={styles.switchThumb} /></span>
    </label>
  );
}

/** Textarea that grows with its content up to a maximum, so long text never creates a giant empty box. */
export function AutoTextarea({ minRows = 3, maxRows = 12, className, value, ...props }:
  TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number; maxRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const line = parseFloat(getComputedStyle(element).lineHeight) || 22;
    element.style.height = "auto";
    const padding = element.offsetHeight - element.clientHeight + 20;
    const height = Math.min(Math.max(element.scrollHeight, minRows * line + padding), maxRows * line + padding);
    element.style.height = `${height}px`;
  }, [value, minRows, maxRows]);
  return <textarea ref={ref} rows={minRows} value={value} className={`${uiStyles.textarea} ${styles.autoTextarea} ${className ?? ""}`} {...props} />;
}

export function CharacterCount({ value, max }: { value: string; max: number }) {
  const near = value.length > max * 0.9;
  return <span className={`${styles.count} ${near ? styles.countNear : ""}`} aria-live={near ? "polite" : "off"}>{value.length}/{max}</span>;
}

export function Pagination({ page, pageCount, total, pageSize, onPageChange, itemLabel = "itens" }: {
  page: number; pageCount: number; total: number; pageSize: number; onPageChange: (page: number) => void; itemLabel?: string;
}) {
  if (total === 0) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <nav className={styles.pagination} aria-label="Paginação">
      <p className={styles.pageInfo} aria-live="polite">Mostrando <strong>{first}–{last}</strong> de <strong>{total}</strong> {itemLabel}</p>
      {pageCount > 1 && (
        <div className={styles.pageButtons}>
          <button type="button" className={styles.pageButton} onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Página anterior"><ChevronLeft size={16} /></button>
          <span className={styles.pageCurrent}>Página {page} de {pageCount}</span>
          <button type="button" className={styles.pageButton} onClick={() => onPageChange(page + 1)} disabled={page >= pageCount} aria-label="Próxima página"><ChevronRight size={16} /></button>
        </div>
      )}
    </nav>
  );
}

/** Drag-and-drop or click to choose images. Validation stays with the caller. */
export function ImageDropzone({ onFiles, multiple = false, disabled, title, hint, compact = false, id }: {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  title: string;
  hint?: ReactNode;
  compact?: boolean;
  id?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div
      className={`${styles.dropzone} ${compact ? styles.dropzoneCompact : ""} ${over ? styles.dropzoneOver : ""} ${disabled ? styles.dropzoneDisabled : ""}`}
      onDragOver={event => { if (disabled) return; event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={event => {
        event.preventDefault();
        setOver(false);
        if (disabled) return;
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
    >
      <ImagePlus size={compact ? 20 : 26} aria-hidden="true" className={styles.dropIcon} />
      <div className={styles.dropText}>
        <label htmlFor={inputId} className={styles.dropTitle}>{title}</label>
        {hint && <p className={styles.dropHint}>{hint}</p>}
      </div>
      <button type="button" className={styles.dropButton} onClick={() => inputRef.current?.click()} disabled={disabled}>
        Escolher {multiple ? "arquivos" : "arquivo"}
      </button>
      <input ref={inputRef} id={inputId} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp"
        multiple={multiple} disabled={disabled}
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }} />
    </div>
  );
}

/** Media query subscription that degrades to `false` where matchMedia is unavailable (tests, old browsers). */
export function useMediaQuery(query: string) {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
