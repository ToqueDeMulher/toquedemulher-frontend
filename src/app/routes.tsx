import { ShippingPage } from "@/features/admin/pages/ShippingPage";
import { Navigate, Route, Routes } from "react-router-dom";
import { routes } from "@/app/router/paths";
import { AppLayout } from "@/app/layout/AppLayout";
import { RequireAuth } from "@/app/components/RequireAuth";
import { RequireAdmin } from "@/app/components/RequireAdmin";
import { HomePage } from "@/features/catalog/pages/HomePage";
import { CategoryPage } from "@/features/catalog/pages/CategoryPage";
import { ProductPage } from "@/features/catalog/pages/ProductPage";
import { CartPage } from "@/features/cart/pages/CartPage";
import { CheckoutPage } from "@/features/cart/pages/CheckoutPage";
import { LoginPage } from "@/features/auth/pages/LoginPage";
import { ConfirmEmailPage } from "@/features/auth/pages/ConfirmEmailPage";
import { ProfilePage } from "@/features/auth/pages/ProfilePage";
import { AdminDashboardPage } from "@/features/admin/pages/AdminDashboardPage";
import { AdminLayout } from "@/features/admin/layout/AdminLayout";
import { HelpPage } from "@/features/institutional/pages/HelpPage";
import { AboutPage } from "@/features/institutional/pages/AboutPage";
import { InstitutionalPage } from "@/features/institutional/pages/InstitutionalPage";
import { ProductEditorPage } from "@/features/admin/pages/ProductEditorPage";
import { ProductListPage } from "@/features/admin/pages/ProductListPage";
import { BrandsPage } from "@/features/admin/pages/BrandsPage";
import { StockPage } from "@/features/admin/pages/StockPage";
import { ProductPreviewRoute } from "@/features/preview/ProductPreviewRoute";
import { MissionsPage } from "@/features/gamification/pages/MissionsPage";
import { RankingPage } from "@/features/gamification/pages/RankingPage";
import { NotFoundPage } from "@/features/system/pages/NotFoundPage";
import { SearchResultsPage } from "@/features/catalog/pages/SearchResultsPage";
import { AddressPage } from "@/features/auth/pages/AddressPage";
import { FavoritesPage } from "@/features/catalog/pages/FavoritesPage";
import { ResetPasswordPage } from "@/features/auth/pages/ResetPasswordPage";
import { StoreContentPage } from "@/features/admin/pages/StoreContentPage";
import { StorePreviewRoute } from "@/features/preview/StorePreviewRoute";
import { StorePreviewProvider } from "@/features/preview/store-preview-context";
import { CategoriesPage } from "@/features/admin/pages/CategoriesPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path={routes.home} element={<HomePage />} />
        <Route path={routes.product()} element={<ProductPage />} />
        <Route path={routes.category()} element={<CategoryPage />} />
        <Route path={routes.cart} element={<CartPage />} />
        <Route
          path={routes.checkout}
          element={<Navigate to={routes.checkoutStep("address")} replace />}
        />
        <Route path={routes.checkoutStep()} element={<CheckoutPage />} />
        <Route path={routes.missions} element={<MissionsPage />} />
        <Route path={routes.ranking} element={<RankingPage />} />
        <Route path={routes.login} element={<LoginPage />} />
        <Route path={routes.confirmEmail} element={<ConfirmEmailPage />} />
        <Route path={routes.accountRecovery} element={<ResetPasswordPage />} />
        <Route path={routes.favorites} element={<FavoritesPage />} />
        <Route
          path={routes.profile}
          element={
            <RequireAuth>
              <ProfilePage />
            </RequireAuth>
          }
        />
        <Route path={routes.help} element={<HelpPage />} />
        <Route path={routes.about} element={<AboutPage />} />
        <Route path={routes.institutional()} element={<InstitutionalPage />} />
        <Route path={routes.search()} element={<SearchResultsPage />} />
        <Route
          path={routes.addressCreate}
          element={
            <RequireAuth>
              <AddressPage />
            </RequireAuth>
          }
        />
      </Route>
      <Route
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route path={routes.adminShipping} element={<ShippingPage />} />
        <Route path={routes.adminDashboard} element={<AdminDashboardPage />} />
        <Route path={routes.adminProducts} element={<ProductListPage />} />
        <Route path={routes.adminStoreContent} element={<StoreContentPage />} />
        <Route path={routes.adminAnnouncements} element={<Navigate to={`${routes.adminStoreContent}?aba=avisos`} replace />} />
        <Route path={routes.productCreate} element={<ProductEditorPage mode="create" />} />
        <Route path={routes.productEdit()} element={<ProductEditorPage mode="edit" />} />
        <Route path={routes.adminCategories} element={<CategoriesPage />} />
        <Route path={routes.adminBrands} element={<BrandsPage />} />
        <Route path={routes.adminStock} element={<StockPage />} />
      </Route>
      {/* Storefront rendered inside the admin preview iframe: admin-only, never published. */}
      <Route
        element={
          <RequireAdmin>
            <StorePreviewProvider>
              <AppLayout />
            </StorePreviewProvider>
          </RequireAdmin>
        }
      >
        <Route path={routes.productPreview} element={<ProductPreviewRoute />} />
        <Route path={routes.storePreview} element={<StorePreviewRoute />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
