import { useState, useMemo, useEffect, useRef } from 'react';
import logoEtiqueta from '@/assets/logo-etiqueta.png';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Receipt, Search, Eye, Calendar as CalendarIcon, DollarSign, TrendingUp, ShoppingBag, Printer, User, Phone, Mail, MapPin, FileText, Building2, Ban, Pencil, Check, X, Globe, Megaphone, Tag, Store } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { format, startOfDay, endOfDay, startOfWeek, startOfMonth, subDays } from 'date-fns';
import { computeDateRange, type PeriodFilter } from '@/lib/dateRange';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { auditService } from '@/services/auditService';
import EditPaymentMethodModal from '@/components/EditPaymentMethodModal';
import EditSaleItemsModal from '@/components/EditSaleItemsModal';
import { SaleActionTagSelect } from '@/components/SaleActionTags';
import { useSaleActionTags } from '@/hooks/useSaleActionTags';

const paymentMethodLabels: Record<string, string> = {
  cash: 'Dinheiro',
  card: 'Cartão',
  credit: 'Cartão de Crédito',
  debit: 'Cartão de Débito',
  pix: 'PIX',
  mixed: 'Misto',
  boleto: 'Boleto',
  cheque: 'Cheque',
  tiktok: 'TikTok Shop',
};

