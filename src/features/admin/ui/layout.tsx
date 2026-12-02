import type { ReactNode } from "react";
import styles from "./layout.module.css";

export function PageHeader({ eyebrow, title, description, actions, status }: {
  eyebrow?: ReactNode; title: string; description?: ReactNode; actions?: ReactNode; status?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeading}>
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          {status}
        </div>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.pageActions}>{actions}</div>}
    </header>
  );
}

export function Panel({ title, description, actions, children, footer, id, className, padded = true }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; footer?: ReactNode;
  id?: string; className?: string; padded?: boolean;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`${styles.panel} ${className ?? ""}`} aria-labelledby={title ? headingId : undefined} id={id}>
      {(title || actions) && (
        <div className={styles.panelHeader}>
          <div className={styles.panelHeading}>
            {title && <h2 id={headingId} className={styles.panelTitle}>{title}</h2>}
            {description && <p className={styles.panelDescription}>{description}</p>}
          </div>
          {actions && <div className={styles.panelActions}>{actions}</div>}
        </div>
      )}
      {children !== undefined && <div className={padded ? styles.panelBody : styles.panelBodyFlush}>{children}</div>}
      {footer && <div className={styles.panelFooter}>{footer}</div>}
    </section>
  );
}

export type BadgeTone = "success" | "neutral" | "warning" | "danger" | "brand" | "info";

export function StatusBadge({ tone = "neutral", children, dot = true }: { tone?: BadgeTone; children: ReactNode; dot?: boolean }) {
  return <span className={`${styles.badge} ${styles[`badge_${tone}`]}`}>{dot && <span className={styles.badgeDot} aria-hidden="true" />}{children}</span>;
}

export const tableClasses = {
  wrap: styles.tableWrap,
  table: styles.table,
  numeric: styles.numeric,
  actions: styles.actionsCell,
  muted: styles.mutedText,
  primary: styles.primaryText,
};

export const layoutClasses = styles;
