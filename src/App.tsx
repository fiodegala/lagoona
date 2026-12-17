import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { CartProvider } from "@/contexts/CartContext";
import { FavoritesProvider } from "@/contexts/FavoritesContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import ScrollToTop from "./components/ScrollToTop";
import { Loader2 } from "lucide-react";

// Lazy-loaded Admin Pages
const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Products = lazy(() => import("./pages/Products"));
const Categories = lazy(() => import("./pages/Categories"));
const Orders = lazy(() => import("./pages/Orders"));
const Reports = lazy(() => import("./pages/Reports"));
const UsersPage = lazy(() => import("./pages/Users"));
const Settings = lazy(() => import("./pages/Settings"));
const ApiKeys = lazy(() => import("./pages/ApiKeys"));
const ApiDocs = lazy(() => import("./pages/ApiDocs"));
const Reviews = lazy(() => import("./pages/Reviews"));
const Coupons = lazy(() => import("./pages/Coupons"));
const CouponUsages = lazy(() => import("./pages/CouponUsages"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ProductDetails = lazy(() => import("./pages/ProductDetails"));
const POSPage = lazy(() => import("./pages/POSPage"));
const AbandonedCarts = lazy(() => import("./pages/AbandonedCarts"));
const Customers = lazy(() => import("./pages/Customers"));
const Stock = lazy(() => import("./pages/Stock"));
const Shipping = lazy(() => import("./pages/Shipping"));
const Banners = lazy(() => import("./pages/Banners"));
const Sales = lazy(() => import("./pages/Sales"));
const LegacyImport = lazy(() => import("./pages/LegacyImport"));
const ImportCSVProducts = lazy(() => import("./pages/ImportCSVProducts"));
const Combos = lazy(() => import("./pages/Combos"));
const Analytics = lazy(() => import("./pages/Analytics"));
const AuditLogs = lazy(() => import("./pages/AuditLogs"));
const Upsells = lazy(() => import("./pages/Upsells"));
const AdminAssistant = lazy(() => import("./pages/AdminAssistant"));
const Quotes = lazy(() => import("./pages/Quotes"));
const Affiliates = lazy(() => import("./pages/Affiliates"));
const DataImport = lazy(() => import("./pages/DataImport"));
const Manual = lazy(() => import("./pages/Manual"));
const ProductPricing = lazy(() => import("./pages/ProductPricing"));
const ServiceOrders = lazy(() => import("./pages/ServiceOrders"));
const AdminAnnouncements = lazy(() => import("./pages/AdminAnnouncements"));
const OlistIntegration = lazy(() => import("./pages/OlistIntegration"));
const TikTokIntegration = lazy(() => import("./pages/TikTokIntegration"));
const DatabaseExport = lazy(() => import("./pages/DatabaseExport"));
const StockDistribution = lazy(() => import("./pages/StockDistribution"));
const ABCCurve = lazy(() => import("./pages/ABCCurve"));
const CashRegisterReport = lazy(() => import("./pages/CashRegisterReport"));
const VisualMerchandising = lazy(() => import("./pages/VisualMerchandising"));
const InternalChat = lazy(() => import("./pages/InternalChat"));
const CalendarPage = lazy(() => import("./pages/Calendar"));

const SellerReconciliation = lazy(() => import("./pages/SellerReconciliation"));
const PdvSiteReport = lazy(() => import("./pages/PdvSiteReport"));
const ProductCosts = lazy(() => import("./pages/ProductCosts"));
const CashbackReminders = lazy(() => import("./pages/CashbackReminders"));
const BirthdayReminders = lazy(() => import("./pages/BirthdayReminders"));
const BlackReminders = lazy(() => import("./pages/BlackReminders"));
const VipGroupInvites = lazy(() => import("./pages/VipGroupInvites"));
const ActionTags = lazy(() => import("./pages/ActionTags"));
const CustomerPurchasesByProduct = lazy(() => import("./pages/CustomerPurchasesByProduct"));

// Store pages temporarily redirected to the new address
// const HomePage = lazy(() => import("./pages/store/HomePage"));
// const StorePage = lazy(() => import("./pages/store/StorePage"));
// const CategoryPage = lazy(() => import("./pages/store/CategoryPage"));
// const CategoriesPage = lazy(() => import("./pages/store/CategoriesPage"));
// const CartPage = lazy(() => import("./pages/store/CartPage"));
// const CheckoutPage = lazy(() => import("./pages/store/CheckoutPage"));
// const AboutPage = lazy(() => import("./pages/store/AboutPage"));
// const ContactPage = lazy(() => import("./pages/store/ContactPage"));
// const FaqPage = lazy(() => import("./pages/store/FaqPage"));
// const PrivacyPolicyPage = lazy(() => import("./pages/store/PrivacyPolicyPage"));
// const TermsPage = lazy(() => import("./pages/store/TermsPage"));
// const ExchangesReturnsPage = lazy(() => import("./pages/store/ExchangesReturnsPage"));
// const FavoritesPage = lazy(() => import("./pages/store/FavoritesPage"));
// const OrderTrackingPage = lazy(() => import("./pages/store/OrderTrackingPage"));
// const StoreLoginPage = lazy(() => import("./pages/store/StoreLoginPage"));
// const MyAccountPage = lazy(() => import("./pages/store/MyAccountPage"));
// const WholesalePage = lazy(() => import("./pages/store/WholesalePage"));
// const WorkWithUsPage = lazy(() => import("./pages/store/WorkWithUsPage"));
// const CombosPage = lazy(() => import("./pages/store/CombosPage"));
// const QuoteViewPage = lazy(() => import("./pages/store/QuoteViewPage"));
const CatalogPage = lazy(() => import("./pages/store/CatalogPage"));
// const ResellerCatalogPage = lazy(() => import("./pages/store/ResellerCatalogPage"));
// const AffiliateSignupPage = lazy(() => import("./pages/store/AffiliateSignupPage"));
// const AffiliateDashboardPage = lazy(() => import("./pages/store/AffiliateDashboardPage"));
// const AffiliateRedirectPage = lazy(() => import("./pages/store/AffiliateRedirectPage"));
// const ApiImportDocsPage = lazy(() => import("./pages/store/ApiImportDocsPage"));
const StoreMovedPage = lazy(() => import("./pages/store/StoreMovedPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 min
      gcTime: 1000 * 60 * 5, // 5 min (previously cacheTime)
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen">
    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
  </div>
);

const isDynamicImportError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error ?? "");

  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk \d+ failed|error loading dynamically imported module|cannot read properties of undefined \(reading ['"]default['"]\)/i.test(
    message,
  );
};

class ChunkErrorBoundary extends Component<{ children: ReactNode }, { hasChunkError: boolean }> {
  state = { hasChunkError: false };

  static getDerivedStateFromError(error: unknown) {
    return { hasChunkError: isDynamicImportError(error) };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    if (!isDynamicImportError(error)) {
      console.error("Application error:", error, errorInfo);
      return;
    }

    console.warn("Recovered from stale application chunk:", error);
  }

  render() {
    if (!this.state.hasChunkError) return this.props.children;

    return (
      <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mx-auto" />
          <h1 className="text-2xl font-semibold">Atualizando a loja</h1>
          <p className="text-muted-foreground">
            Uma nova versão foi publicada. Recarregue a página para continuar.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Recarregar agora
          </button>
        </div>
      </main>
    );
  }
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <CartProvider>
        <FavoritesProvider>
          <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <ScrollToTop />
            <ChunkErrorBoundary>
              <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public Store Routes — temporarily redirected to the new address */}
              <Route path="/" element={<StoreMovedPage />} />
              <Route path="/loja" element={<StoreMovedPage />} />
              <Route path="/loja/categoria/:slug" element={<StoreMovedPage />} />
              <Route path="/categorias" element={<StoreMovedPage />} />
              <Route path="/carrinho" element={<StoreMovedPage />} />
              <Route path="/checkout" element={<StoreMovedPage />} />
              <Route path="/produto/:id" element={<StoreMovedPage />} />
              <Route path="/sobre" element={<StoreMovedPage />} />
              <Route path="/contato" element={<StoreMovedPage />} />
              <Route path="/faq" element={<StoreMovedPage />} />
              <Route path="/privacidade" element={<StoreMovedPage />} />
              <Route path="/termos" element={<StoreMovedPage />} />
              <Route path="/trocas-devolucoes" element={<StoreMovedPage />} />
              <Route path="/favoritos" element={<StoreMovedPage />} />
              <Route path="/rastrear-pedido" element={<StoreMovedPage />} />
              <Route path="/conta/login" element={<StoreMovedPage />} />
              <Route path="/minha-conta" element={<StoreMovedPage />} />
              <Route path="/atacado" element={<StoreMovedPage />} />
              <Route path="/combos" element={<StoreMovedPage />} />
              <Route path="/trabalhe-conosco" element={<StoreMovedPage />} />
              <Route path="/orcamento/:id" element={<StoreMovedPage />} />
              <Route path="/catalogo" element={<CatalogPage />} />
              <Route path="/catalogo-sem-preco" element={<CatalogPage noPrice />} />
              <Route path="/catalogo-varejo" element={<StoreMovedPage />} />
              <Route path="/catalogo-revendedor" element={<StoreMovedPage />} />
              <Route path="/afiliados" element={<StoreMovedPage />} />
              <Route path="/afiliados/painel" element={<StoreMovedPage />} />
              <Route path="/r/:code" element={<StoreMovedPage />} />
              <Route path="/docs/api-import" element={<StoreMovedPage />} />

              {/* Admin Routes */}
              <Route path="/login" element={<Login />} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/pos"
                element={
                  <ProtectedRoute>
                    <POSPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/products"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Products />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/valores-produtos"
                element={
                  <ProtectedRoute>
                    <ProductPricing />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/custos-produtos"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <ProductCosts />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/categories"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Categories />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/abandoned-carts"
                element={
                  <ProtectedRoute>
                    <AbandonedCarts />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/stock"
                element={
                  <ProtectedRoute>
                    <Stock />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/customers"
                element={
                  <ProtectedRoute>
                    <Customers />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/orders"
                element={
                  <ProtectedRoute>
                    <Orders />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/sales"
                element={
                  <ProtectedRoute>
                    <Sales />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/compras-por-produto"
                element={
                  <ProtectedRoute>
                    <CustomerPurchasesByProduct />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/cashback"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <CashbackReminders />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/aniversariantes"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <BirthdayReminders />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/black"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <BlackReminders />
                  </ProtectedRoute>
                }
              />
              <Route path="/admin/grupo-vip" element={<ProtectedRoute requiredRole="admin"><VipGroupInvites /></ProtectedRoute>} />
              <Route path="/admin/etiquetas" element={<ProtectedRoute requiredRole="manager"><ActionTags /></ProtectedRoute>} />
              <Route
                path="/admin/reconciliacao-vendedores"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <SellerReconciliation />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/relatorio-pdv-site"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <PdvSiteReport />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reviews"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Reviews />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/coupons"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Coupons />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/coupons/usos"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <CouponUsages />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/combos"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Combos />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/shipping"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Shipping />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/banners"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Banners />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <ProtectedRoute>
                    <Reports />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/analytics"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Analytics />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <AuditLogs />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings/api-keys"
                element={
                  <ProtectedRoute requiredRole="manager">
                    <ApiKeys />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings/api-docs"
                element={
                  <ProtectedRoute requiredRole="manager">
                    <ApiDocs />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/upsells"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Upsells />
                  </ProtectedRoute>
                }
              />

              {/* Legacy import route */}
              <Route
                path="/admin/importar-legado"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <LegacyImport />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/importar-csv"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <ImportCSVProducts />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/assistente"
                element={
                  <ProtectedRoute requiredRole="manager">
                    <AdminAssistant />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/orcamentos"
                element={
                  <ProtectedRoute>
                    <Quotes />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/afiliados"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <Affiliates />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/importar-dados"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <DataImport />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/manual"
                element={
                  <ProtectedRoute>
                    <Manual />
                  </ProtectedRoute>
                }
              />

              <Route path="/admin/service-orders" element={<Navigate to="/admin/ordens-servico" replace />} />
              <Route
                path="/admin/ordens-servico"
                element={
                  <ProtectedRoute>
                    <ServiceOrders />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/comunicados"
                element={
                  <ProtectedRoute>
                    <AdminAnnouncements />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/chat"
                element={
                  <ProtectedRoute>
                    <InternalChat />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin/agenda"
                element={
                  <ProtectedRoute>
                    <CalendarPage />
                  </ProtectedRoute>
                }
              />


              <Route
                path="/admin/tiktok"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <TikTokIntegration />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/olist"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <OlistIntegration />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/database-export"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <DatabaseExport />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/distribuicao-estoque"
                element={
                  <ProtectedRoute>
                    <StockDistribution />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/curva-abc"
                element={
                  <ProtectedRoute>
                    <ABCCurve />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/relatorio-caixa"
                element={
                  <ProtectedRoute>
                    <CashRegisterReport />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/vm"
                element={
                  <ProtectedRoute>
                    <VisualMerchandising />
                  </ProtectedRoute>
                }
              />
              {/* Legacy redirects for admin routes */}
              <Route path="/products" element={<Navigate to="/admin/products" replace />} />
              <Route path="/categories" element={<Navigate to="/admin/categories" replace />} />
              <Route path="/orders" element={<Navigate to="/admin/orders" replace />} />
              <Route path="/reports" element={<Navigate to="/admin/reports" replace />} />
              <Route path="/users" element={<Navigate to="/admin/users" replace />} />
              <Route path="/settings" element={<Navigate to="/admin/settings" replace />} />
              <Route path="/settings/api-keys" element={<Navigate to="/admin/settings/api-keys" replace />} />
              <Route path="/settings/api-docs" element={<Navigate to="/admin/settings/api-docs" replace />} />

              <Route path="*" element={<NotFound />} />
            </Routes>
              </Suspense>
            </ChunkErrorBoundary>
          </BrowserRouter>
          </TooltipProvider>
        </FavoritesProvider>
      </CartProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
