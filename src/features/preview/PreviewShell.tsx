import { useEffect, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import styles from "./PreviewShell.module.css";

/**
 * Wraps storefront pages rendered inside the admin preview iframe: links and
 * forms are inert and any in-app navigation returns to the preview route, so
 * the admin never leaves the preview or triggers real actions by accident.
 */
export function PreviewShell({ path, children }: { path: string; children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.dataset.preview = "true";
    const block = (event: Event) => {
      const target = event.target as Element | null;
      if (event.type === "submit" || target?.closest("a[href]")) {
        event.preventDefault();
        event.stopPropagation();
        toast.info("Links ficam desativados na prévia.", { id: "preview-link" });
      }
    };
    document.addEventListener("click", block, true);
    document.addEventListener("submit", block, true);
    return () => {
      delete document.documentElement.dataset.preview;
      document.removeEventListener("click", block, true);
      document.removeEventListener("submit", block, true);
    };
  }, []);

  useEffect(() => {
    if (location.pathname !== path) {
      toast.info("Navegação desativada na prévia.", { id: "preview-link" });
      navigate(path, { replace: true });
    }
  }, [location.pathname, navigate, path]);

  return (
    <>
      <div className={styles.ribbon} role="note">Prévia — não publicada</div>
      {children}
    </>
  );
}

export function PreviewWaiting() {
  return <div className={styles.waiting} role="status">Aguardando os dados da prévia...</div>;
}
