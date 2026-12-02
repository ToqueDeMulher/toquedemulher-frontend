import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/shared/ui/button";
import styles from "./admin-ui.module.css";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive actions get a danger button and the cancel button focused first. */
  tone?: "danger" | "default";
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Confirm | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((next) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOptions(next);
  }), []);

  const close = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const danger = options?.tone === "danger";
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <DialogPrimitive.Root open={options !== null} onOpenChange={(open) => { if (!open) close(false); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className={styles.overlay} />
          <DialogPrimitive.Content
            className={styles.confirm}
            role="alertdialog"
            onOpenAutoFocus={(event) => {
              // Destructive dialogs focus "cancel" so Enter never deletes by accident.
              if (!danger) return;
              event.preventDefault();
              (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>("[data-cancel]")?.focus();
            }}
          >
            <div className={danger ? styles.confirmIconDanger : styles.confirmIcon} aria-hidden="true">
              <AlertTriangle size={20} />
            </div>
            <div className={styles.confirmBody}>
              <DialogPrimitive.Title className={styles.confirmTitle}>{options?.title}</DialogPrimitive.Title>
              {options?.description ? (
                <DialogPrimitive.Description className={styles.confirmText}>{options.description}</DialogPrimitive.Description>
              ) : <DialogPrimitive.Description className="sr-only">Confirme para continuar.</DialogPrimitive.Description>}
            </div>
            <div className={styles.confirmActions}>
              <Button type="button" variant="outline" data-cancel onClick={() => close(false)}>
                {options?.cancelLabel ?? "Cancelar"}
              </Button>
              <Button type="button" variant={danger ? "destructive" : "default"} onClick={() => close(true)}>
                {options?.confirmLabel ?? "Confirmar"}
              </Button>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </ConfirmContext.Provider>
  );
}

/** Promise-based confirmation. Falls back to the browser dialog outside the admin shell. */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  return confirm ?? (async (options) => window.confirm(
    [options.title, typeof options.description === "string" ? options.description : ""].filter(Boolean).join("\n\n"),
  ));
}
