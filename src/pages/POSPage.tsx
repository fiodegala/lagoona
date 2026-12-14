import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import POSLayout from '@/components/pos/POSLayout';
import { ProductResult, SaleType } from '@/components/pos/ProductSearch';
import { CartItem, PricingMode } from '@/components/pos/POSCart';
import { Customer } from '@/components/pos/CustomerSelector';
import { Seller } from '@/components/pos/steps/SellerStep';
import SaleTypeStep from '@/components/pos/steps/SaleTypeStep';
import SellerStep from '@/components/pos/steps/SellerStep';
import CustomerStep from '@/components/pos/steps/CustomerStep';
import ProductsStep from '@/components/pos/steps/ProductsStep';
import PaymentStep from '@/components/pos/steps/PaymentStep';
import { CashbackSaleDecision } from '@/components/pos/CashbackSaleGuard';
import GiftCardAmountStep from '@/components/pos/steps/GiftCardAmountStep';
// ExchangePanel no longer used - exchange integrated into main cart
import FiscalReceiptModal from '@/components/pos/FiscalReceiptModal';
import { OpenSessionModal, CloseSessionModal, CashMovementModal } from '@/components/pos/CashDrawerModals';
import AdminStoreSelectModal from '@/components/pos/AdminStoreSelectModal';
import { posService, POSSession, CreateSaleData } from '@/services/posService';
import { offlineService } from '@/services/offlineService';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DollarSign, ArrowUpDown, Check, FileText, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type WizardStep = 'sale-type' | 'seller' | 'customer' | 'products' | 'payment';
const isQuoteType = (t: SaleType) => t === 'orcamento';

const STEPS: { key: WizardStep; label: string }[] = [
  { key: 'sale-type', label: 'Tipo' },
  { key: 'seller', label: 'Vendedor' },
  { key: 'customer', label: 'Cliente' },
  { key: 'products', label: 'Produtos' },
  { key: 'payment', label: 'Pagamento' },
];

const POS_DRAFT_STORAGE_KEY = 'pos_wizard_draft_v1';

type QuotePriceMode = 'varejo' | 'atacado' | 'exclusivo';

interface POSDraftState {
  sessionId: string;
  currentStep: WizardStep;
  saleType: SaleType;
  quotePriceMode: QuotePriceMode;
  selectedSeller: Seller | null;
  selectedCustomer: Customer | null;
  actionTagIds?: string[];
  actionTagId?: string | null;
  cartItems: CartItem[];
  generalDiscount: { type: 'percentage' | 'fixed'; value: number };
}

const POSPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { userStoreId, isAdmin, managedStoreIds } = useAuth();
  // Gerentes com mais de uma loja escolhem a loja da sessão, como o admin.
  const canPickStore = isAdmin || managedStoreIds.length > 1;
  const TIKTOK_SHOP_STORE_ID = '2e77df46-e984-4480-bb0c-a890ed57d7da';

  // Admin scope: when an admin opens the PDV they must pick a store for the session
  const ADMIN_STORE_KEY = 'pos_admin_store_v1';
  const [adminStoreId, setAdminStoreId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage.getItem(ADMIN_STORE_KEY);
  });
  const [adminStoreName, setAdminStoreName] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage.getItem(`${ADMIN_STORE_KEY}_name`);
  });
  const pickedStoreValid = !!adminStoreId && (isAdmin || managedStoreIds.includes(adminStoreId));
  const effectiveStoreId = canPickStore ? ((pickedStoreValid ? adminStoreId : null) || userStoreId) : userStoreId;
  const showAdminStorePicker = canPickStore && !pickedStoreValid;

  const handleAdminStorePicked = (storeId: string, storeName: string) => {
    setAdminStoreId(storeId);
    setAdminStoreName(storeName);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ADMIN_STORE_KEY, storeId);
      window.sessionStorage.setItem(`${ADMIN_STORE_KEY}_name`, storeName);
    }
    toast({ title: `PDV operando como: ${storeName}` });
  };
  const [session, setSession] = useState<POSSession | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const isProcessingRef = useRef(false);

  // Wizard state
  const [currentStep, setCurrentStep] = useState<WizardStep>('sale-type');
  const [saleType, setSaleType] = useState<SaleType>('varejo');
  const [quotePriceMode, setQuotePriceMode] = useState<QuotePriceMode>('varejo');
  const [selectedSeller, setSelectedSeller] = useState<Seller | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isCampaignCustomer, setIsCampaignCustomer] = useState(false);
  const [actionTagIds, setActionTagIds] = useState<string[]>([]);
  const [cashbackDecision, setCashbackDecision] = useState<CashbackSaleDecision | null>(null);

  const [customerCreditBalance, setCustomerCreditBalance] = useState(0);

  // Cart state
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [generalDiscount, setGeneralDiscount] = useState<{ type: 'percentage' | 'fixed'; value: number }>({ type: 'percentage', value: 0 });

  // Modals
  const [openSessionModal, setOpenSessionModal] = useState(false);
  const [closeSessionModal, setCloseSessionModal] = useState(false);
  const [cashMovementModal, setCashMovementModal] = useState(false);
  const [cashTotals, setCashTotals] = useState({ deposits: 0, withdrawals: 0, sales: 0 });
  const [fiscalModalOpen, setFiscalModalOpen] = useState(false);
  const [completedSaleId, setCompletedSaleId] = useState<string | null>(null);
  const [completedSaleTotal, setCompletedSaleTotal] = useState(0);
  const [completedCustomerData, setCompletedCustomerData] = useState<{
    name?: string; document?: string; email?: string; phone?: string;
    address?: string; city?: string; state?: string; zip_code?: string;
  } | null>(null);

  const hasRestoredDraftRef = useRef(false);
  const isExchangeMode = saleType === 'troca';
  const isQuoteMode = isQuoteType(saleType);
  const isGiftCardMode = saleType === 'cartao_presente';

  // Pre-fill customer from navigation state (e.g. from Customers page)
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    const state = location.state as { prefillCustomer?: Customer } | null;
    if (state?.prefillCustomer && !prefillAppliedRef.current) {
      prefillAppliedRef.current = true;
      setSelectedCustomer(state.prefillCustomer);
      setActionTagIds([]);
      // Reset wizard to sale-type step so user must choose the sale modality first
      setCurrentStep('sale-type');
      setSaleType('varejo');
      setCartItems([]);
      setGeneralDiscount({ type: 'percentage', value: 0 });
      setSelectedSeller(null);
      // Clear draft so it doesn't override
      window.sessionStorage.removeItem(POS_DRAFT_STORAGE_KEY);
      hasRestoredDraftRef.current = true;
      // Clear the state so it doesn't re-apply on re-render
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, navigate, location.pathname]);

  useEffect(() => {
    const unsubscribe = offlineService.onOnlineStatusChange(setIsOnline);
    return unsubscribe;
  }, []);

  useEffect(() => {
    const fetchCreditBalance = async () => {
      if (selectedCustomer?.id) {
        const { data } = await supabase
          .from('customers')
          .select('credit_balance, is_campaign')
          .eq('id', selectedCustomer.id)
          .single();
        setCustomerCreditBalance(data?.credit_balance || 0);
        setIsCampaignCustomer(Boolean((data as { is_campaign?: boolean } | null)?.is_campaign));
      } else {
        setCustomerCreditBalance(0);
        setIsCampaignCustomer(false);
      }
    };
    fetchCreditBalance();
  }, [selectedCustomer?.id]);


  useEffect(() => {
    const loadSession = async () => {
      try {
        await offlineService.initDB();
        const openSession = await posService.getOpenSession();
        setSession(openSession);
        if (openSession) {
          await offlineService.saveCurrentSession({
            id: openSession.id,
            user_id: openSession.user_id,
            opened_at: openSession.opened_at,
            opening_balance: openSession.opening_balance,
            status: 'open',
          });
        }
      } catch (error) {
        console.error('Error loading session:', error);
      } finally {
        setIsLoading(false);
      }
    };
    loadSession();
  }, []);

  // Real-time cash totals (deposits / withdrawals / sales) for the current session
  useEffect(() => {
    if (!session?.id) {
      setCashTotals({ deposits: 0, withdrawals: 0, sales: 0 });
      return;
    }
    const sessionId = session.id;

    const recompute = async () => {
      try {
        const txs = await posService.getTransactionsBySession(sessionId);
        let deposits = 0, withdrawals = 0, sales = 0;
        for (const t of txs) {
          const amt = Number(t.amount) || 0;
          if (t.type === 'deposit') deposits += amt;
          else if (t.type === 'withdrawal') withdrawals += amt;
          else if (t.type === 'sale' && t.payment_method === 'cash') sales += amt;
        }
        setCashTotals({ deposits, withdrawals, sales });
      } catch (err) {
        console.error('Error loading cash totals:', err);
      }
    };

    recompute();

    const channel = supabase
      .channel(`pos_tx_${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pos_transactions', filter: `session_id=eq.${sessionId}` },
        () => recompute()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.id]);

  useEffect(() => {
    if (typeof window === 'undefined' || isLoading || !session || hasRestoredDraftRef.current) return;

    try {
      const rawDraft = window.sessionStorage.getItem(POS_DRAFT_STORAGE_KEY);
      if (!rawDraft) return;

      const draft = JSON.parse(rawDraft) as POSDraftState;
      if (!draft || draft.sessionId !== session.id) {
        window.sessionStorage.removeItem(POS_DRAFT_STORAGE_KEY);
        return;
      }

      const isValidStep = STEPS.some((step) => step.key === draft.currentStep);
      setCurrentStep(isValidStep ? draft.currentStep : 'sale-type');
      setSaleType(draft.saleType || 'varejo');
      setQuotePriceMode(draft.quotePriceMode || 'varejo');
      setSelectedSeller(draft.selectedSeller ?? null);
      setSelectedCustomer(draft.selectedCustomer ?? null);
      setActionTagIds(draft.actionTagIds ?? (draft.actionTagId ? [draft.actionTagId] : []));
      setCartItems(Array.isArray(draft.cartItems) ? draft.cartItems : []);
      setGeneralDiscount(
        draft.generalDiscount?.type
          ? draft.generalDiscount
          : { type: 'percentage', value: 0 }
      );
    } catch (error) {
      console.error('Error restoring POS draft:', error);
      window.sessionStorage.removeItem(POS_DRAFT_STORAGE_KEY);
    } finally {
      hasRestoredDraftRef.current = true;
    }
  }, [isLoading, session]);

  useEffect(() => {
    if (typeof window === 'undefined' || isLoading || !session || !hasRestoredDraftRef.current) return;

    const draft: POSDraftState = {
      sessionId: session.id,
      currentStep,
      saleType,
      quotePriceMode,
      selectedSeller,
      selectedCustomer,
      actionTagIds,
      cartItems,
      generalDiscount,
    };

    window.sessionStorage.setItem(POS_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  }, [
    isLoading,
    session,
    currentStep,
    saleType,
    quotePriceMode,
    selectedSeller,
    selectedCustomer,
    actionTagIds,
    cartItems,
    generalDiscount,
  ]);

  // Calculate totals
  const newItems = cartItems.filter(i => !i.is_return);
  const returnItems = cartItems.filter(i => i.is_return);
  const newSubtotal = newItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const returnSubtotal = returnItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const subtotal = newSubtotal;
  const itemDiscounts = newItems.reduce((sum, item) => sum + item.discount_amount, 0);
  const baseForGeneralDiscount = Math.max(0, subtotal - itemDiscounts);
  const rawGeneralDiscount = generalDiscount.type === 'percentage'
    ? baseForGeneralDiscount * (generalDiscount.value / 100)
    : generalDiscount.value;
  // TRAVA: desconto geral nunca pode exceder o subtotal menos descontos por item
  const generalDiscountAmount = Math.min(rawGeneralDiscount, baseForGeneralDiscount);
  // Descontos reais (apenas item + geral) — devoluções são contabilizadas à parte
  const discountsOnly = itemDiscounts + generalDiscountAmount;
  const totalDiscount = discountsOnly + returnSubtotal;
  // Saldo bruto: pode ser negativo quando devolução > novos (vira crédito ao cliente)
  const rawBalance = subtotal - totalDiscount;
  const totalBeforeCashback = Math.max(0, rawBalance);
  const cashbackDiscountAmount = cashbackDecision?.status === 'used' ? cashbackDecision.discountAmount : 0;
  const total = Math.max(0, totalBeforeCashback - cashbackDiscountAmount);
  // Diferença a devolver ao cliente (positiva quando devolução excede compras)
  const customerCredit = Math.max(0, -rawBalance);

  // O desconto confirmado não altera a base da regra; qualquer mudança real na venda exige nova confirmação.
  useEffect(() => {
    if (cashbackDecision?.autoTagId) {
      setActionTagIds((ids) => ids.filter((id) => id !== cashbackDecision.autoTagId));
    }
    setCashbackDecision(null);
  }, [selectedCustomer?.id, saleType, effectiveStoreId, totalBeforeCashback]);

  // For quotes and exchanges, use the selected quotePriceMode to determine pricing
  const effectivePriceType = (saleType === 'orcamento' || saleType === 'troca') ? quotePriceMode : saleType;

  const resolvePrice = useCallback((product: ProductResult): number => {
    switch (effectivePriceType) {
      case 'atacado':
        return product.wholesale_price ?? product.price;
      case 'exclusivo':
        return product.exclusive_price ?? product.price;
      case 'brinde':
        return 0;
      // 'troca' resolves via quotePriceMode above; falls through to default

      default:
        // Varejo: always use regular retail price
        return product.price;
    }
  }, [effectivePriceType]);

  const handleProductSelect = useCallback((product: ProductResult, variationId?: string) => {
    if (variationId) {
      const variation = product.variations.find((v) => v.id === variationId);
      if (!variation) return;

      const basePrice = variation.price ?? product.price;
      const variationPrice = (() => {
        switch (effectivePriceType) {
          case 'atacado':
            return variation.wholesale_price ?? product.wholesale_price ?? variation.price ?? product.price;
          case 'exclusivo':
            return variation.exclusive_price ?? product.exclusive_price ?? variation.price ?? product.price;
          case 'brinde':
            return 0;
          // 'troca' resolves via quotePriceMode above; falls through to default

          default:
            // Varejo: use regular retail price
            return variation.price ?? product.price;
        }
      })();

      // Determine available promotional price for this variation
      const availablePromoPrice = variation.promotional_price ?? product.promotional_price ?? null;
      const hasValidPromo = effectivePriceType === 'varejo' && availablePromoPrice != null && availablePromoPrice < basePrice;
      const isPromotional = false; // No longer auto-apply promo

      const existingItem = cartItems.find((item) => item.product_id === product.id && item.variation_id === variationId);
      if (existingItem) {
        setCartItems((items) =>
          items.map((item) =>
            item.id === existingItem.id
              ? { ...item, quantity: Math.min(item.quantity + 1, item.max_stock), total: item.unit_price * (item.quantity + 1) - item.discount_amount }
              : item
          )
        );
      } else {
        const label = variation.label || variation.sku || variationId.slice(0, 8);
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          variation_id: variationId,
          name: `${product.name} — ${label}`,
          sku: variation.sku || undefined,
          image_url: variation.image_url || product.image_url || null,
          unit_price: variationPrice,
          original_price: isPromotional ? basePrice : undefined,
          is_promotional: isPromotional || undefined,
          available_promotional_price: hasValidPromo ? availablePromoPrice! : undefined,
          quantity: 1,
          discount_amount: 0,
          total: variationPrice,
          max_stock: variation.stock,
          is_lagoona: product.is_lagoona || false,
          retail_price: variation.price ?? product.price,
          wholesale_price: variation.wholesale_price ?? product.wholesale_price ?? null,
          exclusive_price: variation.exclusive_price ?? product.exclusive_price ?? null,
        };
        setCartItems((items) => [...items, newItem]);
      }
    } else {
      const unitPrice = resolvePrice(product);
      const hasValidPromo = effectivePriceType === 'varejo' && product.promotional_price != null && product.promotional_price < product.price;
      const existingItem = cartItems.find((item) => item.product_id === product.id && !item.variation_id);

      if (existingItem) {
        setCartItems((items) =>
          items.map((item) =>
            item.id === existingItem.id
              ? { ...item, quantity: Math.min(item.quantity + 1, item.max_stock), total: item.unit_price * (item.quantity + 1) - item.discount_amount }
              : item
          )
        );
      } else {
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          name: product.name,
          image_url: product.image_url || null,
          unit_price: unitPrice,
          available_promotional_price: hasValidPromo ? product.promotional_price! : undefined,
          quantity: 1,
          discount_amount: 0,
          total: unitPrice,
          max_stock: product.stock,
          is_lagoona: product.is_lagoona || false,
          retail_price: product.price,
          wholesale_price: product.wholesale_price ?? null,
          exclusive_price: product.exclusive_price ?? null,
        };
        setCartItems((items) => [...items, newItem]);
      }
    }
  }, [cartItems, resolvePrice, effectivePriceType]);

  const handleUpdateQuantity = (itemId: string, quantity: number) => {
    if (quantity < 1) return;
    setCartItems((items) =>
      items.map((item) => {
        if (item.id !== itemId) return item;
        const newQty = Math.min(quantity, item.max_stock);
        return { ...item, quantity: newQty, total: item.unit_price * newQty - item.discount_amount };
      })
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setCartItems((items) => items.filter((item) => item.id !== itemId));
  };

  const handleApplyItemDiscount = (itemId: string, discountType: 'percentage' | 'fixed' | undefined, discountValue: number) => {
    setCartItems((items) =>
      items.map((item) => {
        if (item.id !== itemId) return item;
        const lineTotal = item.unit_price * item.quantity;
        const rawDiscount = discountType === 'percentage'
          ? lineTotal * (discountValue / 100)
          : discountValue;
        // TRAVA: desconto por item nunca pode exceder o valor da linha
        const discountAmount = Math.min(rawDiscount, lineTotal);
        return { ...item, discount_type: discountType, discount_value: discountValue, discount_amount: discountAmount, total: lineTotal - discountAmount };
      })
    );
  };

  const handleTogglePromoPrice = (itemId: string, usePromo: boolean) => {
    setCartItems((items) =>
      items.map((item) => {
        if (item.id !== itemId || !item.available_promotional_price) return item;
        const retailPrice = item.is_promotional ? (item.original_price ?? item.unit_price) : item.unit_price;
        const promoPrice = item.available_promotional_price;
        const newPrice = usePromo ? promoPrice : retailPrice;
        const newTotal = newPrice * item.quantity - item.discount_amount;
        return {
          ...item,
          unit_price: newPrice,
          original_price: usePromo ? retailPrice : undefined,
          is_promotional: usePromo || undefined,
          total: newTotal,
        };
      })
    );
  };

  const handleUpdatePrice = (itemId: string, newPrice: number) => {
    setCartItems((items) =>
      items.map((item) => {
        if (item.id !== itemId) return item;
        const lineTotal = newPrice * item.quantity;
        const rawDiscount = item.discount_type === 'percentage'
          ? lineTotal * ((item.discount_value || 0) / 100)
          : (item.discount_value || 0);
        const discountAmount = Math.min(rawDiscount, lineTotal);
        return {
          ...item,
          unit_price: newPrice,
          discount_amount: discountAmount,
          total: lineTotal - discountAmount,
        };
      })
    );
  };

  const handleChangePricingMode = useCallback((newMode: PricingMode) => {
    setSaleType(newMode);
    setCartItems((items) =>
      items.map((item) => {
        if (item.is_gift) return item;
        const retailPrice = item.retail_price ?? item.unit_price;
        let newPrice: number;
        switch (newMode) {
          case 'atacado':
            newPrice = item.wholesale_price ?? retailPrice;
            break;
          case 'exclusivo':
            newPrice = item.exclusive_price ?? retailPrice;
            break;
          default:
            newPrice = retailPrice;
        }
        const lineTotal = newPrice * item.quantity;
        const rawDiscount = item.discount_type === 'percentage'
          ? lineTotal * ((item.discount_value || 0) / 100)
          : (item.discount_value || 0);
        const discountAmount = Math.min(rawDiscount, lineTotal);
        return {
          ...item,
          unit_price: newPrice,
          is_promotional: undefined,
          original_price: undefined,
          discount_amount: discountAmount,
          total: lineTotal - discountAmount,
        };
      })
    );
    toast({
      title: 'Modalidade alterada',
      description: `Preços atualizados para ${newMode === 'varejo' ? 'Varejo' : newMode === 'atacado' ? 'Atacado' : 'Exclusivo'}`,
    });
  }, [toast]);

  const handleAddGiftItem = useCallback((product: ProductResult, variationId?: string) => {
    if (variationId) {
      const variation = product.variations.find(v => v.id === variationId);
      if (!variation) return;
      const label = variation.label || variation.sku || variationId.slice(0, 8);
      const existingItem = cartItems.find(item => item.product_id === product.id && item.variation_id === variationId && item.is_gift);
      if (existingItem) {
        setCartItems(items => items.map(item =>
          item.id === existingItem.id
            ? { ...item, quantity: Math.min(item.quantity + 1, item.max_stock), total: 0 }
            : item
        ));
      } else {
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          variation_id: variationId,
          name: `${product.name} — ${label}`,
          sku: variation.sku || undefined,
          image_url: variation.image_url || product.image_url || null,
          unit_price: 0,
          quantity: 1,
          discount_amount: 0,
          total: 0,
          max_stock: variation.stock,
          is_lagoona: product.is_lagoona || false,
          is_gift: true,
        };
        setCartItems(items => [...items, newItem]);
      }
    } else {
      const existingItem = cartItems.find(item => item.product_id === product.id && !item.variation_id && item.is_gift);
      if (existingItem) {
        setCartItems(items => items.map(item =>
          item.id === existingItem.id
            ? { ...item, quantity: Math.min(item.quantity + 1, item.max_stock), total: 0 }
            : item
        ));
      } else {
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          name: product.name,
          image_url: product.image_url || null,
          unit_price: 0,
          quantity: 1,
          discount_amount: 0,
          total: 0,
          max_stock: product.stock,
          is_lagoona: product.is_lagoona || false,
          is_gift: true,
        };
        setCartItems(items => [...items, newItem]);
      }
    }
  }, [cartItems]);

  // Handle return product select (for exchange mode)
  const handleReturnProductSelect = useCallback((product: ProductResult, variationId?: string) => {
    if (variationId) {
      const variation = product.variations.find((v) => v.id === variationId);
      if (!variation) return;
      const basePrice = (() => {
        switch (effectivePriceType) {
          case 'atacado':
            return variation.wholesale_price ?? product.wholesale_price ?? variation.price ?? product.price;
          case 'exclusivo':
            return variation.exclusive_price ?? product.exclusive_price ?? variation.price ?? product.price;
          default:
            return variation.price ?? product.price;
        }
      })();
      const label = variation.label || variation.sku || variationId.slice(0, 8);

      const existingItem = cartItems.find((item) => item.product_id === product.id && item.variation_id === variationId && item.is_return);
      if (existingItem) {
        setCartItems((items) =>
          items.map((item) =>
            item.id === existingItem.id
              ? { ...item, quantity: item.quantity + 1, total: item.unit_price * (item.quantity + 1) }
              : item
          )
        );
      } else {
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          variation_id: variationId,
          name: `${product.name} — ${label}`,
          sku: variation.sku || undefined,
          image_url: variation.image_url || product.image_url || null,
          unit_price: basePrice,
          quantity: 1,
          discount_amount: 0,
          total: basePrice,
          max_stock: 9999, // No stock limit for returns
          is_return: true,
          retail_price: basePrice,
        };
        setCartItems((items) => [...items, newItem]);
      }
    } else {
      const basePrice = resolvePrice(product);
      const existingItem = cartItems.find((item) => item.product_id === product.id && !item.variation_id && item.is_return);
      if (existingItem) {
        setCartItems((items) =>
          items.map((item) =>
            item.id === existingItem.id
              ? { ...item, quantity: item.quantity + 1, total: item.unit_price * (item.quantity + 1) }
              : item
          )
        );
      } else {
        const newItem: CartItem = {
          id: crypto.randomUUID(),
          product_id: product.id,
          name: product.name,
          image_url: product.image_url || null,
          unit_price: basePrice,
          quantity: 1,
          discount_amount: 0,
          total: basePrice,
          max_stock: 9999,
          is_return: true,
          retail_price: basePrice,
        };
        setCartItems((items) => [...items, newItem]);
      }
    }
  }, [cartItems, effectivePriceType, resolvePrice]);

  const handlePayment = async (method: 'cash' | 'card' | 'pix' | 'mixed' | 'boleto' | 'cheque', amountReceived?: number, paymentDetails?: Record<string, number>, saleDate?: string) => {
    if (cartItems.length === 0) return;
    // Guard against double-clicks / re-entrant calls
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;
    setIsProcessing(true);

    // If it's a quote, save to quotes table instead
    if (isQuoteType(saleType)) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Usuário não autenticado');

        // Extract quote validity from paymentDetails (set by PaymentStep)
        const details = (paymentDetails || {}) as Record<string, unknown>;
        const expiresAtRaw = details.__expires_at;
        const expires_at = typeof expiresAtRaw === 'string' ? expiresAtRaw : null;
        const cleanPaymentDetails: Record<string, unknown> = { ...details };
        delete cleanPaymentDetails.__expires_at;

        const quoteData = {
          local_id: offlineService.generateLocalId(),
          user_id: user.id,
          store_id: selectedSeller?.store_id || effectiveStoreId || null,
          customer_id: selectedCustomer?.id || null,
          customer_name: selectedCustomer?.name || null,
          customer_document: selectedCustomer?.document || null,
          customer_phone: selectedCustomer?.phone || null,
          items: cartItems.map((item) => ({
            product_id: item.product_id,
            variation_id: item.variation_id,
            name: item.name,
            sku: item.sku,
            image_url: item.image_url || null,
            quantity: item.quantity,
            unit_price: item.unit_price,
            discount_amount: item.discount_amount,
            total: item.total,
          })) as unknown as Record<string, unknown>[],
          subtotal,
          discount_type: generalDiscount.value > 0 ? generalDiscount.type : null,
          discount_value: generalDiscount.value,
          discount_amount: totalDiscount,
          total,
          payment_method: method,
          payment_details: cleanPaymentDetails,
          notes: selectedSeller ? `Vendedor: ${selectedSeller.full_name}` : null,
          status: 'pending',
          expires_at,
        };

        await supabase.from('quotes').insert(quoteData as never);

        // Deduct stock for quote reservation
        const { deductStockForQuote } = await import('@/services/quoteStockService');
        await deductStockForQuote(cartItems.map(item => ({
          product_id: item.product_id,
          variation_id: item.variation_id || null,
          quantity: item.quantity,
        })));

        toast({ title: 'Orçamento gerado!', description: `Total: R$ ${total.toFixed(2)}${selectedCustomer ? ` • Cliente: ${selectedCustomer.name}` : ''}` });
        resetWizard();
      } catch (error) {
        console.error('Error creating quote:', error);
        toast({ title: 'Erro ao gerar orçamento', variant: 'destructive' });
      } finally {
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
      return;
    }

    const isTiktokChannel = paymentDetails && (paymentDetails as Record<string, unknown>).channel === 'tiktok';
    const resolvedStoreId = isTiktokChannel
      ? TIKTOK_SHOP_STORE_ID
      : (selectedSeller?.store_id || effectiveStoreId || undefined);

    // For colaborador sales, the "customer" is actually a user profile (user_id),
    // not a row in the customers table. Avoid sending customer_id to prevent
    // foreign key violation against customers(id).
    const isColaboradorSale = saleType === 'colaborador';

    const saleData: CreateSaleData = {
      local_id: offlineService.generateLocalId(),
      session_id: session?.id,
      store_id: resolvedStoreId,
      seller_id: selectedSeller?.user_id,
      customer_id: isColaboradorSale ? undefined : selectedCustomer?.id,
      is_campaign: isCampaignCustomer,
      action_tag_ids: actionTagIds,
      cashback_reminder_id: cashbackDecision?.reminderId,
      cashback_notice_status: cashbackDecision?.status,
      cashback_discount_amount: cashbackDiscountAmount,
      customer_name: selectedCustomer?.name,
      customer_document: selectedCustomer?.document || undefined,
      items: cartItems.filter(i => !i.is_return).map((item) => ({
        product_id: item.product_id,
        variation_id: item.variation_id,
        name: item.name,
        sku: item.sku,
        image_url: item.image_url || null,
        quantity: item.quantity,
        unit_price: item.unit_price,
        original_price: item.original_price,
        is_promotional: item.is_promotional || false,
        is_lagoona: item.is_lagoona || false,
        is_gift: item.is_gift || false,
        discount_type: item.discount_type,
        discount_value: item.discount_value,
        discount_amount: item.discount_amount,
        total: item.total,
      })),
      // Include return items in metadata
      ...(returnItems.length > 0 ? {
        return_items: returnItems.map((item) => ({
          product_id: item.product_id,
          variation_id: item.variation_id,
          name: item.name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          total: item.total,
          is_return: true,
        })),
      } : {}),
      subtotal,
      discount_type: generalDiscount.value > 0 ? generalDiscount.type : undefined,
      discount_value: generalDiscount.value,
      discount_amount: totalDiscount + cashbackDiscountAmount,
      total,
      payment_method: method,
      payment_details: paymentDetails,
      amount_received: amountReceived,
      change_amount: amountReceived ? Math.max(0, amountReceived - total) : 0,
      notes: [
        selectedSeller ? `Vendedor: ${selectedSeller.full_name}` : '',
        isColaboradorSale && selectedCustomer ? `Colaborador: ${selectedCustomer.name}` : '',
        returnItems.length > 0 ? `TROCA - Devolvidos: ${returnItems.map(i => `${i.quantity}x ${i.name}`).join(', ')}` : '',
        cashbackDiscountAmount > 0 ? `Cashback aplicado: R$ ${cashbackDiscountAmount.toFixed(2)}` : '',
      ].filter(Boolean).join(' | ') || undefined,
      sale_date: saleDate,
      sale_type: saleType as 'varejo' | 'atacado' | 'exclusivo' | 'troca' | 'brinde' | 'colaborador' | 'cartao_presente',
    };

    try {
      let saleResult: any = null;
      if (isOnline) {
        saleResult = await posService.createSale(saleData);

        // Cartão Presente: credita saldo no cliente
        if (saleType === 'cartao_presente' && selectedCustomer?.id && total > 0) {
          const { data: cust } = await supabase
            .from('customers')
            .select('credit_balance')
            .eq('id', selectedCustomer.id)
            .single();
          const current = Number(cust?.credit_balance || 0);
          await supabase
            .from('customers')
            .update({ credit_balance: current + total })
            .eq('id', selectedCustomer.id);
        }

        
        // Restore stock for return items
        if (returnItems.length > 0) {
          for (const item of returnItems) {
            const storeId = selectedSeller?.store_id || effectiveStoreId;
            if (storeId) {
              let stockQuery = supabase
                .from('store_stock')
                .select('id, quantity')
                .eq('store_id', storeId)
                .eq('product_id', item.product_id);
              if (item.variation_id) {
                stockQuery = stockQuery.eq('variation_id', item.variation_id);
              } else {
                stockQuery = stockQuery.is('variation_id', null);
              }
              const { data: existingStock } = await stockQuery.maybeSingle();
              if (existingStock) {
                await supabase.from('store_stock').update({ quantity: existingStock.quantity + item.quantity }).eq('id', existingStock.id);
              } else {
                await supabase.from('store_stock').insert({ store_id: storeId, product_id: item.product_id, variation_id: item.variation_id || null, quantity: item.quantity });
              }
            }
            // Also update product-level stock
            const { data: product } = await supabase.from('products').select('stock').eq('id', item.product_id).single();
            if (product) {
              await supabase.from('products').update({ stock: product.stock + item.quantity }).eq('id', item.product_id);
            }
          }
        }
      } else {
        await offlineService.savePendingSale(saleData);
      }
      toast({ title: isExchangeMode ? 'Troca finalizada!' : 'Venda finalizada!', description: `Total: R$ ${total.toFixed(2)}${selectedCustomer ? ` • Cliente: ${selectedCustomer.name}` : ''}` });
      
      // Show fiscal receipt modal
      setCompletedSaleId(saleResult?.id || null);
      setCompletedSaleTotal(total);
      if (selectedCustomer) {
        // Fetch full customer data for pre-fill
        const { data: fullCustomer } = await supabase
          .from('customers')
          .select('name, document, email, phone, address, city, state, zip_code')
          .eq('id', selectedCustomer.id)
          .single();
        setCompletedCustomerData(fullCustomer || { name: selectedCustomer.name, document: selectedCustomer.document });
      } else {
        setCompletedCustomerData(null);
      }
      setFiscalModalOpen(true);
    } catch (error: any) {
      console.error('Error processing sale:', error);
      toast({
        title: 'Erro ao processar venda',
        description: error?.message || error?.details || 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  const resetWizard = () => {
    setCurrentStep('sale-type');
    setSaleType('varejo');
    setQuotePriceMode('varejo');
    setSelectedSeller(null);
    setSelectedCustomer(null);
    setActionTagIds([]);
    setCashbackDecision(null);
    setCustomerCreditBalance(0);
    setCartItems([]);
    setGeneralDiscount({ type: 'percentage', value: 0 });

    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(POS_DRAFT_STORAGE_KEY);
    }
  };

  const handleOpenSession = async (openingBalance: number, notes?: string) => {
    const newSession = await posService.openSession(openingBalance, notes, effectiveStoreId || undefined);
    setSession(newSession);
    resetWizard();
    await offlineService.saveCurrentSession({ id: newSession.id, user_id: newSession.user_id, opened_at: newSession.opened_at, opening_balance: newSession.opening_balance, status: 'open' });
    toast({ title: 'Caixa aberto!' });
  };

  const handleCloseSession = async (closingBalance: number, notes?: string) => {
    if (!session) return;
    await posService.closeSession(session.id, closingBalance, notes);
    setSession(null);
    resetWizard();
    await offlineService.clearCurrentSession();
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(POS_DRAFT_STORAGE_KEY);
      // Reset admin store choice so next session asks again
      if (canPickStore) {
        window.sessionStorage.removeItem(ADMIN_STORE_KEY);
        window.sessionStorage.removeItem(`${ADMIN_STORE_KEY}_name`);
        setAdminStoreId(null);
        setAdminStoreName(null);
      }
    }
    toast({ title: 'Caixa fechado!' });
  };

  const handleCashMovement = async (type: 'withdrawal' | 'deposit', amount: number, description?: string) => {
    if (!session) return;
    await posService.addTransaction(session.id, type, amount, description);
    // Optimistic update — realtime will reconcile
    setCashTotals(prev => ({
      ...prev,
      deposits: type === 'deposit' ? prev.deposits + amount : prev.deposits,
      withdrawals: type === 'withdrawal' ? prev.withdrawals + amount : prev.withdrawals,
    }));
    toast({ title: type === 'withdrawal' ? 'Sangria registrada' : 'Suprimento registrado' });
  };

  const stepIndex = STEPS.findIndex(s => s.key === currentStep);

  if (isLoading) {
    return <div className="h-screen flex items-center justify-center">Carregando...</div>;
  }

  if (!session) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 px-4">
        <DollarSign className="h-12 w-12 sm:h-16 sm:w-16 text-muted-foreground" />
        <h1 className="text-xl sm:text-2xl font-bold">Caixa Fechado</h1>
        <p className="text-muted-foreground text-center text-sm sm:text-base">Abra o caixa para iniciar as vendas</p>
        {canPickStore && pickedStoreValid && adminStoreName && (
          <Badge variant="secondary" className="gap-1">Loja: {adminStoreName}</Badge>
        )}
        <Button size="lg" onClick={() => setOpenSessionModal(true)} disabled={showAdminStorePicker}>Abrir Caixa</Button>
        <Button variant="ghost" onClick={() => navigate('/admin')}>Voltar ao Admin</Button>
        <OpenSessionModal open={openSessionModal} onOpenChange={setOpenSessionModal} onConfirm={handleOpenSession} />
        <AdminStoreSelectModal open={showAdminStorePicker} onSelect={handleAdminStorePicked} storeIds={isAdmin ? undefined : managedStoreIds} />
      </div>
    );
  }

  return (
    <POSLayout session={session} onOpenCashDrawer={() => setCashMovementModal(true)}>
      <div className="h-full flex flex-col">
        {/* Stepper */}
        <div className="border-b bg-card px-3 sm:px-6 py-2 sm:py-3 overflow-x-auto">
          <div className="flex items-center justify-between max-w-2xl mx-auto">
            {STEPS.map((step, index) => {
              const isCompleted = index < stepIndex;
              const isCurrent = index === stepIndex;

              // Show "Troca" label for exchange mode on products step
              if (step.key === 'products' && isExchangeMode) {
                return (
                  <div key={step.key} className="flex items-center gap-2">
                    <div className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border-2 transition-all',
                      isCompleted ? 'bg-primary border-primary text-primary-foreground' :
                      isCurrent ? 'border-primary text-primary bg-primary/10' :
                      'border-muted-foreground/30 text-muted-foreground'
                    )}>
                      {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                    </div>
                    <span className={cn('text-sm font-medium hidden sm:block', isCurrent ? 'text-primary' : isCompleted ? 'text-foreground' : 'text-muted-foreground')}>
                      Troca
                    </span>
                    {index < STEPS.length - 1 && <div className={cn('w-8 h-0.5 mx-2', isCompleted ? 'bg-primary' : 'bg-muted-foreground/20')} />}
                  </div>
                );
              }

              return (
                <div key={step.key} className="flex items-center gap-2">
                  <div className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border-2 transition-all',
                    isCompleted ? 'bg-primary border-primary text-primary-foreground' :
                    isCurrent ? 'border-primary text-primary bg-primary/10' :
                    'border-muted-foreground/30 text-muted-foreground'
                  )}>
                    {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                  </div>
                  <span className={cn('text-sm font-medium hidden sm:block', isCurrent ? 'text-primary' : isCompleted ? 'text-foreground' : 'text-muted-foreground')}>
                    {step.key === 'payment' && isQuoteMode ? 'Orçamento' : step.label}
                  </span>
                  {index < STEPS.length - 1 && <div className={cn('w-8 h-0.5 mx-2', isCompleted ? 'bg-primary' : 'bg-muted-foreground/20')} />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step content */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {currentStep === 'sale-type' && (
            <SaleTypeStep
              saleType={saleType}
              quotePriceMode={quotePriceMode}
              onQuotePriceModeSelect={(mode) => {
                if (mode !== quotePriceMode) {
                  setCartItems([]);
                  setGeneralDiscount({ type: 'percentage', value: 0 });
                }
                setQuotePriceMode(mode);
              }}
              onSelect={(type) => {
                if (type !== saleType) {
                  setCartItems([]);
                  setGeneralDiscount({ type: 'percentage', value: 0 });
                }
                setSaleType(type);
              }}
              onNext={() => setCurrentStep('seller')}
            />
          )}

          {currentStep === 'seller' && (
            <SellerStep
              selectedSeller={selectedSeller}
              onSelect={setSelectedSeller}
              onNext={() => setCurrentStep('customer')}
              onBack={() => setCurrentStep('sale-type')}
              posStoreId={effectiveStoreId}
            />
          )}

          {currentStep === 'customer' && (
            <CustomerStep
              selectedCustomer={selectedCustomer}
              onSelectCustomer={setSelectedCustomer}
              isCampaign={isCampaignCustomer}
              onCampaignChange={setIsCampaignCustomer}
              actionTagIds={actionTagIds}
              onActionTagsChange={setActionTagIds}
              saleType={saleType}
              onNext={() => setCurrentStep(isExchangeMode ? 'products' : 'products')}
              onBack={() => setCurrentStep('seller')}
            />
          )}

          {currentStep === 'products' && isGiftCardMode && (
            <GiftCardAmountStep
              selectedCustomer={selectedCustomer}
              initialAmount={cartItems[0]?.unit_price || 0}
              onBack={() => setCurrentStep('customer')}
              onConfirm={(amount) => {
                const giftItem: CartItem = {
                  id: crypto.randomUUID(),
                  product_id: null as unknown as string,
                  name: `Cartão Presente${selectedCustomer ? ` — ${selectedCustomer.name}` : ''}`,
                  image_url: null,
                  unit_price: amount,
                  quantity: 1,
                  discount_amount: 0,
                  total: amount,
                  max_stock: 9999,
                  retail_price: amount,
                };
                setCartItems([giftItem]);
                setGeneralDiscount({ type: 'percentage', value: 0 });
                setCurrentStep('payment');
              }}
            />
          )}

          {currentStep === 'products' && !isGiftCardMode && (
            <ProductsStep
              cartItems={cartItems}
              onProductSelect={handleProductSelect}
              onUpdateQuantity={handleUpdateQuantity}
              onRemoveItem={handleRemoveItem}
              onUpdatePrice={handleUpdatePrice}
              onApplyItemDiscount={handleApplyItemDiscount}
              onTogglePromoPrice={handleTogglePromoPrice}
              generalDiscount={generalDiscount}
              onApplyGeneralDiscount={(type, value) => setGeneralDiscount({ type, value })}
              subtotal={subtotal}
              discountAmount={discountsOnly}
              customerCredit={customerCredit}
              total={total}
              isOnline={isOnline}
              onNext={() => setCurrentStep('payment')}
              onBack={() => setCurrentStep('customer')}
              pricingMode={saleType as PricingMode}
              onChangePricingMode={handleChangePricingMode}
              showPricingModeSwitcher={!isExchangeMode && ['varejo', 'atacado', 'exclusivo', 'colaborador'].includes(saleType)}
              saleType={saleType}
              onReturnProductSelect={handleReturnProductSelect}
            />
          )}

          {currentStep === 'payment' && isQuoteMode && (
            <PaymentStep
              actionTagIds={actionTagIds}
              onActionTagsChange={setActionTagIds}
              cartItems={cartItems}
              subtotal={subtotal}
              discountAmount={discountsOnly}
              customerCredit={customerCredit}
              total={total}
              saleType={saleType}
              selectedSeller={selectedSeller}
              selectedCustomer={selectedCustomer}
              isProcessing={isProcessing}
              isAdmin={isAdmin}
              storeId={selectedSeller?.store_id || effectiveStoreId || undefined}
              totalBeforeCashback={totalBeforeCashback}
              cashbackDecision={cashbackDecision}
              onCashbackDecision={setCashbackDecision}
              onPayment={handlePayment}
              onBack={() => setCurrentStep('products')}
              onAddGiftItem={handleAddGiftItem}
            />
          )}

          {currentStep === 'payment' && !isQuoteMode && (
            <PaymentStep
              actionTagIds={actionTagIds}
              onActionTagsChange={setActionTagIds}
              cartItems={cartItems}
              subtotal={subtotal}
              discountAmount={discountsOnly}
              customerCredit={customerCredit}
              total={total}
              saleType={saleType}
              selectedSeller={selectedSeller}
              selectedCustomer={selectedCustomer}
              isProcessing={isProcessing}
              isAdmin={isAdmin}
              storeId={selectedSeller?.store_id || effectiveStoreId || undefined}
              totalBeforeCashback={totalBeforeCashback}
              cashbackDecision={cashbackDecision}
              onCashbackDecision={setCashbackDecision}
              onPayment={handlePayment}
              onBack={() => setCurrentStep('products')}
              onAddGiftItem={handleAddGiftItem}
            />
          )}
        </div>

        {/* Cash totals strip (real-time) */}
        <div className="px-2 pt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-card">
          <div className="rounded-md border p-2 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Abertura</div>
            <div className="text-sm font-semibold">
              {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(session.opening_balance)}
            </div>
          </div>
          <div className="rounded-md border p-2 text-center bg-green-500/10">
            <div className="text-[10px] uppercase text-green-700 dark:text-green-400">Suprimentos</div>
            <div className="text-sm font-semibold text-green-700 dark:text-green-400">
              + {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cashTotals.deposits)}
            </div>
          </div>
          <div className="rounded-md border p-2 text-center bg-destructive/10">
            <div className="text-[10px] uppercase text-destructive">Sangrias</div>
            <div className="text-sm font-semibold text-destructive">
              - {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cashTotals.withdrawals)}
            </div>
          </div>
          <div className="rounded-md border p-2 text-center bg-primary/10">
            <div className="text-[10px] uppercase text-primary">Saldo esperado</div>
            <div className="text-sm font-bold text-primary">
              {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                session.opening_balance + cashTotals.deposits - cashTotals.withdrawals + cashTotals.sales
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="p-2 border-t flex flex-wrap gap-2 bg-card">
          <Button variant="outline" size="sm" className="flex-1 min-w-[140px]" onClick={() => setCashMovementModal(true)}>
            <ArrowUpDown className="h-4 w-4 mr-1" /> Sangria/Suprimento
          </Button>
          <Button variant="outline" size="sm" className="flex-1 min-w-[100px]" onClick={resetWizard}>
            Nova Venda
          </Button>
          <Button variant="destructive" size="sm" className="flex-1 min-w-[100px]" onClick={() => setCloseSessionModal(true)}>Fechar Caixa</Button>
        </div>
      </div>

      <OpenSessionModal open={openSessionModal} onOpenChange={setOpenSessionModal} onConfirm={handleOpenSession} />
      <CloseSessionModal
        open={closeSessionModal}
        onOpenChange={setCloseSessionModal}
        expectedBalance={session.opening_balance + cashTotals.deposits - cashTotals.withdrawals + cashTotals.sales}
        onConfirm={handleCloseSession}
      />
      <CashMovementModal open={cashMovementModal} onOpenChange={setCashMovementModal} onConfirm={handleCashMovement} />
      <FiscalReceiptModal
        open={fiscalModalOpen}
        onOpenChange={setFiscalModalOpen}
        saleId={completedSaleId}
        customerData={completedCustomerData}
        total={completedSaleTotal}
        onComplete={resetWizard}
      />
      <AdminStoreSelectModal open={showAdminStorePicker} onSelect={handleAdminStorePicked} storeIds={isAdmin ? undefined : managedStoreIds} />
    </POSLayout>
  );
};

export default POSPage;
