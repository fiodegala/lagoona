import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Loader2, MessageCircle, Check, RotateCcw, Search, Eye, CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import AdminLayout from '@/components/AdminLayout';
import BlackReminderView from '@/components/BlackReminderView';
import { useBlackStores } from '@/components/BlackSettingsTabs';
import { VipGroupMessageTab, VipGroupViewersTab, useVipGroupSettings } from '@/components/VipGroupSettingsTabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatBRL, formatDateBR, whatsappLink } from '@/lib/cashback';
import { BLACK_PERIOD_OPTIONS, blackPeriodRange, type BlackPeriodKey } from '@/lib/black';
import { buildVipMessage, fetchVipInvites, setVipInviteStatus, VIP_PAGE_SIZE, type VipInvite } from '@/lib/vipGroup';

type Status = 'pending' | 'sent' | 'all';
const STATUS_LABEL = { pending: 'A convidar', sent: 'Convite enviado' } as const;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const keyToDate = (key: string) => {
  if (!DATE_KEY.test(key)) return undefined;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const InvitesTab = () => {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const { data: myViewer, isLoading: viewerLoading } = useQuery({
    queryKey: ['vip-group-viewer', user?.id],
    enabled: !!user && !isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from('vip_group_viewers').select('user_id').eq('user_id', user?.id || '').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const notReleased = !isAdmin && !viewerLoading && !myViewer;
  const { data: stores = [] } = useBlackStores();
  const { data: settings } = useVipGroupSettings();

  const status = (['pending', 'sent', 'all'].includes(params.get('status') || '') ? params.get('status') : 'pending') as Status;
  const storeId = params.get('loja') || 'all';
  const period = (BLACK_PERIOD_OPTIONS.some((option) => option.value === params.get('periodo')) ? params.get('periodo') : 'all') as BlackPeriodKey;
  const customFrom = DATE_KEY.test(params.get('de') || '') ? params.get('de')! : '';
  const customTo = DATE_KEY.test(params.get('ate') || '') ? params.get('ate')! : '';
  const search = params.get('busca') || '';
  const page = Math.max(1, Number.parseInt(params.get('pagina') || '1', 10) || 1);

  const setFilter = (changes: Record<string, string | null>) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (!('pagina' in changes)) next.delete('pagina');
    Object.entries(changes).forEach(([key, value]) => { if (value) next.set(key, value); else next.delete(key); });
    return next;
  }, { replace: true });

  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => {
    if (searchInput === search) return;
    const timer = setTimeout(() => setFilter({ busca: searchInput.trim() || null }), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const range = useMemo(
    () => period === 'custom' ? { from: customFrom, to: customTo } : blackPeriodRange(period),
    [period, customFrom, customTo],
  );
  const invalidRange = !!range.from && !!range.to && range.from > range.to;

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['vip-group-invites', user?.id, status, storeId, search, range.from, range.to, page],
    enabled: !!user && !notReleased && !invalidRange,
    queryFn: () => fetchVipInvites({
      status,
      storeId: storeId === 'all' ? undefined : storeId,
      search,
      dateFrom: range.from || undefined,
      dateTo: range.to || undefined,
      page,
    }),
  });
  const invites = data?.rows || [];
  const total = data?.total || 0;
  const pageCount = Math.max(1, Math.ceil(total / VIP_PAGE_SIZE));

  const [preview, setPreview] = useState<VipInvite | null>(null);
  const [previewMessage, setPreviewMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const openPreview = (invite: VipInvite) => {
    setPreview(invite);
    setPreviewMessage(buildVipMessage(settings, invite));
  };

  const mark = async (invite: VipInvite, next: 'pending' | 'sent') => {
    setSaving(true);
    try {
      await setVipInviteStatus(invite.customer_id, next);
      toast.success(next === 'sent' ? 'Convite marcado como enviado' : 'Convite reaberto');
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['vip-group-invites'] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar o convite.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Clientes para convidar</CardTitle>
        <CardDescription>Clientes com compras concluídas no período escolhido. Cada cliente aparece uma única vez.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notReleased && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            Você ainda não foi liberado para enviar convites. Peça a um administrador para ativar seu nome em <strong>Grupo VIP → Quem envia</strong>.
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar cliente, telefone ou CPF/CNPJ" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          </div>
          <Select value={period} onValueChange={(value) => setFilter({ periodo: value === 'all' ? null : value, de: null, ate: null })}>
            <SelectTrigger className="w-[180px]" aria-label="Período das compras"><SelectValue /></SelectTrigger>
            <SelectContent>{BLACK_PERIOD_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>
          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              {[{ key: 'de', value: customFrom, label: 'De' }, { key: 'ate', value: customTo, label: 'Até' }].map((field) => (
                <Popover key={field.key}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn('w-[135px] justify-start text-left font-normal', !field.value && 'text-muted-foreground')}>
                      <CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(keyToDate(field.value)!, 'dd/MM/yyyy') : field.label}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={keyToDate(field.value)} onSelect={(date) => setFilter({ [field.key]: date ? format(date, 'yyyy-MM-dd') : null })} locale={ptBR} initialFocus className="p-3 pointer-events-auto" />
                  </PopoverContent>
                </Popover>
              ))}
            </div>
          )}
          <Select value={storeId} onValueChange={(value) => setFilter({ loja: value === 'all' ? null : value })}>
            <SelectTrigger className="w-[190px]" aria-label="Loja"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todas as lojas</SelectItem>{stores.map((store) => <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={status} onValueChange={(value) => setFilter({ status: value === 'pending' ? null : value })}>
            <SelectTrigger className="w-[180px]" aria-label="Situação do convite"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="pending">A convidar</SelectItem><SelectItem value="sent">Convites enviados</SelectItem><SelectItem value="all">Todos</SelectItem></SelectContent>
          </Select>
        </div>

        {invalidRange && <p role="alert" className="text-sm text-destructive">A data inicial deve ser anterior à data final.</p>}
        <p className="text-sm text-muted-foreground">{total} cliente(s) nesta seleção. Clique no cliente para ver a mensagem.</p>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : isError ? (
          <div className="text-center py-8 space-y-3"><p role="alert" className="text-destructive">Não foi possível carregar os clientes.</p><Button variant="outline" onClick={() => void refetch()}>Tentar novamente</Button></div>
        ) : (
          <>
            <div className={cn('overflow-x-auto rounded-md border', isFetching && 'opacity-60')}>
              <Table>
                <TableHeader><TableRow><TableHead>Última compra</TableHead><TableHead>Cliente</TableHead><TableHead>Loja</TableHead><TableHead className="text-right">Compras</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
                <TableBody>
                  {invites.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Nenhum cliente encontrado para este período.</TableCell></TableRow>}
                  {invites.map((invite) => {
                    const link = whatsappLink(invite.customer_phone, buildVipMessage(settings, invite));
                    return (
                      <TableRow key={invite.customer_id} className="cursor-pointer" onClick={() => openPreview(invite)}>
                        <TableCell className="whitespace-nowrap">{formatDateBR(invite.last_purchase_at)}<div className="text-xs text-muted-foreground">{formatBRL(invite.last_purchase_total)}</div></TableCell>
                        <TableCell><div className="font-medium">{invite.customer_name}</div><div className="text-xs text-muted-foreground">{invite.customer_phone || 'sem telefone'}</div></TableCell>
                        <TableCell>{invite.store_name || '—'}</TableCell>
                        <TableCell className="text-right">{invite.purchase_count}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{formatBRL(invite.purchases_total)}</TableCell>
                        <TableCell>
                          <Badge variant={invite.status === 'pending' ? 'default' : 'secondary'}>{STATUS_LABEL[invite.status]}</Badge>
                          {invite.sent_at && <div className="text-xs text-muted-foreground mt-1">em {formatDateBR(invite.sent_at)}</div>}
                        </TableCell>
                        <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" onClick={() => openPreview(invite)} title="Ver mensagem" aria-label={`Ver convite de ${invite.customer_name}`}><Eye className="h-4 w-4" /></Button>
                            {link && <Button size="icon" variant="ghost" asChild title="Abrir WhatsApp"><a href={link} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${invite.customer_name}`}><MessageCircle className="h-4 w-4" /></a></Button>}
                            {invite.status === 'pending'
                              ? <Button size="sm" variant="outline" disabled={saving} onClick={() => void mark(invite, 'sent')}><Check className="h-4 w-4 mr-1" /> Enviado</Button>
                              : <Button size="sm" variant="ghost" disabled={saving} onClick={() => void mark(invite, 'pending')}><RotateCcw className="h-4 w-4 mr-1" /> Reabrir</Button>}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {pageCount > 1 && (
              <div className="flex items-center justify-end gap-2 text-sm">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setFilter({ pagina: page > 2 ? String(page - 1) : null })}><ChevronLeft className="h-4 w-4 mr-1" /> Anterior</Button>
                <span className="text-muted-foreground">Página {Math.min(page, pageCount)} de {pageCount}</span>
                <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setFilter({ pagina: String(page + 1) })}>Próxima <ChevronRight className="h-4 w-4 ml-1" /></Button>
              </div>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><Crown className="h-5 w-5 text-primary" /> Convite para o Grupo VIP</DialogTitle>
                <DialogDescription>Envie pelo WhatsApp e depois marque como enviado.</DialogDescription>
              </DialogHeader>
              <BlackReminderView
                reminder={preview}
                message={previewMessage}
                onMessageChange={setPreviewMessage}
                imageUrl={settings?.image_url || null}
                campaignLabel="Grupo VIP"
                fileBaseName="convite-grupo-vip-fio-de-gala"
                onMarkSent={preview.status === 'pending' ? () => void mark(preview, 'sent') : undefined}
                markSentLabel="Convite enviado"
                saving={saving}
                footer={<div className="flex justify-between"><Button variant="ghost" size="sm" onClick={() => setPreviewMessage(buildVipMessage(settings, preview))}><RotateCcw className="h-4 w-4 mr-1" /> Restaurar mensagem</Button><Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Fechar</Button></div>}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};

const VipGroupInvites = () => {
  const { isAdmin } = useAuth();
  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Crown className="h-6 w-6 text-primary" /> Grupo VIP</h1>
          <p className="text-muted-foreground">Convide pelo WhatsApp os clientes que já compraram para entrar no Grupo VIP da Fio de Gala.</p>
        </div>
        <Tabs defaultValue="convites">
          <TabsList><TabsTrigger value="convites">Convites</TabsTrigger>{isAdmin && <TabsTrigger value="mensagem">Mensagem</TabsTrigger>}{isAdmin && <TabsTrigger value="usuarios">Quem envia</TabsTrigger>}</TabsList>
          <TabsContent value="convites"><InvitesTab /></TabsContent>
          {isAdmin && <TabsContent value="mensagem"><VipGroupMessageTab /></TabsContent>}
          {isAdmin && <TabsContent value="usuarios"><VipGroupViewersTab /></TabsContent>}
        </Tabs>
      </div>
    </AdminLayout>
  );
};

export default VipGroupInvites;
