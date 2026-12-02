import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Store, UserRound, X } from "lucide-react";
import { Toaster } from "@/shared/ui/sonner";
import { routes } from "@/app/router/paths";
import { useAuth } from "@/features/auth/context/auth-context";
import { ConfirmProvider, useMediaQuery } from "@/features/admin/ui";
import { adminNavGroups, currentNavItem } from "./admin-nav";
import styles from "./AdminLayout.module.css";

const COLLAPSE_KEY = "tdm_admin_sidebar_collapsed";

function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const initial = (user?.name ?? user?.email ?? "A").charAt(0).toUpperCase();
  const linkClass = (active: boolean) => `${styles.navLink} ${active ? styles.navLinkActive : ""}`;

  return (
    <>
      <Link to={routes.adminDashboard} className={styles.brand} aria-label="Toque de Mulher — visão geral" onClick={onNavigate}>
        <img className={styles.brandSymbol} src="/icone.png" alt="" width={40} height={40} />
        {!collapsed && <span className={styles.brandText}><strong>toque de mulher<span>.</span></strong><small>Painel de gestão</small></span>}
      </Link>

      <nav className={styles.nav} aria-label="Seções do painel">
        {adminNavGroups.map(group => (
          <div key={group.label} className={styles.navGroup} role="group" aria-labelledby={`nav-${group.label}`}>
            <span id={`nav-${group.label}`} className={collapsed ? "sr-only" : styles.navHeading}>{group.label}</span>
            <ul className={styles.navList}>
              {group.items.filter(item => !item.pending).map(item => {
                const Icon = item.icon;
                if (!item.to) {
                  return (
                    <li key={item.label}>
                      <span className={`${styles.navLink} ${styles.navLinkPending}`} aria-disabled="true" title={collapsed ? `${item.label} (${item.pending})` : undefined}>
                        <Icon className={styles.navIcon} aria-hidden="true" />
                        {collapsed ? <span className="sr-only">{item.label} — {item.pending}</span> : <>
                          <span className={styles.navLabel}>{item.label}</span>
                          <span className={styles.pendingTag}>{item.pending}</span>
                        </>}
                      </span>
                    </li>
                  );
                }
                const active = Boolean(item.match?.(pathname));
                return (
                  <li key={item.label}>
                    <Link to={item.to} className={linkClass(active)} aria-current={active ? "page" : undefined}
                      title={collapsed ? item.label : undefined} onClick={onNavigate}>
                      <Icon className={styles.navIcon} aria-hidden="true" />
                      <span className={collapsed ? "sr-only" : styles.navLabel}>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className={styles.navGroup} role="group" aria-labelledby="nav-conta">
          <span id="nav-conta" className={collapsed ? "sr-only" : styles.navHeading}>Conta</span>
          <ul className={styles.navList}>
            <li>
              <Link to={routes.profile} className={linkClass(false)} title={collapsed ? "Minha conta" : undefined} onClick={onNavigate}>
                <UserRound className={styles.navIcon} aria-hidden="true" />
                <span className={collapsed ? "sr-only" : styles.navLabel}>Minha conta</span>
              </Link>
            </li>
            <li>
              <Link to={routes.home} className={linkClass(false)} title={collapsed ? "Ver loja" : undefined} onClick={onNavigate}>
                <Store className={styles.navIcon} aria-hidden="true" />
                <span className={collapsed ? "sr-only" : styles.navLabel}>Ver loja</span>
              </Link>
            </li>
            <li>
              <button type="button" className={linkClass(false)} title={collapsed ? "Sair" : undefined}
                onClick={() => { logout(); navigate(routes.home); }}>
                <LogOut className={styles.navIcon} aria-hidden="true" />
                <span className={collapsed ? "sr-only" : styles.navLabel}>Sair</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      <div className={styles.account}>
        <span className={styles.avatar} aria-hidden="true">{initial}</span>
        {!collapsed && <span className={styles.accountText}>
          <strong>{user?.name ?? "Administrador"}</strong>
          <small>{user?.email ?? "Conta administradora"}</small>
        </span>}
      </div>
    </>
  );
}

export function AdminLayout() {
  const location = useLocation();
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
  });
  const current = currentNavItem(location.pathname);
  const pageLabel = location.pathname.startsWith("/admin/produtos/") && location.pathname !== routes.productCreate
    ? "Editar produto" : current?.item.label ?? "Gestão";

  useEffect(() => {
    document.body.classList.add("admin-theme");
    return () => document.body.classList.remove("admin-theme");
  }, []);

  useEffect(() => { setDrawerOpen(false); }, [location.pathname, isMobile]);

  const toggleCollapsed = () => setCollapsed(value => {
    try { localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1"); } catch { /* Storage may be unavailable. */ }
    return !value;
  });

  return (
    <div className={`${styles.shell} ${!isMobile && collapsed ? styles.shellCollapsed : ""}`}>
      <a href="#admin-main" className={styles.skipLink}>Pular para o conteúdo</a>

      {!isMobile && (
        <aside className={styles.sidebar} aria-label="Navegação administrativa">
          <SidebarContent collapsed={collapsed} />
        </aside>
      )}

      {isMobile && (
        <DialogPrimitive.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className={styles.drawerOverlay} />
            <DialogPrimitive.Content className={`${styles.sidebar} ${styles.drawer}`} aria-describedby={undefined}>
              <DialogPrimitive.Title className="sr-only">Menu do painel</DialogPrimitive.Title>
              <DialogPrimitive.Close className={styles.drawerClose} aria-label="Fechar menu"><X size={20} /></DialogPrimitive.Close>
              <SidebarContent collapsed={false} onNavigate={() => setDrawerOpen(false)} />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}

      <div className={styles.main}>
        <header className={styles.topbar}>
          {isMobile ? (
            <button type="button" className={styles.iconButton} onClick={() => setDrawerOpen(true)} aria-label="Abrir menu" aria-expanded={drawerOpen}>
              <Menu size={20} />
            </button>
          ) : (
            <button type="button" className={styles.iconButton} onClick={toggleCollapsed}
              aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"} aria-pressed={collapsed}>
              {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
          )}
          <nav aria-label="Você está em" className={styles.breadcrumb}>
            <ol>
              <li><Link to={routes.adminDashboard}>Admin</Link></li>
              {current && current.group.label !== "Dashboard" && <>
                <li aria-hidden="true"><ChevronRight size={14} /></li>
                <li className={styles.crumbGroup}>{current.group.label}</li>
              </>}
              <li aria-hidden="true"><ChevronRight size={14} /></li>
              <li aria-current="page"><strong>{pageLabel}</strong></li>
            </ol>
          </nav>
          {isMobile && <img className={styles.topbarBrand} src="/icone.png" width={32} height={32} alt="Toque de Mulher" />}
        </header>

        <main id="admin-main" className={styles.content} tabIndex={-1}>
          <ConfirmProvider>
            <Outlet />
          </ConfirmProvider>
        </main>
      </div>

      <Toaster position={isMobile ? "top-center" : "bottom-right"} richColors theme="light" closeButton />
    </div>
  );
}
