import { useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, Loader2, Monitor, Smartphone } from "lucide-react";
import { AdminDialog, SegmentedControl } from "@/features/admin/ui";
import { usePreviewSender } from "@/features/preview/preview-channel";
import styles from "./StorePreviewDialog.module.css";

type Device = "desktop" | "mobile";
const DEVICE_WIDTH: Record<Device, number> = { desktop: 1366, mobile: 390 };

/**
 * Renders a storefront route in a same-origin iframe at real device widths
 * (scaled down on small screens) and feeds it unpublished data.
 */
export function StorePreviewFrame<T>({ src, payload, device, title, height = 760 }: {
  src: string; payload: T; device: Device; title: string; height?: number;
}) {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const ready = usePreviewSender(frame, payload, true);
  const width = DEVICE_WIDTH[device];
  const chrome = device === "mobile" ? 20 : 2;
  const scale = available ? Math.max(0.2, Math.min(1, (available - chrome) / width)) : 1;

  useEffect(() => {
    const element = stage.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={stage} className={styles.stage}>
      <div className={`${styles.device} ${device === "mobile" ? styles.phone : styles.desktop}`}
        style={{ width: width * scale + chrome, height: height * scale + chrome }}>
        {!ready && <div className={styles.loading} role="status"><Loader2 className="animate-spin" aria-hidden="true" /> Montando a prévia...</div>}
        <iframe ref={setFrame} key={src} src={src} title={title} className={styles.frame}
          style={{ width, height, transform: `scale(${scale})` }} />
      </div>
    </div>
  );
}

export function StorePreviewDialog<T>({ open, onOpenChange, title, description, src, payload, footer }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: ReactNode;
  src: string; payload: T; footer?: ReactNode;
}) {
  const [device, setDevice] = useState<Device>("desktop");
  return (
    <AdminDialog open={open} onOpenChange={onOpenChange} size="xl" title={title} bodyClassName={styles.body}
      description={description ?? "Prévia fiel da loja. Nada é publicado ao visualizar; links e compras ficam desativados."}
      footer={footer}>
      <div className={styles.toolbar}>
        <SegmentedControl label="Dispositivo da prévia" size="sm" value={device} onChange={setDevice} options={[
          { value: "desktop", label: <><Monitor size={15} aria-hidden="true" /> Computador</> },
          { value: "mobile", label: <><Smartphone size={15} aria-hidden="true" /> Celular</> },
        ]} />
        <span className={styles.badge}><Eye size={14} aria-hidden="true" /> Somente visualização</span>
      </div>
      {open && <StorePreviewFrame src={src} payload={payload} device={device} title={`${title} — ${device === "mobile" ? "celular" : "computador"}`} />}
    </AdminDialog>
  );
}
