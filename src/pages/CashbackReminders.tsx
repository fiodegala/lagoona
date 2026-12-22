import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Loader2, MessageCircle, Check, RotateCcw, Save, Search, Eye, History, Trash2, CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import OldSalesCashbackDialog from '@/components/OldSalesCashbackDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CashbackReminderView from '@/components/CashbackReminderView';
import { toast } from 'sonner';
import AdminLayout from '@/components/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  buildCashbackMessage,
  DEFAULT_CASHBACK_TEMPLATE,
  DEFAULT_OLD_SALES_TEMPLATE,
  templateForReminder,
  formatBRL,
  formatDateBR,
  whatsappLink,
  cashbackValue,
  cashbackMinNextPurchase,
  type CashbackReminder,
} from '@/lib/cashback';

const SALE_TYPES = [
  { value: 'varejo', label: 'Varejo' },
  { value: 'atacado', label: 'Atacado' },
  { value: 'exclusivo', label: 'Exclusivo' },
];

const STATUS_LABEL: Record<string, string> = { pending: 'Pendente', sent: 'Enviado', inactive: 'Inativo', cancelled: 'Venda cancelada', used: 'Cashback utilizado' };

type PeriodKey = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'custom';

const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: 'all', label: 'Todo o período' },
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'week', label: 'Essa semana' },
  { value: 'month', label: 'Este mês' },
  { value: 'last_month', label: 'Mês passado' },
  { value: 'custom', label: 'Personalizado' },
];

const toISODate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const periodRange = (period: PeriodKey, customFrom?: Date, customTo?: Date): { from: string; to: string } => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (period) {
    case 'today':
      return { from: toISODate(today), to: toISODate(today) };
    case 'yesterday': {
      const y = new Date(today); y.setDate(y.getDate() - 1);
      return { from: toISODate(y), to: toISODate(y) };
    }
    case 'week': {
      const start = new Date(today);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // segunda-feira
      return { from: toISODate(start), to: toISODate(today) };
    }
    case 'month':
      return { from: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)), to: toISODate(today) };
    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: toISODate(start), to: toISODate(end) };
    }
    case 'custom':
      return { from: customFrom ? toISODate(customFrom) : '', to: customTo ? toISODate(customTo) : '' };
    default:
      return { from: '', to: '' };
  }
};

interface Store { id: string; name: string; }

const useStores = () =>
  useQuery({
    queryKey: ['cashback-stores'],
    queryFn: async () => {
      const { data } = await supabase.from('stores').select('id, name').eq('is_active', true).order('name');
      return (data || []) as Store[];
    },
  });

