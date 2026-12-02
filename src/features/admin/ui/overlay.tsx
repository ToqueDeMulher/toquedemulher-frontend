import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { MoreHorizontal, X } from "lucide-react";
import styles from "./overlay.module.css";

/**
 * Modal dialog or side drawer. Height is capped to the viewport and the body
 * scrolls, so it never grows beyond the screen on mobile.
 */
export function AdminDialog({ open, onOpenChange, title, description, children, footer, size = "md", variant = "modal", bodyClassName }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  variant?: "modal" | "drawer";
  bodyClassName?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={styles.overlay} />
        <DialogPrimitive.Content
          className={`${variant === "drawer" ? styles.drawer : styles.modal} ${styles[`size_${size}`]}`}
        >
          <div className={styles.header}>
            <div className={styles.heading}>
              <DialogPrimitive.Title className={styles.title}>{title}</DialogPrimitive.Title>
              {description
                ? <DialogPrimitive.Description className={styles.description}>{description}</DialogPrimitive.Description>
                : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className={styles.close} aria-label="Fechar"><X size={18} /></DialogPrimitive.Close>
          </div>
          <div className={`${styles.body} ${bodyClassName ?? ""}`}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export type MenuAction = {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: "danger";
  disabled?: boolean;
  separatorBefore?: boolean;
};

/** Row actions rendered in a portal, so table scrolling never clips them. */
export function ActionMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={styles.menuTrigger} aria-label={label}>
        <MoreHorizontal size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={styles.menu} align="end" sideOffset={6} collisionPadding={12}>
          {actions.map(action => (
            <div key={action.label}>
              {action.separatorBefore && <Menu.Separator className={styles.separator} />}
              <Menu.Item className={`${styles.menuItem} ${action.tone === "danger" ? styles.menuDanger : ""}`}
                disabled={action.disabled} onSelect={action.onSelect}>
                {action.icon && <span className={styles.menuIcon} aria-hidden="true">{action.icon}</span>}
                {action.label}
              </Menu.Item>
            </div>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function Tabs({ value, onValueChange, tabs, label, children }: {
  value: string;
  onValueChange: (value: string) => void;
  tabs: { value: string; label: string; icon?: ReactNode; badge?: ReactNode }[];
  label: string;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange} className={styles.tabs}>
      <TabsPrimitive.List className={styles.tabList} aria-label={label}>
        {tabs.map(tab => (
          <TabsPrimitive.Trigger key={tab.value} value={tab.value} className={styles.tab}>
            {tab.icon && <span aria-hidden="true" className={styles.tabIcon}>{tab.icon}</span>}
            {tab.label}
            {tab.badge}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}

/** keepMounted keeps unsaved state of editors alive while another tab is shown. */
export function TabPanel({ value, children, keepMounted = false }: { value: string; children: ReactNode; keepMounted?: boolean }) {
  return <TabsPrimitive.Content value={value} className={styles.tabPanel} forceMount={keepMounted || undefined}>{children}</TabsPrimitive.Content>;
}