const Sales = () => {
  const { isAdmin, isManager, user, userStoreId, managedStoreIds, allowedMenus } = useAuth();
  const isMultiStoreManager = !isAdmin && isManager && managedStoreIds.length > 1;
  const queryClient = useQueryClient();
  const canCancel = isAdmin || isManager || allowedMenus.includes('sales-manage');
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [detailSale, setDetailSale] = useState<any>(null);
  const [detailCustomer, setDetailCustomer] = useState<any>(null);
  const [isLoadingCustomer, setIsLoadingCustomer] = useState(false);
  const [cancelSale, setCancelSale] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [editDate, setEditDate] = useState<Date | undefined>(undefined);
  const [editTime, setEditTime] = useState('');
  const [isSavingDate, setIsSavingDate] = useState(false);
  const [isConvertingToOrder, setIsConvertingToOrder] = useState(false);
  const [convertConfirm, setConvertConfirm] = useState<any>(null);
  const [logoBase64, setLogoBase64] = useState<string>('');
  const [sellerFilter, setSellerFilter] = useState('all');
  const [storeFilter, setStoreFilter] = useState('all');
  const [minValue, setMinValue] = useState('');
  const [maxValue, setMaxValue] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'az' | 'za' | 'highest' | 'lowest'>('newest');
  const [saleTypeFilter, setSaleTypeFilter] = useState<'all' | 'varejo' | 'atacado' | 'exclusivo'>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | 'presencial' | 'online'>('all');
  const [isEditingPayment, setIsEditingPayment] = useState(false);
  const [isEditingItems, setIsEditingItems] = useState(false);
  const [isSavingCampaign, setIsSavingCampaign] = useState(false);
  const [isSavingActionTag, setIsSavingActionTag] = useState(false);
  const { data: actionTags = [] } = useSaleActionTags();
  const actionTagMap = useMemo(() => new Map(actionTags.map(tag => [tag.id, tag])), [actionTags]);


  const handleToggleCampaign = async (value: boolean) => {
    if (!detailSale) return;
    setIsSavingCampaign(true);
    try {
      const { error } = await supabase
        .from('pos_sales')
        .update({ is_campaign: value } as never)
        .eq('id', detailSale.id);
      if (error) throw error;

      if (detailSale.customer_id) {
        await supabase
          .from('customers')
          .update({ is_campaign: value } as never)
          .eq('id', detailSale.customer_id);
      }

      setDetailSale({ ...detailSale, is_campaign: value });
      queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      toast.success(value ? 'Venda marcada como campanha' : 'Etiqueta de campanha removida');
    } catch (e: any) {
      toast.error('Erro ao atualizar etiqueta: ' + (e.message || ''));
    } finally {
      setIsSavingCampaign(false);
    }
  };

  const handleUpdateActionTag = async (actionTagIds: string[]) => {
    if (!detailSale || detailSale.status !== 'completed') return;
    setIsSavingActionTag(true);
    try {
      const { error } = await supabase.rpc('set_pos_sale_action_tags', {
        _sale_id: detailSale.id,
        _action_tag_ids: actionTagIds,
      });
      if (error) throw error;

      auditService.log({
        action: 'update_action_tag',
        entity_type: 'pos_sale',
        entity_id: detailSale.id,
        details: {
          old_action_tag_ids: detailSale.action_tag_ids ?? (detailSale.action_tag_id ? [detailSale.action_tag_id] : []),
          new_action_tag_ids: actionTagIds,
        },
      });

      setDetailSale((prev: any) => (prev ? { ...prev, action_tag_ids: actionTagIds, action_tag_id: actionTagIds[0] ?? null } : prev));
      queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      queryClient.invalidateQueries({ queryKey: ['action-tag-results'] });
      toast.success(actionTagIds.length ? 'Etiquetas da ação atualizadas' : 'Etiquetas da ação removidas');
    } catch (e: any) {
      toast.error('Erro ao atualizar etiqueta: ' + (e.message || ''));
    } finally {
      setIsSavingActionTag(false);
    }
  };


  const WEBSITE_STORE_ID = 'e0b8ebbc-1b3b-4aec-b5f7-6925762e6ea1';
  const saleItems = (items: any) => {
    try {
      if (Array.isArray(items)) return items;
      return JSON.parse(items);
    } catch {
      return [];
    }
  };

  const LAGOONA_STORE_ID = '5e76470a-609c-4e75-a8e3-1c663e66c076';

  // Fetch Lagoona product IDs to filter sales by item flag (Lagoona shares physical stock)
  const { data: lagoonaProductIds = new Set<string>() } = useQuery({
    queryKey: ['lagoona-product-ids'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id')
        .eq('is_lagoona', true);
      if (error) throw error;
      return new Set((data || []).map(p => p.id));
    },
  });

  const isLagoonaItem = (item: any) =>
    item?.is_lagoona === true || (!!item?.product_id && lagoonaProductIds.has(item.product_id));

  const getItemTotal = (item: any) => {
    const qty = Number(item?.quantity || item?.qty || 1);
    return Number(item?.total ?? ((item?.price ?? item?.unit_price ?? 0) * qty));
  };

  // Fetch stores for admin filter
  const { data: stores = [] } = useQuery({
    queryKey: ['stores-list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stores')
        .select('id, name, type')
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: isAdmin || isMultiStoreManager,
  });

  const getSaleOrigin = (sale: any) => sale?.payment_details?.sale_origin as 'online' | 'presencial' | undefined;

  // Fetch sellers (profiles + roles) for admin filter
  const { data: sellers = [] } = useQuery({
    queryKey: ['sellers-list'],
    queryFn: async () => {
      const { data: roles, error } = await supabase
        .from('user_roles')
        .select('user_id, role, store_id');
      if (error) throw error;
      const userIds = [...new Set(roles?.map(r => r.user_id) || [])];
      if (userIds.length === 0) return [];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name')
        .in('user_id', userIds);
      return (profiles || []).map(p => ({ user_id: p.user_id, full_name: p.full_name }));
    },
    enabled: isAdmin,
  });

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext('2d')?.drawImage(img, 0, 0);
      setLogoBase64(canvas.toDataURL('image/png'));
    };
    img.src = logoEtiqueta;
  }, []);

  const handleConvertToSiteOrder = async () => {
    const sale = convertConfirm;
    if (!sale || !user) return;
    setIsConvertingToOrder(true);
    try {
      const items = saleItems(sale.items);
      const customerEmail = detailCustomer?.email || sale.customer_document || 'pdv@loja.com';
      const customerName = detailCustomer?.name || sale.customer_name || 'Consumidor Final';

      // Create order in orders table
      const { data: order, error: orderErr } = await supabase
        .from('orders')
        .insert({
          customer_email: customerEmail,
          customer_name: customerName,
          customer_id: sale.customer_id || null,
          items: items as any,
          total: sale.total,
          payment_method: sale.payment_method,
          payment_status: 'paid',
          status: 'processing',
          store_id: WEBSITE_STORE_ID,
          notes: `Convertido da venda PDV #${sale.id.slice(0, 8)}. ${sale.notes || ''}`.trim(),
          created_at: sale.created_at,
        })
        .select()
        .single();
      if (orderErr) throw orderErr;

      // Update POS sale to point to website store
      const { error: updateErr } = await supabase
        .from('pos_sales')
        .update({ store_id: WEBSITE_STORE_ID } as any)
        .eq('id', sale.id);
      if (updateErr) throw updateErr;

      auditService.log({
        action: 'convert_to_site_order',
        entity_type: 'pos_sale',
        entity_id: sale.id,
        details: {
          order_id: order.id,
          total: sale.total,
          customer: customerName,
        },
      });

      setDetailSale({ ...sale, store_id: WEBSITE_STORE_ID });
      queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      toast.success(`Venda convertida em pedido do Site #${order.id.slice(0, 8)}`);
      setConvertConfirm(null);
    } catch (e: any) {
      toast.error('Erro ao converter: ' + (e.message || ''));
    } finally {
      setIsConvertingToOrder(false);
    }
  };

  // Fetch full customer data when opening detail
  const openSaleDetail = async (sale: any) => {
    setDetailSale(sale);
    setDetailCustomer(null);
    if (sale.customer_id) {
      setIsLoadingCustomer(true);
      try {
        const { data } = await supabase
          .from('customers')
          .select('*')
          .eq('id', sale.customer_id)
          .single();
        setDetailCustomer(data);
      } catch (e) {
        console.error('Erro ao buscar cliente:', e);
      } finally {
        setIsLoadingCustomer(false);
      }
    }
  };

  const handlePrint = () => {
    if (!detailSale) return;
    const items = saleItems(detailSale.items);
    const customerName = detailCustomer?.name || detailSale.customer_name || 'Consumidor Final';
    const customerDoc = detailCustomer?.document || detailSale.customer_document;
    const customerType = detailCustomer?.customer_type === 'pj' ? 'CNPJ' : 'CPF';

    let customerHtml = `<div><span class="label">Nome:</span> <span class="value">${customerName}</span></div>`;
    if (customerDoc) customerHtml += `<div><span class="label">${customerType}:</span> <span class="value">${customerDoc}</span></div>`;
    if (detailCustomer?.phone) customerHtml += `<div><span class="label">WhatsApp:</span> <span class="value">${detailCustomer.phone}</span></div>`;
    if (detailCustomer?.email) customerHtml += `<div><span class="label">E-mail:</span> <span class="value">${detailCustomer.email}</span></div>`;
    if (detailCustomer?.birthday) customerHtml += `<div><span class="label">Nascimento:</span> <span class="value">${format(new Date(detailCustomer.birthday + 'T12:00:00'), 'dd/MM/yyyy')}</span></div>`;
    if (detailCustomer?.customer_type === 'pj' && detailCustomer?.razao_social) customerHtml += `<div><span class="label">Razão Social:</span> <span class="value">${detailCustomer.razao_social}</span></div>`;
    if (detailCustomer?.customer_type === 'pj' && detailCustomer?.nome_fantasia) customerHtml += `<div><span class="label">Nome Fantasia:</span> <span class="value">${detailCustomer.nome_fantasia}</span></div>`;
    if (detailCustomer?.customer_type === 'pj' && detailCustomer?.inscricao_estadual) customerHtml += `<div><span class="label">Insc. Estadual:</span> <span class="value">${detailCustomer.inscricao_estadual}</span></div>`;
    if (detailCustomer?.address) {
      const addr = [detailCustomer.address, detailCustomer.city, detailCustomer.state].filter(Boolean).join(', ');
      customerHtml += `<div style="grid-column:span 2"><span class="label">Endereço:</span> <span class="value">${addr}${detailCustomer.zip_code ? ` - CEP: ${detailCustomer.zip_code}` : ''}</span></div>`;
    }

    const totalQuantity = items.reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0);
    const itemsRows = items.map((item: any) => {
      const unitPrice = Number(item.unit_price ?? item.price ?? 0);
      const itemTotal = Number(item.total ?? (item.quantity * unitPrice));
      return `<tr><td>${item.name}${item.sku ? ` (${item.sku})` : ''}</td><td class="text-right">${item.quantity}</td><td class="text-right">R$ ${unitPrice.toFixed(2)}</td><td class="text-right">R$ ${itemTotal.toFixed(2)}</td></tr>`;
    }).join('');
    const itemsFooter = `<tr style="font-weight:600;border-top:2px solid #333"><td>Total de Peças</td><td class="text-right">${totalQuantity}</td><td></td><td></td></tr>`;

    let totalsHtml = `<div class="row"><span>Subtotal</span><span>R$ ${Number(detailSale.subtotal).toFixed(2)}</span></div>`;
    if (Number(detailSale.discount_amount || 0) > 0) {
      totalsHtml += `<div class="row discount"><span>Desconto${detailSale.discount_type === 'percentage' ? ` (${detailSale.discount_value}%)` : ''}</span><span>-R$ ${Number(detailSale.discount_amount).toFixed(2)}</span></div>`;
    }
    totalsHtml += `<div class="row total-row"><span>Total</span><span>R$ ${Number(detailSale.total).toFixed(2)}</span></div>`;
    totalsHtml += `<div class="row"><span>Forma de pagamento</span><span>${paymentMethodLabels[detailSale.payment_method] || detailSale.payment_method}</span></div>`;
    if (detailSale.payment_method === 'cash' && detailSale.amount_received) {
      totalsHtml += `<div class="row"><span>Valor recebido</span><span>R$ ${Number(detailSale.amount_received).toFixed(2)}</span></div>`;
      totalsHtml += `<div class="row"><span>Troco</span><span>R$ ${Number(detailSale.change_amount || 0).toFixed(2)}</span></div>`;
    }

    const notesHtml = detailSale.notes ? `<div class="section"><div class="section-title">Observações</div><div class="notes">${detailSale.notes}</div></div>` : '';

    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) return;
    printWindow.document.write(`<!DOCTYPE html><html><head><title>Venda #${detailSale.id.slice(0, 8)}</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;padding:24px;color:#1a1a1a;font-size:13px}
        .header{text-align:center;margin-bottom:20px;border-bottom:2px solid #333;padding-bottom:12px}.header h1{font-size:18px;margin-bottom:4px}.header p{color:#666;font-size:12px}
        .section{margin-bottom:16px}.section-title{font-weight:bold;font-size:14px;margin-bottom:8px;border-bottom:1px solid #ddd;padding-bottom:4px}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px}.label{color:#666;font-size:11px}.value{font-weight:500}
        table{width:100%;border-collapse:collapse;margin-top:8px}th,td{padding:6px 8px;text-align:left;border-bottom:1px solid #eee;font-size:12px}th{background:#f5f5f5;font-weight:600}
        .text-right{text-align:right}.totals{margin-top:12px}.totals .row{display:flex;justify-content:space-between;padding:3px 0}
        .totals .total-row{font-weight:bold;font-size:15px;border-top:2px solid #333;padding-top:6px;margin-top:4px}.discount{color:#dc2626}
        .notes{background:#f9f9f9;padding:8px;border-radius:4px;margin-top:8px}@media print{body{padding:12px}}
      </style></head><body>
      <div class="header">${logoBase64 ? `<img src="${logoBase64}" alt="Logo" style="height:44px;margin:0 auto 8px;">` : ''}<h1>Comprovante de Venda</h1><p>ID: ${detailSale.id}</p><p>${format(new Date(detailSale.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p></div>
      <div class="section"><div class="section-title">Cliente</div><div class="grid">${customerHtml}</div></div>
      <div class="section"><div class="section-title">Itens</div><table><thead><tr><th>Produto</th><th class="text-right">Qtd</th><th class="text-right">Unit.</th><th class="text-right">Total</th></tr></thead><tbody>${itemsRows}${itemsFooter}</tbody></table></div>
      <div class="section totals">${totalsHtml}</div>
      ${notesHtml}
    </body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  };

  const handleCancelSale = async () => {
    if (!cancelSale || !user) return;
    setIsCancelling(true);
    try {
      const { error } = await supabase
        .from('pos_sales')
        .update({
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          cancelled_by: user.id,
          cancel_reason: cancelReason || null,
        } as any)
        .eq('id', cancelSale.id);
      if (error) throw error;

      // Restore stock for cancelled sale items
      const saleStoreId = cancelSale.store_id;
      const items = cancelSale.items as any[];
      if (saleStoreId && items && Array.isArray(items)) {
        for (const item of items) {
          const productId = item.product_id;
          const variationId = item.variation_id || null;
          const quantity = item.quantity || 1;
          if (!productId) continue;

          let stockQuery = supabase
            .from('store_stock')
            .select('id, quantity')
            .eq('store_id', saleStoreId)
            .eq('product_id', productId);

          if (variationId) {
            stockQuery = stockQuery.eq('variation_id', variationId);
          } else {
            stockQuery = stockQuery.is('variation_id', null);
          }

          const { data: stockRow } = await stockQuery.maybeSingle();
          if (stockRow) {
            await supabase
              .from('store_stock')
              .update({ quantity: stockRow.quantity + quantity, updated_at: new Date().toISOString() })
              .eq('id', stockRow.id);
          }
        }
        console.log(`Stock restored for cancelled sale ${cancelSale.id}`);
      }

      toast.success('Venda cancelada e estoque restaurado com sucesso');
      auditService.log({
        action: 'cancel',
        entity_type: 'pos_sale',
        entity_id: cancelSale.id,
        details: {
          total: cancelSale.total,
          customer: cancelSale.customer_name || 'Consumidor Final',
          reason: cancelReason || undefined,
          stock_restored: true,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      setCancelSale(null);
      setCancelReason('');
      if (detailSale?.id === cancelSale.id) setDetailSale(null);
    } catch (e: any) {
      toast.error('Erro ao cancelar venda: ' + (e.message || ''));
    } finally {
      setIsCancelling(false);
    }
  };

  const handleEditDate = () => {
    if (!detailSale) return;
    const d = new Date(detailSale.created_at);
    setEditDate(d);
    setEditTime(format(d, 'HH:mm'));
    setIsEditingDate(true);
  };

  const handleSaveDate = async () => {
    if (!detailSale || !editDate || !user) return;
    setIsSavingDate(true);
    try {
      const [hours, minutes] = editTime.split(':').map(Number);
      const newDate = new Date(editDate);
      newDate.setHours(hours || 0, minutes || 0, 0, 0);
      
      const { error } = await supabase
        .from('pos_sales')
        .update({ created_at: newDate.toISOString() } as any)
        .eq('id', detailSale.id);
      if (error) throw error;

      auditService.log({
        action: 'update_date',
        entity_type: 'pos_sale',
        entity_id: detailSale.id,
        details: {
          old_date: detailSale.created_at,
          new_date: newDate.toISOString(),
        },
      });

      setDetailSale({ ...detailSale, created_at: newDate.toISOString() });
      queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
      toast.success('Data da venda atualizada');
      setIsEditingDate(false);
    } catch (e: any) {
      toast.error('Erro ao atualizar data: ' + (e.message || ''));
    } finally {
      setIsSavingDate(false);
    }
  };

  const dateRange = useMemo(
    () => computeDateRange(periodFilter as PeriodFilter, customStart, customEnd),
    [periodFilter, customStart, customEnd],
  );

   const { data: sales = [], isLoading } = useQuery({
    queryKey: ['pos-sales', dateRange.start.toISOString(), dateRange.end.toISOString(), isAdmin, isManager, userStoreId, managedStoreIds.join(','), user?.id],
    queryFn: async () => {
      let query = supabase
        .from('pos_sales')
        .select('*')
        .gte('created_at', dateRange.start.toISOString())
        .lte('created_at', dateRange.end.toISOString())
        .order('created_at', { ascending: false });

      // Admin: vê tudo. Manager: vê a loja inteira. Vendedor: vê vendas registradas por ele OU atribuídas a ele.
      if (!isAdmin && !isManager && user?.id) {
        query = query.or(`user_id.eq.${user.id},seller_id.eq.${user.id}`);
      } else if (!isAdmin && isMultiStoreManager) {
        query = query.in('store_id', managedStoreIds);
      } else if (!isAdmin && userStoreId) {
        query = query.eq('store_id', userStoreId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const filteredSales = useMemo(() => {
    const min = parseFloat(minValue.replace(/\./g, '').replace(',', '.')) || 0;
    const max = parseFloat(maxValue.replace(/\./g, '').replace(',', '.')) || Infinity;

    const result = sales.reduce<any[]>((acc, s) => {
      const searchDigits = search.replace(/\D/g, '');
      const matchesSearch =
        s.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        s.customer_document?.toLowerCase().includes(search.toLowerCase()) ||
        (searchDigits.length >= 3 && (s.customer_document || '').replace(/\D/g, '').includes(searchDigits)) ||
        s.id.toLowerCase().includes(search.toLowerCase());

      const matchesSeller = sellerFilter === 'all' || s.user_id === sellerFilter || (s as any).seller_id === sellerFilter;
      const matchesSaleType = saleTypeFilter === 'all' || (s as any).sale_type === saleTypeFilter;
      const matchesChannel =
        channelFilter === 'all' ||
        (channelFilter === 'online' && s.store_id === WEBSITE_STORE_ID) ||
        (channelFilter === 'presencial' && s.store_id !== WEBSITE_STORE_ID);

      if (!matchesSearch || !matchesSeller || !matchesSaleType || !matchesChannel) return acc;

      const saleTotal = Number(s.total);
      if (saleTotal < min || saleTotal > max) return acc;

      // Lagoona store: filter by item flag, recompute total
      if (storeFilter === LAGOONA_STORE_ID) {
        const items = saleItems(s.items);
        const lagoonaItems = items.filter(isLagoonaItem);
        if (lagoonaItems.length === 0) return acc;
        const lagoonaTotal = lagoonaItems.reduce((sum: number, it: any) => sum + getItemTotal(it), 0);
        if (lagoonaTotal < min || lagoonaTotal > max) return acc;
        acc.push({ ...s, items: lagoonaItems, subtotal: lagoonaTotal, discount_amount: 0, total: lagoonaTotal });
        return acc;
      }

      // Other physical stores: include the entire sale (Lagoona items also count for the store where it was sold)
      if (storeFilter !== 'all' && storeFilter !== WEBSITE_STORE_ID && storeFilter !== LAGOONA_STORE_ID) {
        if (s.store_id !== storeFilter) return acc;
        acc.push(s);
        return acc;
      }

      if (storeFilter !== 'all' && s.store_id !== storeFilter) return acc;
      acc.push(s);
      return acc;
    }, []);

    switch (sortOrder) {
      case 'az':
        result.sort((a, b) => (a.customer_name || '').localeCompare(b.customer_name || '', 'pt-BR'));
        break;
      case 'za':
        result.sort((a, b) => (b.customer_name || '').localeCompare(a.customer_name || '', 'pt-BR'));
        break;
      case 'highest':
        result.sort((a, b) => Number(b.total) - Number(a.total));
        break;
      case 'lowest':
        result.sort((a, b) => Number(a.total) - Number(b.total));
        break;
      case 'oldest':
        result.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        break;
      case 'newest':
      default:
        result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
    }

    return result;
  }, [sales, search, sellerFilter, storeFilter, minValue, maxValue, sortOrder, saleTypeFilter, channelFilter]);


  const activeSales = filteredSales.filter(s => (s as any).status !== 'cancelled');
  const nonGiftSales = activeSales.filter(s => (s as any).sale_type !== 'brinde');
  const totalRevenue = nonGiftSales.reduce((sum, s) => sum + Number(s.total), 0);
  const totalDiscount = nonGiftSales.reduce((sum, s) => sum + Number(s.discount_amount || 0), 0);
  const avgTicket = nonGiftSales.length > 0 ? totalRevenue / nonGiftSales.length : 0;


  return (
    <AdminLayout>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Vendas</h1>
            <p className="text-muted-foreground mt-1">Histórico detalhado de vendas do PDV</p>
          </div>
          <div className="flex flex-wrap gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2"><Receipt className="h-4 w-4" />Exportar vendas</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 p-2 space-y-1">
              <p className="text-xs text-muted-foreground px-2 pb-1">Vendas do filtro atual, com itens, pagamentos e dados completos do cliente</p>
              {(['csv', 'xml', 'pdf'] as const).map((fmtType) => (
                <Button key={fmtType} variant="ghost" className="w-full justify-start" onClick={async () => {
                  if (!filteredSales.length) { toast.error('Nenhuma venda no filtro'); return; }
                  const t = toast.loading('Preparando exportação...');
                  try {
                    const ex = await import('@/services/salesExport');
                    const records = await ex.buildSaleRecords(filteredSales);
                    const name = `vendas-${format(dateRange.start, 'yyyy-MM-dd')}_a_${format(dateRange.end, 'yyyy-MM-dd')}`;
                    const sub = `Período: ${format(dateRange.start, 'dd/MM/yyyy')} a ${format(dateRange.end, 'dd/MM/yyyy')}`;
                    if (fmtType === 'csv') ex.exportSalesCSV(records, name);
                    else if (fmtType === 'xml') ex.exportSalesXML(records, name);
                    else ex.exportSalesPDF(records, name, sub);
                    toast.success(`${records.length} vendas exportadas`, { id: t });
                  } catch (e: any) {
                    toast.error('Erro ao exportar: ' + (e?.message || ''), { id: t });
                  }
                }}>
                  {fmtType.toUpperCase()}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2"><FileText className="h-4 w-4" />Exportar clientes</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-2 space-y-1">
              <p className="text-xs text-muted-foreground px-2 pb-1">Clientes das vendas do filtro atual</p>
              {(['csv', 'xml', 'pdf'] as const).map((fmtType) => (
                <Button key={fmtType} variant="ghost" className="w-full justify-start" onClick={async () => {
                  const ex = await import('@/services/salesCustomersExport');
                  const rows = await ex.buildCustomerRows(filteredSales);
                  if (!rows.length) { toast.error('Nenhum cliente identificado no filtro'); return; }
                  const name = `clientes-${format(new Date(), 'yyyy-MM-dd')}`;
                  const sub = `Período: ${format(dateRange.start, 'dd/MM/yyyy')} a ${format(dateRange.end, 'dd/MM/yyyy')}`;
                  if (fmtType === 'csv') ex.exportCSV(rows, name);
                  else if (fmtType === 'xml') ex.exportXML(rows, name);
                  else ex.exportPDF(rows, name, sub);
                  toast.success(`${rows.length} clientes exportados`);
                }}>
                  {fmtType.toUpperCase()}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardContent className="flex items-center gap-4 p-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <DollarSign className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Faturamento</p>
                <p className="text-xl font-bold">R$ {totalRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center gap-4 p-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <ShoppingBag className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total de Vendas</p>
                <p className="text-xl font-bold">{filteredSales.length}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center gap-4 p-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Ticket Médio</p>
                <p className="text-xl font-bold">R$ {avgTicket.toFixed(2)}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-4 flex-wrap">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por cliente, documento ou ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={periodFilter} onValueChange={setPeriodFilter}>
            <SelectTrigger className="w-[180px]">
              <CalendarIcon className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Hoje</SelectItem>
              <SelectItem value="yesterday">Ontem</SelectItem>
              <SelectItem value="week">Esta semana</SelectItem>
              <SelectItem value="month">Este mês</SelectItem>
              <SelectItem value="30days">Últimos 30 dias</SelectItem>
              <SelectItem value="custom">Personalizado</SelectItem>
            </SelectContent>
          </Select>
          {periodFilter === 'custom' && (
            <div className="flex items-center gap-2">
              <Input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="w-[160px]" />
              <span className="text-muted-foreground">até</span>
              <Input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="w-[160px]" />
            </div>
          )}
          {isMultiStoreManager && (
            <Select value={storeFilter} onValueChange={setStoreFilter}>
              <SelectTrigger className="w-[180px]">
                <Building2 className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Loja" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as minhas lojas</SelectItem>
                {stores.filter(store => managedStoreIds.includes(store.id)).map(store => (
                  <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {isAdmin && (
            <>
              <Select value={storeFilter} onValueChange={setStoreFilter}>
                <SelectTrigger className="w-[180px]">
                  <Building2 className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Loja" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as lojas</SelectItem>
                  {stores.map(store => (
                    <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sellerFilter} onValueChange={setSellerFilter}>
                <SelectTrigger className="w-[200px]">
                  <User className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Vendedor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os vendedores</SelectItem>
                  {sellers.map(seller => (
                    <SelectItem key={seller.user_id} value={seller.user_id}>{seller.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
          <div className="flex items-center gap-2">
            <Input
              placeholder="Valor mín."
              value={minValue}
              onChange={e => setMinValue(e.target.value)}
              className="w-[110px]"
            />
            <span className="text-muted-foreground">até</span>
            <Input
              placeholder="Valor máx."
              value={maxValue}
              onChange={e => setMaxValue(e.target.value)}
              className="w-[110px]"
            />
          </div>
          <Select value={saleTypeFilter} onValueChange={v => setSaleTypeFilter(v as any)}>
            <SelectTrigger className="w-[160px]">
              <Tag className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Modalidade" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas modalidades</SelectItem>
              <SelectItem value="varejo">Varejo</SelectItem>
              <SelectItem value="atacado">Atacado</SelectItem>
              <SelectItem value="exclusivo">Exclusivo</SelectItem>
            </SelectContent>
          </Select>
          <Select value={channelFilter} onValueChange={v => setChannelFilter(v as any)}>
            <SelectTrigger className="w-[160px]">
              <Store className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Canal" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos canais</SelectItem>
              <SelectItem value="presencial">Presencial</SelectItem>
              <SelectItem value="online">Online</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortOrder} onValueChange={v => setSortOrder(v as 'newest' | 'oldest' | 'az' | 'za' | 'highest' | 'lowest')}>
            <SelectTrigger className="w-[180px]">
              <TrendingUp className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Ordenar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Mais recentes</SelectItem>
              <SelectItem value="oldest">Mais antigas</SelectItem>
              <SelectItem value="az">Cliente A-Z</SelectItem>
              <SelectItem value="za">Cliente Z-A</SelectItem>
              <SelectItem value="highest">Maior valor</SelectItem>
              <SelectItem value="lowest">Menor valor</SelectItem>
            </SelectContent>
          </Select>
        </div>


        {/* Table */}
        {isLoading ? (
          <Card><CardContent className="py-16 text-center text-muted-foreground">Carregando vendas...</CardContent></Card>
        ) : filteredSales.length === 0 ? (
          <Card className="card-elevated">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <Receipt className="h-12 w-12 text-muted-foreground mb-4" />
              <CardTitle className="text-lg mb-2">Nenhuma venda encontrada</CardTitle>
              <CardDescription className="text-center">Não há vendas no período selecionado</CardDescription>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Venda</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Itens</TableHead>
                    <TableHead>Subtotal</TableHead>
                    <TableHead>Desconto</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSales.map(sale => {
                    const items = saleItems(sale.items);
                    const isCancelled = (sale as any).status === 'cancelled';
                    return (
                      <TableRow key={sale.id} className={isCancelled ? 'opacity-60' : ''}>
                        <TableCell className="font-mono text-xs">{sale.id.slice(0, 8)}...</TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">{sale.customer_name || 'Consumidor Final'}</p>
                            {sale.customer_document && (
                              <p className="text-xs text-muted-foreground">{sale.customer_document}</p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            {isCancelled ? (
                              <Badge variant="destructive" className="text-xs">Cancelada</Badge>
                            ) : (sale as any).sale_type === 'troca' ? (
                              <Badge variant="secondary" className="text-xs bg-amber-500/20 text-amber-700 border-amber-500/30">Troca</Badge>
                            ) : (sale as any).sale_type === 'brinde' ? (
                              <Badge variant="secondary" className="text-xs bg-purple-500/20 text-purple-700 border-purple-500/30">Brinde</Badge>
                            ) : (sale as any).sale_type === 'colaborador' ? (
                              <Badge variant="secondary" className="text-xs bg-blue-500/20 text-blue-700 border-blue-500/30">Colaborador</Badge>
                            ) : (
                              <Badge variant="default" className="text-xs bg-green-600">Concluída</Badge>
                            )}
                            {getSaleOrigin(sale) === 'online' ? (
                              <Badge variant="outline" className="text-[10px] gap-1 border-sky-500/40 text-sky-700 bg-sky-500/10">
                                <Globe className="h-2.5 w-2.5" /> Online
                              </Badge>
                            ) : getSaleOrigin(sale) === 'presencial' ? (
                              <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 bg-emerald-500/10">
                                Presencial
                              </Badge>
                            ) : null}
                            {(sale as any).is_campaign && (
                              <Badge variant="outline" className="text-[10px] gap-1 border-fuchsia-500/40 text-fuchsia-700 bg-fuchsia-500/10">
                                <Megaphone className="h-2.5 w-2.5" /> Campanha
                              </Badge>
                            )}
                            {(sale.action_tag_ids ?? (sale.action_tag_id ? [sale.action_tag_id] : [])).map((id: string) => actionTagMap.has(id) && (
                              <Badge key={id} variant="outline" className="text-[10px] gap-1">
                                <Tag className="h-2.5 w-2.5" /> {actionTagMap.get(id)?.name}
                              </Badge>
                            ))}

                          </div>
                        </TableCell>
                        <TableCell>
                          {(() => {
                            const totalPieces = items.reduce(
                              (acc: number, i: any) => acc + Number(i?.quantity ?? i?.qty ?? 1),
                              0
                            );
                            return (
                              <Badge variant="secondary" className="text-xs">
                                {totalPieces} {totalPieces === 1 ? 'item' : 'itens'}
                              </Badge>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-sm">R$ {Number(sale.subtotal).toFixed(2)}</TableCell>
                        <TableCell className="text-sm">
                          {Number(sale.discount_amount || 0) > 0 ? (
                            <span className="text-destructive">-R$ {Number(sale.discount_amount).toFixed(2)}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className={`font-medium ${isCancelled ? 'line-through text-muted-foreground' : ''}`}>
                          R$ {Number(sale.total).toFixed(2)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {paymentMethodLabels[sale.payment_method] || sale.payment_method}
                          </Badge>
                          {sale.coupon_code && (
                            <p className="text-[10px] text-muted-foreground mt-0.5">Cupom: {sale.coupon_code}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {format(new Date(sale.created_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button variant="outline" size="sm" onClick={() => openSaleDetail(sale)}>
                              <Eye className="h-3 w-3 mr-1" />
                              Detalhes
                            </Button>
                            {canCancel && !isCancelled && (
                              <Button variant="destructive" size="sm" onClick={() => setCancelSale(sale)}>
                                <Ban className="h-3 w-3 mr-1" />
                                Cancelar
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* Totals footer */}
        {filteredSales.length > 0 && (
          <div className="flex justify-end gap-6 text-sm">
            <span className="text-muted-foreground">
              Descontos: <strong className="text-destructive">-R$ {totalDiscount.toFixed(2)}</strong>
            </span>
            <span className="text-muted-foreground">
              Total: <strong className="text-foreground">R$ {totalRevenue.toFixed(2)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Sale Detail Modal */}
      <Dialog open={!!detailSale} onOpenChange={o => !o && setDetailSale(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <DialogTitle>Detalhes da Venda</DialogTitle>
              {detailSale && (detailSale as any).status === 'cancelled' && (
                <Badge variant="destructive">Cancelada</Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              {canCancel && detailSale && (detailSale as any).status !== 'cancelled' && detailSale.store_id !== WEBSITE_STORE_ID && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setConvertConfirm(detailSale)}>
                  <Globe className="h-4 w-4" /> Converter p/ Site
                </Button>
              )}
              {detailSale && detailSale.store_id === WEBSITE_STORE_ID && (
                <Badge variant="secondary" className="text-xs"><Globe className="h-3 w-3 mr-1" /> Pedido do Site</Badge>
              )}
              {canCancel && detailSale && (detailSale as any).status !== 'cancelled' && detailSale.store_id !== WEBSITE_STORE_ID && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setIsEditingItems(true)}>
                  <Pencil className="h-4 w-4" /> Editar itens
                </Button>
              )}
              {canCancel && detailSale && (detailSale as any).status !== 'cancelled' && (
                <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setCancelSale(detailSale)}>
                  <Ban className="h-4 w-4" /> Cancelar
                </Button>
              )}
              <Button variant="outline" size="sm" className="gap-1.5" onClick={handlePrint}>
                <Printer className="h-4 w-4" /> Imprimir
              </Button>
            </div>
          </DialogHeader>
          {detailSale && (
            <div className="flex-1 overflow-y-auto pr-2 space-y-4" style={{ maxHeight: 'calc(90vh - 100px)' }}>
              {/* Campaign tag */}
              <div className="flex items-center justify-between rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-3">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-fuchsia-600" />
                  <div>
                    <p className="text-sm font-medium">Cliente de campanha</p>
                    <p className="text-xs text-muted-foreground">Marque se esta venda veio de uma campanha</p>
                  </div>
                </div>
                <Switch
                  checked={Boolean((detailSale as any).is_campaign)}
                  disabled={!canCancel || isSavingCampaign}
                  onCheckedChange={handleToggleCampaign}
                />
              </div>

              {/* Action tag */}
              <div className="rounded-lg border p-3 space-y-1">
                <SaleActionTagSelect
                  value={detailSale.action_tag_ids ?? (detailSale.action_tag_id ? [detailSale.action_tag_id] : [])}
                  onChange={handleUpdateActionTag}
                  disabled={isSavingActionTag || detailSale.status !== 'completed'}
                />
                {detailSale.status !== 'completed' && (
                  <p className="text-xs text-muted-foreground">
                    A etiqueta da ação só pode ser alterada em vendas concluídas.
                  </p>
                )}
              </div>

              {/* Sale info */}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs">ID da Venda</p>
                  <p className="font-mono text-xs">{detailSale.id}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Data</p>
                  {isEditingDate ? (
                    <div className="space-y-2 mt-1">
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="sm" className="w-full justify-start text-left font-normal text-xs h-8">
                            <CalendarIcon className="h-3 w-3 mr-1.5" />
                            {editDate ? format(editDate, 'dd/MM/yyyy') : 'Selecionar data'}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={editDate}
                            onSelect={setEditDate}
                            initialFocus
                            className="p-3 pointer-events-auto"
                          />
                        </PopoverContent>
                      </Popover>
                      <Input
                        type="time"
                        value={editTime}
                        onChange={e => setEditTime(e.target.value)}
                        className="h-8 text-xs"
                      />
                      <div className="flex gap-1">
                        <Button size="sm" className="h-7 text-xs gap-1" onClick={handleSaveDate} disabled={isSavingDate}>
                          <Check className="h-3 w-3" /> {isSavingDate ? 'Salvando...' : 'Salvar'}
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setIsEditingDate(false)}>
                          <X className="h-3 w-3" /> Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <p>{format(new Date(detailSale.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}</p>
                      {canCancel && (
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleEditDate} title="Editar data">
                          <Pencil className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Pagamento</p>
                  <div className="flex items-center gap-1">
                    <Badge variant="outline" className="text-xs">
                      {paymentMethodLabels[detailSale.payment_method] || detailSale.payment_method}
                    </Badge>
                    {canCancel && detailSale.status !== 'cancelled' && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => setIsEditingPayment(true)}
                        title="Alterar forma de pagamento"
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </div>
                {detailSale.coupon_code && (
                  <div>
                    <p className="text-muted-foreground text-xs">Cupom</p>
                    <p>{detailSale.coupon_code}</p>
                  </div>
                )}
              </div>

              <Separator />

              {/* Customer info */}
              <div>
                <p className="font-medium mb-2 flex items-center gap-1.5 text-sm">
                  <User className="h-4 w-4" /> Dados do Cliente
                </p>
                {isLoadingCustomer ? (
                  <p className="text-sm text-muted-foreground">Carregando dados do cliente...</p>
                ) : detailCustomer ? (
                  <div className="border rounded-lg p-3 space-y-2 text-sm">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-muted-foreground text-xs">Nome</p>
                        <p className="font-medium">{detailCustomer.name}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Tipo</p>
                        <p className="flex items-center gap-1">
                          {detailCustomer.customer_type === 'pj' ? (
                            <><Building2 className="h-3 w-3" /> Pessoa Jurídica</>
                          ) : (
                            <><User className="h-3 w-3" /> Pessoa Física</>
                          )}
                        </p>
                      </div>
                      {detailCustomer.document && (
                        <div>
                          <p className="text-muted-foreground text-xs flex items-center gap-1"><FileText className="h-3 w-3" /> {detailCustomer.customer_type === 'pj' ? 'CNPJ' : 'CPF'}</p>
                          <p>{detailCustomer.document}</p>
                        </div>
                      )}
                      {detailCustomer.phone && (
                        <div>
                          <p className="text-muted-foreground text-xs flex items-center gap-1"><Phone className="h-3 w-3" /> WhatsApp</p>
                          <p>{detailCustomer.phone}</p>
                        </div>
                      )}
                      {detailCustomer.email && (
                        <div>
                          <p className="text-muted-foreground text-xs flex items-center gap-1"><Mail className="h-3 w-3" /> E-mail</p>
                          <p>{detailCustomer.email}</p>
                        </div>
                      )}
                      {detailCustomer.birthday && (
                        <div>
                          <p className="text-muted-foreground text-xs">Data de Nascimento</p>
                          <p>{format(new Date(detailCustomer.birthday + 'T12:00:00'), 'dd/MM/yyyy')}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.razao_social && (
                        <div>
                          <p className="text-muted-foreground text-xs">Razão Social</p>
                          <p>{detailCustomer.razao_social}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.nome_fantasia && (
                        <div>
                          <p className="text-muted-foreground text-xs">Nome Fantasia</p>
                          <p>{detailCustomer.nome_fantasia}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.inscricao_estadual && (
                        <div>
                          <p className="text-muted-foreground text-xs">Inscrição Estadual</p>
                          <p>{detailCustomer.inscricao_estadual}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.inscricao_municipal && (
                        <div>
                          <p className="text-muted-foreground text-xs">Inscrição Municipal</p>
                          <p>{detailCustomer.inscricao_municipal}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.responsavel_nome && (
                        <div>
                          <p className="text-muted-foreground text-xs">Responsável</p>
                          <p>{detailCustomer.responsavel_nome}</p>
                        </div>
                      )}
                      {detailCustomer.customer_type === 'pj' && detailCustomer.responsavel_telefone && (
                        <div>
                          <p className="text-muted-foreground text-xs">Tel. Responsável</p>
                          <p>{detailCustomer.responsavel_telefone}</p>
                        </div>
                      )}
                      {detailCustomer.profession && (
                        <div>
                          <p className="text-muted-foreground text-xs">Profissão</p>
                          <p>{detailCustomer.profession}</p>
                        </div>
                      )}
                      {detailCustomer.referral_source && (
                        <div>
                          <p className="text-muted-foreground text-xs">Como nos conheceu</p>
                          <p>{detailCustomer.referral_source}</p>
                        </div>
                      )}
                      {detailCustomer.external_id && (
                        <div>
                          <p className="text-muted-foreground text-xs">ID Externo</p>
                          <p>{detailCustomer.external_id}</p>
                        </div>
                      )}
                      {Number(detailCustomer.credit_balance || 0) > 0 && (
                        <div>
                          <p className="text-muted-foreground text-xs">Saldo de Crédito</p>
                          <p className="font-medium">R$ {Number(detailCustomer.credit_balance).toFixed(2)}</p>
                        </div>
                      )}
                      <div>
                        <p className="text-muted-foreground text-xs">Status</p>
                        <p>{detailCustomer.is_active ? 'Ativo' : 'Inativo'}</p>
                      </div>
                      {detailCustomer.created_at && (
                        <div>
                          <p className="text-muted-foreground text-xs">Cadastrado em</p>
                          <p>{format(new Date(detailCustomer.created_at), 'dd/MM/yyyy')}</p>
                        </div>
                      )}
                    </div>
                    {(detailCustomer.address || detailCustomer.city || detailCustomer.zip_code) && (
                      <div className="pt-2 border-t">
                        <p className="text-muted-foreground text-xs flex items-center gap-1 mb-1"><MapPin className="h-3 w-3" /> Endereço</p>
                        <p className="text-sm">
                          {[
                            detailCustomer.address,
                            detailCustomer.address_number && `nº ${detailCustomer.address_number}`,
                            detailCustomer.address_complement,
                            detailCustomer.neighborhood,
                            detailCustomer.city,
                            detailCustomer.state,
                          ].filter(Boolean).join(', ')}
                          {detailCustomer.zip_code && ` - CEP: ${detailCustomer.zip_code}`}
                        </p>
                      </div>
                    )}
                    {detailCustomer.notes && (
                      <div className="pt-2 border-t">
                        <p className="text-muted-foreground text-xs">Observações do Cliente</p>
                        <p className="text-sm whitespace-pre-wrap">{detailCustomer.notes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="border rounded-lg p-3 text-sm">
                    <p className="font-medium">{detailSale.customer_name || 'Consumidor Final'}</p>
                    {detailSale.customer_document && (
                      <p className="text-muted-foreground text-xs mt-1">{detailSale.customer_document}</p>
                    )}
                  </div>
                )}
              </div>

              <Separator />

              {/* Items */}
              <div>
                <p className="font-medium mb-2 text-sm">Itens da Venda</p>
                <div className="border rounded-lg divide-y">
                  {saleItems(detailSale.items).map((item: any, i: number) => (
                    <div key={i} className="flex items-center gap-3 p-3">
                      {item.image_url && (
                        <img src={item.image_url} alt={item.name} className="w-10 h-10 object-cover rounded" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.name}</p>
                        {item.variation && <p className="text-xs text-muted-foreground">{item.variation}</p>}
                        {item.sku && <p className="text-xs text-muted-foreground">SKU: {item.sku}</p>}
                      </div>
                      <div className="text-right text-sm">
                        <p>{item.quantity}x R$ {Number(item.unit_price ?? item.price ?? 0).toFixed(2)}</p>
                        {Number(item.discount_amount || 0) > 0 && (
                          <p className="text-xs text-destructive">-R$ {Number(item.discount_amount).toFixed(2)}</p>
                        )}
                        <p className="font-medium">R$ {Number(item.total ?? (item.quantity * Number(item.unit_price ?? item.price ?? 0))).toFixed(2)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="space-y-1 text-sm border-t pt-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>R$ {Number(detailSale.subtotal).toFixed(2)}</span>
                </div>
                {Number(detailSale.discount_amount || 0) > 0 && (
                  <div className="flex justify-between text-destructive">
                    <span>Desconto{detailSale.discount_type === 'percentage' ? ` (${detailSale.discount_value}%)` : ''}</span>
                    <span>-R$ {Number(detailSale.discount_amount).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base pt-1">
                  <span>Total</span>
                  <span>R$ {Number(detailSale.total).toFixed(2)}</span>
                </div>
                {detailSale.payment_method === 'cash' && detailSale.amount_received && (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Valor recebido</span>
                      <span>R$ {Number(detailSale.amount_received).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Troco</span>
                      <span>R$ {Number(detailSale.change_amount || 0).toFixed(2)}</span>
                    </div>
                  </>
                )}
              </div>

              {detailSale.notes && (
                <div className="text-sm">
                  <p className="text-muted-foreground">Observações</p>
                  <p>{detailSale.notes}</p>
                </div>
              )}
            </div>
          )}

        </DialogContent>
      </Dialog>
      {/* Cancel Sale Dialog */}
      <AlertDialog open={!!cancelSale} onOpenChange={o => { if (!o) { setCancelSale(null); setCancelReason(''); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar Venda</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja cancelar a venda #{cancelSale?.id?.slice(0, 8)}? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <label className="text-sm font-medium">Motivo do cancelamento (opcional)</label>
            <Textarea
              placeholder="Informe o motivo do cancelamento..."
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              rows={3}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isCancelling}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelSale}
              disabled={isCancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isCancelling ? 'Cancelando...' : 'Confirmar Cancelamento'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Convert to Site Order Dialog */}
      <AlertDialog open={!!convertConfirm} onOpenChange={o => { if (!o) setConvertConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Converter em Pedido do Site</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação criará um pedido na seção de Pedidos do Site e vinculará esta venda à loja "Site". Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConvertingToOrder}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConvertToSiteOrder}
              disabled={isConvertingToOrder}
            >
              {isConvertingToOrder ? 'Convertendo...' : 'Confirmar Conversão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Edit Payment Method Modal */}
      {detailSale && (
        <EditPaymentMethodModal
          open={isEditingPayment}
          onOpenChange={setIsEditingPayment}
          sale={detailSale}
          onUpdated={(updated) => {
            setDetailSale(updated);
            queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
          }}
        />
      )}
      {/* Edit Sale Items Modal */}
      {detailSale && (
        <EditSaleItemsModal
          open={isEditingItems}
          onOpenChange={setIsEditingItems}
          sale={detailSale}
          onUpdated={(updated) => {
            setDetailSale(updated);
            queryClient.invalidateQueries({ queryKey: ['pos-sales'] });
          }}
        />
      )}
    </AdminLayout>
  );
};

export default Sales;