const useTemplate = () =>
  useQuery({
    queryKey: ['cashback-settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('cashback_settings').select('*').eq('id', 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

/* ---------------- Avisos ---------------- */
export const RemindersTab = () => {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const { data: myViewer, isLoading: viewerLoading } = useQuery({
    queryKey: ['cashback-viewer', user?.id],
    enabled: !!user && !isAdmin,
    queryFn: async () => {
      const { data } = await supabase.from('cashback_viewers').select('user_id, all_stores, store_ids').eq('user_id', user!.id).maybeSingle();
      return data;
    },
  });
  const notReleased = !isAdmin && !viewerLoading && !myViewer;
  const { data: stores = [] } = useStores();
  const { data: settings } = useTemplate();
  const [status, setStatus] = useState('pending');
  const [storeId, setStoreId] = useState('all');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [customFrom, setCustomFrom] = useState<Date | undefined>();
  const [customTo, setCustomTo] = useState<Date | undefined>();
  const [preview, setPreview] = useState<CashbackReminder | null>(null);
  const [previewMessage, setPreviewMessage] = useState('');
  const [previewSaving, setPreviewSaving] = useState(false);
  const [oldSalesOpen, setOldSalesOpen] = useState(false);
  const tpl = (r: CashbackReminder) => templateForReminder(r, settings);
  const canCreate = isAdmin || (!!myViewer && (myViewer.all_stores || (myViewer.store_ids || []).length > 0));
  const allowedStoreIds = isAdmin || myViewer?.all_stores ? null : (myViewer?.store_ids || []);

  const openPreview = (r: CashbackReminder) => {
    setPreview(r);
    setPreviewMessage(buildCashbackMessage(tpl(r), r));
  };

  const deleteReminder = async (r: CashbackReminder) => {
    if (!window.confirm(`Excluir o aviso de cashback de ${r.customer_name}?`)) return;
    const { error } = await supabase.rpc('delete_manual_cashback_reminder', { _reminder_id: r.id });
    if (error) return toast.error(error.message);
    toast.success('Aviso excluído');
    queryClient.invalidateQueries({ queryKey: ['cashback-reminders-admin'] });
    queryClient.invalidateQueries({ queryKey: ['cashback-due-reminders'] });
    queryClient.invalidateQueries({ queryKey: ['cashback-old-sales'] });
  };

  const { data: reminders = [], isLoading } = useQuery({
    queryKey: ['cashback-reminders-admin', status, storeId],
    queryFn: async () => {
      let q = supabase.from('cashback_reminders').select('*').order('sale_date', { ascending: false }).limit(1000);
      if (status === 'used') q = q.not('redeemed_sale_id', 'is', null);
      else if (status === 'inactive') q = q.eq('notice_inactive', true).neq('status', 'cancelled').is('redeemed_sale_id', null);
      else if (status !== 'all') {
        q = q.eq('status', status).is('redeemed_sale_id', null);
        if (status !== 'cancelled') q = q.eq('notice_inactive', false);
      }
      if (storeId !== 'all') q = q.eq('store_id', storeId);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as CashbackReminder[];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    const { from, to } = periodRange(period, customFrom, customTo);
    return reminders.filter((r) => {
      const day = (r.sale_date || '').slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (!term) return true;
      return (
        (r.customer_name || '').toLowerCase().includes(term) ||
        (digits && ((r.customer_phone || '').replace(/\D/g, '').includes(digits) || (r.customer_document || '').replace(/\D/g, '').includes(digits)))
      );
    });
  }, [reminders, search, period, customFrom, customTo]);

  const totals = useMemo(() => ({
    count: filtered.length,
    cashback: filtered.reduce((s, r) => s + Number(r.cashback_value || 0), 0),
  }), [filtered]);

  const setReminderStatus = async (r: CashbackReminder, next: 'sent' | 'pending' | 'inactive') => {
    const { error } = await supabase.rpc('set_cashback_reminder_status', { _reminder_id: r.id, _status: next });
    if (error) { toast.error(error.message); return false; }
    toast.success(next === 'inactive' ? 'Aviso inativado' : next === 'sent' ? 'Marcado como enviado' : 'Aviso reaberto');
    queryClient.invalidateQueries({ queryKey: ['cashback-reminders-admin'] });
    queryClient.invalidateQueries({ queryKey: ['cashback-due-reminders'] });
    return true;
  };

  const markPreviewSent = async () => {
    if (!preview) return;
    setPreviewSaving(true);
    const ok = await setReminderStatus(preview, 'sent');
    setPreviewSaving(false);
    if (ok) setPreview(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Avisos de cashback</CardTitle>
          <CardDescription>
            Cada venda do PDV com cliente cadastrado gera um aviso. Sem telefone ou com problema de contato? Marque como inativo para retirar dos pendentes e do pop-up, sem cancelar o cashback do cliente.
          </CardDescription>
        </div>
        {canCreate && (
          <Button variant="outline" onClick={() => setOldSalesOpen(true)} className="shrink-0">
            <History className="h-4 w-4 mr-2" /> Cashback de compras antigas
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {notReleased && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            Você ainda não foi liberado para ver os clientes de cashback. Peça a um administrador para ligar seu nome em <strong>Cashback → Quem recebe</strong> e marcar suas lojas.
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar cliente, telefone ou CPF" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[170px]" aria-label="Situação do aviso"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="sent">Enviados</SelectItem>
              <SelectItem value="inactive">Inativos</SelectItem>
              <SelectItem value="used">Cashbacks utilizados</SelectItem>
              <SelectItem value="cancelled">Vendas canceladas</SelectItem>
              <SelectItem value="all">Todos</SelectItem>
            </SelectContent>
          </Select>
          <Select value={storeId} onValueChange={setStoreId}>
            <SelectTrigger className="w-[190px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as lojas</SelectItem>
              {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PERIOD_OPTIONS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn('w-[130px] justify-start text-left font-normal', !customFrom && 'text-muted-foreground')}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {customFrom ? format(customFrom, 'dd/MM/yyyy') : 'De'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={customFrom} onSelect={setCustomFrom} locale={ptBR} initialFocus className={cn('p-3 pointer-events-auto')} />
                </PopoverContent>
              </Popover>
              <span className="text-xs text-muted-foreground">até</span>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn('w-[130px] justify-start text-left font-normal', !customTo && 'text-muted-foreground')}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {customTo ? format(customTo, 'dd/MM/yyyy') : 'Até'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={customTo} onSelect={setCustomTo} locale={ptBR} initialFocus className={cn('p-3 pointer-events-auto')} />
                </PopoverContent>
              </Popover>
            </div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Clique no cliente para ver como o pop-up vai aparecer. • {totals.count} aviso(s) • {formatBRL(totals.cashback)} em cashback
        </p>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Compra</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Loja</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Cashback</TableHead>
                  <TableHead>Válido até</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Nenhum aviso encontrado.</TableCell></TableRow>
                )}
                {filtered.map((r) => {
                  const link = whatsappLink(r.customer_phone, buildCashbackMessage(tpl(r), r));
                  return (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => openPreview(r)} title="Ver como fica o pop-up">
                      <TableCell className="whitespace-nowrap">{formatDateBR(r.sale_date)}</TableCell>
                      <TableCell>
                        <div className="font-medium">{r.customer_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.customer_phone || 'sem telefone'}
                          {r.source === 'sale_manual' && <Badge variant="outline" className="ml-2">Compra antiga</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>{r.store_name}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">{formatBRL(r.sale_total)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap font-semibold">{formatBRL(r.cashback_value)}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDateBR(r.expires_at)}</TableCell>
                      <TableCell>
                        <Badge variant={r.redeemed_sale_id ? 'default' : r.status === 'pending' ? 'default' : r.status === 'sent' ? 'secondary' : 'outline'}>
                          {r.redeemed_sale_id ? STATUS_LABEL.used : r.status === 'cancelled' ? STATUS_LABEL.cancelled : r.notice_inactive ? STATUS_LABEL.inactive : STATUS_LABEL[r.status]}
                        </Badge>
                        {r.redeemed_at && <div className="text-xs text-muted-foreground mt-0.5">Usado em {formatDateBR(r.redeemed_at)}</div>}
                        {!r.redeemed_at && r.sent_at && <div className="text-xs text-muted-foreground mt-0.5">{formatDateBR(r.sent_at)}</div>}
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => openPreview(r)} title="Ver pop-up" aria-label={`Ver pop-up de ${r.customer_name}`}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          {link && r.status !== 'cancelled' && !r.notice_inactive && !r.redeemed_sale_id && (
                            <Button size="icon" variant="ghost" asChild title="Abrir WhatsApp">
                              <a href={link} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /></a>
                            </Button>
                          )}
                          {r.status === 'pending' && !r.notice_inactive && !r.redeemed_sale_id && (
                            <Button size="sm" variant="outline" onClick={() => setReminderStatus(r, 'sent')}>
                              <Check className="h-4 w-4 mr-1" /> Enviado
                            </Button>
                          )}
                          {r.status !== 'cancelled' && !r.notice_inactive && !r.redeemed_sale_id && (
                            <Button size="sm" variant="outline" onClick={() => setReminderStatus(r, 'inactive')}>
                              Inativar
                            </Button>
                          )}
                          {(r.status === 'sent' || r.notice_inactive) && r.status !== 'cancelled' && !r.redeemed_sale_id && (
                            <Button size="sm" variant="ghost" onClick={() => setReminderStatus(r, 'pending')}>
                              <RotateCcw className="h-4 w-4 mr-1" /> Reabrir
                            </Button>
                          )}
                          {isAdmin && r.source === 'sale_manual' && !r.redeemed_sale_id && (
                            <Button size="icon" variant="ghost" onClick={() => deleteReminder(r)} title="Excluir aviso" aria-label={`Excluir aviso de ${r.customer_name}`}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={!!preview} onOpenChange={(v) => { if (!v) setPreview(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {preview && (
            <>
              <div className="-mt-2 mb-1 rounded-md border border-dashed bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground text-center">
                Pré-visualização • é assim que o aviso aparece para quem recebe
                {(preview.status !== 'pending' || preview.notice_inactive) && <> • este aviso está <strong>{preview.notice_inactive && preview.status !== 'cancelled' ? 'inativo' : STATUS_LABEL[preview.status]?.toLowerCase()}</strong></>}
              </div>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Gift className="h-5 w-5 text-primary" />
                  Cashback para avisar no WhatsApp
                </DialogTitle>
                <DialogDescription>1 cliente para avisar</DialogDescription>
              </DialogHeader>
              <CashbackReminderView
                reminder={preview}
                message={previewMessage}
                onMessageChange={setPreviewMessage}
                onMarkSent={preview.status === 'pending' && !preview.notice_inactive && !preview.redeemed_sale_id ? markPreviewSent : undefined}
                saving={previewSaving}
                footer={
                  <div className="flex justify-between">
                    <Button variant="ghost" size="sm" onClick={() => setPreviewMessage(buildCashbackMessage(tpl(preview), preview))}>
                      <RotateCcw className="h-4 w-4 mr-1" /> Restaurar mensagem
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Fechar</Button>
                  </div>
                }
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      {canCreate && (
        <OldSalesCashbackDialog
          open={oldSalesOpen}
          onOpenChange={setOldSalesOpen}
          stores={stores}
          allowedStoreIds={allowedStoreIds}
          settings={settings}
        />
      )}
    </Card>
  );
};

/* ---------------- Regras ---------------- */
const RulesTab = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: settings, isLoading } = useTemplate();
  const [form, setForm] = useState({
    enabled: true, percent: '10', min_sale_value: '0', min_use_value: '150', validity_days: '30',
    min_use_mode: 'proportional', max_cover_percent: '15',
    sale_types: ['varejo'] as string[], message_template: DEFAULT_CASHBACK_TEMPLATE, old_sales_message_template: DEFAULT_OLD_SALES_TEMPLATE,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setForm({
      enabled: settings.enabled,
      percent: String(settings.percent),
      min_sale_value: String(settings.min_sale_value),
      min_use_value: String(settings.min_use_value),
      min_use_mode: settings.min_use_mode,
      max_cover_percent: String(settings.max_cover_percent),
      validity_days: String(settings.validity_days),
      sale_types: settings.sale_types || [],
      message_template: settings.message_template,
      old_sales_message_template: settings.old_sales_message_template || DEFAULT_OLD_SALES_TEMPLATE,
    });
  }, [settings]);

  const toNum = (v: string) => Number(String(v).replace(',', '.'));

  const save = async () => {
    const percent = toNum(form.percent);
    const minSale = toNum(form.min_sale_value);
    const minUse = toNum(form.min_use_value);
    const cover = toNum(form.max_cover_percent);
    if (form.min_use_mode === 'proportional' && !(cover > 0 && cover <= 100)) return toast.error('O limite da próxima compra precisa ficar entre 0 e 100%.');
    const days = Math.round(toNum(form.validity_days));
    if (!(percent > 0 && percent <= 100)) return toast.error('O percentual precisa ficar entre 0 e 100.');
    if (!(minSale >= 0) || !(minUse >= 0)) return toast.error('Valores mínimos inválidos.');
    if (!(days >= 1)) return toast.error('A validade precisa ser de pelo menos 1 dia.');
    if (form.sale_types.length === 0) return toast.error('Escolha pelo menos uma modalidade.');
    setSaving(true);
    const { error } = await supabase.from('cashback_settings').upsert({
      id: 1, enabled: form.enabled, percent, min_sale_value: minSale, min_use_value: minUse, min_use_mode: form.min_use_mode, max_cover_percent: form.min_use_mode === 'proportional' ? cover : (settings?.max_cover_percent ?? 15), validity_days: days,
      sale_types: form.sale_types, message_template: form.message_template || DEFAULT_CASHBACK_TEMPLATE,
      old_sales_message_template: form.old_sales_message_template || DEFAULT_OLD_SALES_TEMPLATE,
      updated_at: new Date().toISOString(), updated_by: user?.id ?? null,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Regras salvas. Valem para as próximas vendas.');
    queryClient.invalidateQueries({ queryKey: ['cashback-settings'] });
    queryClient.invalidateQueries({ queryKey: ['cashback-template'] });
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const pct = toNum(form.percent) || 0;
  const exampleCash = cashbackValue(1000, pct);
  const exampleMin = form.min_use_mode === 'proportional'
    ? cashbackMinNextPurchase(exampleCash, toNum(form.max_cover_percent) || 15)
    : toNum(form.min_use_value);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Regras do cashback</CardTitle>
        <CardDescription>
          As regras valem para as vendas feitas depois de salvar. Os avisos que já existem mantêm as regras do dia da compra.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 max-w-2xl">
        <div className="flex items-center gap-3">
          <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} id="cb-enabled" />
          <Label htmlFor="cb-enabled">Gerar avisos de cashback nas novas vendas</Label>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Cashback (% do valor da compra)</Label>
            <Input inputMode="decimal" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Validade (dias após a compra)</Label>
            <Input inputMode="numeric" value={form.validity_days} onChange={(e) => setForm({ ...form, validity_days: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Compra mínima para usar o cashback</Label>
            <Select value={form.min_use_mode} onValueChange={(v) => setForm({ ...form, min_use_mode: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="proportional">Proporcional ao cashback</SelectItem>
                <SelectItem value="fixed">Valor fixo</SelectItem>
              </SelectContent>
            </Select>
            {form.min_use_mode === 'proportional' ? (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">O cashback cobre no máximo (% da próxima compra)</Label>
                <Input inputMode="decimal" value={form.max_cover_percent} onChange={(e) => setForm({ ...form, max_cover_percent: e.target.value })} />
                <p className="text-xs text-muted-foreground">Arredondado para cima em reais inteiros.</p>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Usar em compras acima de (R$)</Label>
                <Input inputMode="decimal" value={form.min_use_value} onChange={(e) => setForm({ ...form, min_use_value: e.target.value })} />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Compra mínima para gerar (R$)</Label>
            <Input inputMode="decimal" value={form.min_sale_value} onChange={(e) => setForm({ ...form, min_sale_value: e.target.value })} />
            <p className="text-xs text-muted-foreground">Use 0 para gerar em qualquer valor.</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Modalidades que geram cashback</Label>
          <div className="flex flex-wrap gap-4">
            {SALE_TYPES.map((t) => (
              <label key={t.value} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.sale_types.includes(t.value)}
                  onCheckedChange={(v) => setForm({
                    ...form,
                    sale_types: v ? [...form.sale_types, t.value] : form.sale_types.filter((x) => x !== t.value),
                  })}
                />
                {t.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Trocas, brindes, vendas canceladas e "Consumidor Final" nunca geram.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Mensagem do WhatsApp</Label>
          <Textarea rows={6} value={form.message_template} onChange={(e) => setForm({ ...form, message_template: e.target.value })} />
          <p className="text-xs text-muted-foreground">
            Campos automáticos: {'{nome}'}, {'{nome_completo}'}, {'{loja}'}, {'{data_compra}'}, {'{valor_compra}'}, {'{cashback}'}, {'{compra_minima}'}, {'{validade}'}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Mensagem do WhatsApp para compras antigas</Label>
          <Textarea rows={6} value={form.old_sales_message_template} onChange={(e) => setForm({ ...form, old_sales_message_template: e.target.value })} />
          <p className="text-xs text-muted-foreground">
            Usada nos avisos criados em "Cashback de compras antigas", para clientes que compraram antes do cashback existir. Mesmos campos automáticos.
          </p>
        </div>
        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
          Exemplo: uma compra de {formatBRL(1000)} gera {formatBRL(exampleCash)} de cashback, para usar em compras a partir de {formatBRL(exampleMin)}, válido por {form.validity_days} dias.
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
          Salvar regras
        </Button>
      </CardContent>
    </Card>
  );
};

/* ---------------- Quem recebe ---------------- */
interface Viewer { user_id: string; all_stores: boolean; store_ids: string[]; }

const ViewersTab = () => {
  const queryClient = useQueryClient();
  const { data: stores = [] } = useStores();

  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['cashback-staff'],
    queryFn: async () => {
      const { data: roles } = await supabase.from('user_roles').select('user_id');
      const ids = [...new Set((roles || []).map((r) => r.user_id))];
      if (ids.length === 0) return [];
      const { data: profiles } = await supabase.from('profiles').select('user_id, full_name').in('user_id', ids);
      return (profiles || [])
        .map((p) => ({ user_id: p.user_id, name: p.full_name || 'Sem nome' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },
  });

  const { data: viewers = [] } = useQuery({
    queryKey: ['cashback-viewers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('cashback_viewers').select('user_id, all_stores, store_ids');
      if (error) throw error;
      return (data || []) as Viewer[];
    },
  });

  const viewerMap = useMemo(() => new Map(viewers.map((v) => [v.user_id, v])), [viewers]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['cashback-viewers'] });
    queryClient.invalidateQueries({ queryKey: ['cashback-viewer'] });
  };

  const saveViewer = async (v: Viewer) => {
    const { error } = await supabase.from('cashback_viewers').upsert({ ...v, updated_at: new Date().toISOString() });
    if (error) return toast.error(error.message);
    refresh();
  };

  const toggleUser = async (userId: string, on: boolean) => {
    if (on) {
      await saveViewer({ user_id: userId, all_stores: true, store_ids: [] });
      toast.success('Usuário passa a receber os avisos');
    } else {
      const { error } = await supabase.from('cashback_viewers').delete().eq('user_id', userId);
      if (error) return toast.error(error.message);
      toast.success('Usuário não recebe mais os avisos');
      refresh();
    }
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quem recebe os avisos</CardTitle>
        <CardDescription>Ligue os usuários que devem ver o aviso e marque de quais lojas cada um vê as vendas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {staff.map((u) => {
          const v = viewerMap.get(u.user_id);
          return (
            <div key={u.user_id} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{u.name}</span>
                <Switch checked={!!v} onCheckedChange={(on) => toggleUser(u.user_id, on)} aria-label={`Avisos de cashback para ${u.name}`} />
              </div>
              {v && (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  <label className="flex items-center gap-2 font-medium">
                    <Checkbox checked={v.all_stores} onCheckedChange={(c) => saveViewer({ ...v, all_stores: !!c })} />
                    Todas as lojas
                  </label>
                  {!v.all_stores && stores.map((s) => (
                    <label key={s.id} className="flex items-center gap-2">
                      <Checkbox
                        checked={v.store_ids.includes(s.id)}
                        onCheckedChange={(c) => saveViewer({
                          ...v,
                          store_ids: c ? [...v.store_ids, s.id] : v.store_ids.filter((x) => x !== s.id),
                        })}
                      />
                      {s.name}
                    </label>
                  ))}
                  {!v.all_stores && v.store_ids.length === 0 && (
                    <span className="text-destructive text-xs">Marque pelo menos uma loja</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
};

interface CashbackRedemptionResult {
  sender_id: string | null;
  sender_name: string;
  sales_count: number;
  cashback_total: number;
  sales_total: number;
  last_redeemed_at: string | null;
}

export const CashbackResultsTab = () => {
  const { data: results = [], isLoading, isError } = useQuery({
    queryKey: ['cashback-redemption-results'],
    queryFn: async (): Promise<CashbackRedemptionResult[]> => {
      const { data, error } = await supabase.rpc('get_cashback_redemption_results');
      if (error) throw error;
      return (data || []) as CashbackRedemptionResult[];
    },
  });
  const totals = results.reduce((acc, r) => ({
    sales: acc.sales + Number(r.sales_count),
    cashback: acc.cashback + Number(r.cashback_total),
    revenue: acc.revenue + Number(r.sales_total),
  }), { sales: 0, cashback: 0, revenue: 0 });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resultados e comissões do cashback</CardTitle>
        <CardDescription>Vendas concluídas nas quais o vendedor confirmou e aplicou o cashback. A comissão fica atribuída a quem enviou a mensagem.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-muted/30 p-4"><div className="text-sm text-muted-foreground">Vendas com cashback</div><div className="text-2xl font-bold">{totals.sales}</div></div>
          <div className="rounded-lg border bg-muted/30 p-4"><div className="text-sm text-muted-foreground">Cashback aplicado</div><div className="text-2xl font-bold">{formatBRL(totals.cashback)}</div></div>
          <div className="rounded-lg border bg-muted/30 p-4"><div className="text-sm text-muted-foreground">Total das vendas</div><div className="text-2xl font-bold">{formatBRL(totals.revenue)}</div></div>
        </div>
        {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : isError ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">Não foi possível carregar os resultados do cashback.</div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead>Responsável pela mensagem</TableHead><TableHead className="text-right">Vendas</TableHead><TableHead className="text-right">Cashback aplicado</TableHead><TableHead className="text-right">Total das vendas</TableHead><TableHead>Último uso</TableHead></TableRow></TableHeader>
              <TableBody>
                {results.length === 0 ? <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nenhum cashback utilizado ainda.</TableCell></TableRow> : results.map((result) => (
                  <TableRow key={result.sender_id || 'sem-responsavel'}>
                    <TableCell className="font-medium">{result.sender_name}</TableCell>
                    <TableCell className="text-right">{result.sales_count}</TableCell>
                    <TableCell className="text-right">{formatBRL(Number(result.cashback_total))}</TableCell>
                    <TableCell className="text-right">{formatBRL(Number(result.sales_total))}</TableCell>
                    <TableCell>{result.last_redeemed_at ? formatDateBR(result.last_redeemed_at) : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

const CashbackReminders = () => {
  const { isAdmin } = useAuth();
  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Gift className="h-6 w-6 text-primary" /> Cashback</h1>
          <p className="text-muted-foreground">Lembretes para mandar o cashback dos clientes no WhatsApp.</p>
        </div>
        <Tabs defaultValue="avisos">
          <TabsList>
            <TabsTrigger value="avisos">Avisos</TabsTrigger>
            <TabsTrigger value="resultados">Resultados</TabsTrigger>
            {isAdmin && <TabsTrigger value="regras">Regras</TabsTrigger>}
            {isAdmin && <TabsTrigger value="usuarios">Quem recebe</TabsTrigger>}
          </TabsList>
          <TabsContent value="avisos"><RemindersTab /></TabsContent>
          <TabsContent value="resultados"><CashbackResultsTab /></TabsContent>
          {isAdmin && <TabsContent value="regras"><RulesTab /></TabsContent>}
          {isAdmin && <TabsContent value="usuarios"><ViewersTab /></TabsContent>}
        </Tabs>
      </div>
    </AdminLayout>
  );
};

export default CashbackReminders;
