import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Eye, Images, Megaphone } from "lucide-react";
import { BannerEditor } from "@/features/admin/content/BannerEditor";
import { AnnouncementEditor } from "@/features/admin/content/AnnouncementEditor";
import { StorePreviewFrame } from "@/features/admin/components/StorePreviewDialog";
import { routes } from "@/app/router/paths";
import type { PublicBannerSlide } from "@/features/store-content/types/banner";
import type { PublicAnnouncementMessage } from "@/features/store-content/types/announcement";
import type { StorePreviewPayload } from "@/features/preview/store-preview-context";
import { PageHeader, Panel, TabPanel, Tabs, layoutClasses } from "@/features/admin/ui";
import styles from "./StoreContentPage.module.css";

const TABS = ["carrossel", "avisos", "previa"] as const;
type Tab = (typeof TABS)[number];

const Dot = ({ show }: { show: boolean }) => show
  ? <span className={styles.dot} role="img" aria-label="(alterações não salvas)" /> : null;

export function StoreContentPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("aba") ?? "") ? params.get("aba") as Tab : "carrossel";
  const setTab = useCallback((value: string) => setParams({ aba: value }, { replace: true }), [setParams]);
  const [banners, setBanners] = useState<PublicBannerSlide[]>([]);
  const [announcements, setAnnouncements] = useState<PublicAnnouncementMessage[]>([]);
  const [bannersDirty, setBannersDirty] = useState(false);
  const [announcementsDirty, setAnnouncementsDirty] = useState(false);
  const payload = useMemo<StorePreviewPayload>(() => ({ kind: "store", banners, announcements }), [banners, announcements]);

  return (
    <div className={layoutClasses.page}>
      <PageHeader eyebrow="Personalização" title="Conteúdo da loja"
        description="Edite o carrossel da página inicial e a faixa de avisos em rascunho. As clientes só veem as mudanças depois que você publicar." />
      <Tabs value={tab} onValueChange={setTab} label="Conteúdo da loja" tabs={[
        { value: "carrossel", label: "Carrossel", icon: <Images size={16} />, badge: <Dot show={bannersDirty} /> },
        { value: "avisos", label: "Faixa de avisos", icon: <Megaphone size={16} />, badge: <Dot show={announcementsDirty} /> },
        { value: "previa", label: "Prévia", icon: <Eye size={16} /> },
      ]}>
        <TabPanel value="carrossel" keepMounted>
          <BannerEditor onWorkingChange={setBanners} onDirtyChange={setBannersDirty} onOpenPreview={() => setTab("previa")} />
        </TabPanel>
        <TabPanel value="avisos" keepMounted>
          <AnnouncementEditor onWorkingChange={setAnnouncements} onDirtyChange={setAnnouncementsDirty} />
        </TabPanel>
        <TabPanel value="previa">
          <Panel title="Prévia da página inicial"
            description="Carrossel e faixa de avisos como estão nos editores agora, inclusive alterações ainda não salvas. Visualizar não salva nem publica.">
            <div className={styles.previews}>
              <section aria-label="Prévia no computador" className={styles.previewDesktop}>
                <h3 className={styles.previewTitle}>Computador</h3>
                <StorePreviewFrame src={routes.storePreview} payload={payload} device="desktop" height={1100} title="Prévia da página inicial no computador" />
              </section>
              <section aria-label="Prévia no celular" className={styles.previewMobile}>
                <h3 className={styles.previewTitle}>Celular</h3>
                <StorePreviewFrame src={routes.storePreview} payload={payload} device="mobile" height={780} title="Prévia da página inicial no celular" />
              </section>
            </div>
          </Panel>
        </TabPanel>
      </Tabs>
    </div>
  );
}
