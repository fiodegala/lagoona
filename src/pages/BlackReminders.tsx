import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Zap, Loader2, MessageCircle, Check, RotateCcw, Search, Eye, CalendarIcon, ImagePlus, Upload, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import AdminLayout from '@/components/AdminLayout';
import BlackScriptView from '@/components/BlackScriptView';
import { BlackRulesTab, BlackViewersTab, useBlackSettings, useBlackStores } from '@/components/BlackSettingsTabs';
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
import {
  BLACK_PERIOD_OPTIONS,
  blackPeriodRange,
  buildBlackScriptMessage,
  blackStage,
  BLACK_STAGE_LABELS,
  setBlackScriptStep,
  type BlackScriptStep,
  fetchBlackReminders,
  saveBlackImage,
  uploadBlackImage,
  type BlackPeriodKey,
  type BlackReminder,
} from '@/lib/black';

const STATUS_LABEL = { pending: 'Em andamento', sent: 'Concluído' } as const;

const RemindersTab = () => {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const { data: myViewer, isLoading: viewerLoading } = useQuery({
    queryKey: ['black-viewer', user?.id],
    enabled: !!user && !isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from('black_viewers').select('user_id, all_stores, store_ids').eq('user_id', user?.id || '').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const notReleased = !isAdmin && !viewerLoading && !myViewer;
  const { data: stores = [] } = useBlackStores();
  const { data: settings } = useBlackSettings();
  const [status, setStatus] = useState<'pending' | 'sent' | 'all'>('pending');
  const [stageFilter, setStageFilter] = useState('all');
  const [storeId, setStoreId] = useState('all');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<BlackPeriodKey>('all');
  const [customFrom, setCustomFrom] = useState<Date>();
  const [customTo, setCustomTo] = useState<Date>();
  const [preview, setPreview] = useState<BlackReminder | null>(null);
  const [previewMessage, setPreviewMessage] = useState('');
  const [previewSaving, setPreviewSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [savedImageOverride, setSavedImageOverride] = useState<string | null | undefined>(undefined);
  const headerFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setSavedImageOverride(undefined); }, [settings?.image_url]);
  useEffect(() => () => { if (localImageUrl) URL.revokeObjectURL?.(localImageUrl); }, [localImageUrl]);

  const activeImageUrl = savedImageOverride !== undefined ? savedImageOverride : localImageUrl ?? settings?.image_url ?? null;
  const range = useMemo(() => blackPeriodRange(period, new Date(), customFrom, customTo), [period, customFrom, customTo]);
  const invalidRange = !!range.from && !!range.to && range.from > range.to;

  const { data: reminders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['black-reminders-admin', user?.id, status, storeId, search, range.from, range.to],
    enabled: !!user && !notReleased && !invalidRange,
    queryFn: () => fetchBlackReminders({
      status,
      storeId: storeId === 'all' ? undefined : storeId,
      search,
      dateFrom: range.from || undefined,
      dateTo: range.to || undefined,
    }),
  });

  const visibleReminders = reminders.filter((reminder) => stageFilter === 'all' || String(blackStage(reminder)) === stageFilter);
  useEffect(() => {
    if (!preview) return;
    const latest = reminders.find((reminder) => reminder.customer_id === preview.customer_id);
    if (latest && latest !== preview) {
      if (blackStage(latest) !== blackStage(preview)) setPreviewMessage(buildBlackScriptMessage(settings, latest));
      setPreview(latest);
    }
  }, [reminders, preview, settings]);

  const totals = useMemo(() => ({
    customers: reminders.length,
    purchases: reminders.reduce((sum, reminder) => sum + reminder.purchase_count, 0),
    revenue: reminders.reduce((sum, reminder) => sum + Number(reminder.purchases_total || 0), 0),
  }), [reminders]);

  const invalidateReminders = () => {
    queryClient.invalidateQueries({ queryKey: ['black-reminders-admin'] });
    queryClient.invalidateQueries({ queryKey: ['black-due-reminders'] });
  };
  const invalidateImage = () => {
    queryClient.invalidateQueries({ queryKey: ['black-settings'] });
    queryClient.invalidateQueries({ queryKey: ['black-template'] });
  };

  const attachImage = async (file: File) => {
    if (!isAdmin) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        toast.error('Selecione uma imagem JPG, PNG ou WebP.');
        return;
      }
      if (localImageUrl) URL.revokeObjectURL?.(localImageUrl);
      setLocalImageUrl(URL.createObjectURL(file));
      toast.success('Imagem anexada para este envio!');
      return undefined;
    }
    setUploadingImage(true);
    try {
      const imageUrl = await uploadBlackImage(file);
      await saveBlackImage(imageUrl, user?.id);
      setSavedImageOverride(imageUrl);
      invalidateImage();
      toast.success('Imagem da Black salva para toda a equipe!');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao anexar imagem.');
    } finally {
      setUploadingImage(false);
    }
  };

  const removeImage = async () => {
    if (!isAdmin) {
      if (localImageUrl) URL.revokeObjectURL?.(localImageUrl);
      setLocalImageUrl(null);
      return;
    }
    setUploadingImage(true);
    try {
      await saveBlackImage(null, user?.id);
      setSavedImageOverride(null);
      invalidateImage();
      toast.success('Imagem removida dos avisos.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao remover imagem.');
    } finally {
      setUploadingImage(false);
    }
  };

  const openPreview = (reminder: BlackReminder) => {
    setPreview(reminder);
    setPreviewMessage(buildBlackScriptMessage(settings, reminder));
  };

  const advanceStep = async (reminder: BlackReminder, step: BlackScriptStep) => {
    setPreviewSaving(true);
    try {
      await setBlackScriptStep(reminder.customer_id, step);
      toast.success(step === 'collected' ? 'Retirada confirmada' : 'Etapa registrada');
      if (step === 'collected') setPreview(null);
      invalidateReminders();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar a etapa.');
    } finally {
      setPreviewSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Clientes da Black</CardTitle>
        <CardDescription>
          Clientes com vendas concluídas marcadas com a etiqueta BLACK.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notReleased && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            Você ainda não foi liberado para ver os clientes da Black. Peça a um administrador para ativar seu nome em <strong>Black → Quem recebe</strong>.
          </div>
        )}
        {(isAdmin || activeImageUrl) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
            <input ref={headerFileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void attachImage(file);
            }} />
            <div className="flex items-center gap-3 min-w-0">
              {activeImageUrl ? (
                <img src={activeImageUrl} alt="Imagem anexada à campanha Black" className="h-11 w-11 rounded object-contain border bg-background flex-shrink-0" />
              ) : (
                <div className="h-11 w-11 rounded border border-dashed bg-background flex items-center justify-center flex-shrink-0"><ImagePlus className="h-5 w-5 text-muted-foreground" /></div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium">{activeImageUrl ? 'Imagem anexada junto da mensagem' : 'Nenhuma imagem anexada à campanha'}</p>
                <p className="text-xs text-muted-foreground">A equipe pode copiar ou baixar a arte e enviar junto pelo WhatsApp.</p>
              </div>
            </div>
            {isAdmin && (
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" variant={activeImageUrl ? 'outline' : 'default'} onClick={() => headerFileRef.current?.click()} disabled={uploadingImage}>
                  {uploadingImage ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : activeImageUrl ? <Upload className="h-4 w-4 mr-1.5" /> : <ImagePlus className="h-4 w-4 mr-1.5" />}
                  {activeImageUrl ? 'Trocar imagem' : 'Anexar imagem'}
                </Button>
                {activeImageUrl && <Button type="button" size="sm" variant="ghost" onClick={removeImage} disabled={uploadingImage} aria-label="Remover imagem da campanha"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar cliente, telefone ou CPF/CNPJ" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
            <SelectTrigger className="w-[190px]"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="pending">Em andamento</SelectItem><SelectItem value="sent">Concluídos</SelectItem><SelectItem value="all">Todos</SelectItem></SelectContent>
          </Select>
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="w-[225px]" aria-label="Filtrar etapa"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todas as etapas</SelectItem>{([1, 2, 3] as const).map((stage) => <SelectItem key={stage} value={String(stage)}>{BLACK_STAGE_LABELS[stage]}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={storeId} onValueChange={setStoreId}>
            <SelectTrigger className="w-[190px]"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todas as lojas</SelectItem>{stores.map((store) => <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={period} onValueChange={(value) => setPeriod(value as BlackPeriodKey)}>
            <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>{BLACK_PERIOD_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>
          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              {[{ date: customFrom, setDate: setCustomFrom, label: 'De' }, { date: customTo, setDate: setCustomTo, label: 'Até' }].map((field) => (
                <Popover key={field.label}>
                  <PopoverTrigger asChild><Button variant="outline" className={cn('w-[130px] justify-start text-left font-normal', !field.date && 'text-muted-foreground')}><CalendarIcon className="mr-2 h-4 w-4" />{field.date ? format(field.date, 'dd/MM/yyyy') : field.label}</Button></PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={field.date} onSelect={field.setDate} locale={ptBR} initialFocus className="p-3 pointer-events-auto" /></PopoverContent>
                </Popover>
              ))}
            </div>
          )}
        </div>

        {invalidRange && <p role="alert" className="text-sm text-destructive">A data inicial deve ser anterior à data final.</p>}
        <p className="text-sm text-muted-foreground">Clique no cliente para ver o pop-up. • {totals.customers} cliente(s) • {totals.purchases} compra(s) • {formatBRL(totals.revenue)}</p>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : isError ? (
          <div className="text-center py-8 space-y-3"><p role="alert" className="text-destructive">Não foi possível carregar os clientes da Black.</p><Button variant="outline" onClick={() => void refetch()}>Tentar novamente</Button></div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead>Última compra</TableHead><TableHead>Cliente</TableHead><TableHead>Loja</TableHead><TableHead className="text-right">Compras</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
              <TableBody>
                {visibleReminders.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Nenhum cliente com etiqueta BLACK encontrado.</TableCell></TableRow>}
                {visibleReminders.map((reminder) => {
                  const message = buildBlackScriptMessage(settings, reminder);
                  const canSend = blackStage(reminder) === 1 || (blackStage(reminder) === 2 && !!reminder.response_at && !!message.trim());
                  const link = canSend ? whatsappLink(reminder.customer_phone, message) : null;
                  return (
                    <TableRow key={reminder.customer_id} className="cursor-pointer" onClick={() => openPreview(reminder)} title="Ver como fica o pop-up">
                      <TableCell className="whitespace-nowrap">{formatDateBR(reminder.last_purchase_at)}<div className="text-xs text-muted-foreground">{formatBRL(reminder.last_purchase_total)}</div></TableCell>
                      <TableCell><div className="font-medium">{reminder.customer_name}</div><div className="text-xs text-muted-foreground">{reminder.customer_phone || 'sem telefone'}</div></TableCell>
                      <TableCell>{reminder.store_name || '—'}</TableCell>
                      <TableCell className="text-right">{reminder.purchase_count}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">{formatBRL(reminder.purchases_total)}</TableCell>
                      <TableCell><Badge variant={reminder.status === 'pending' ? 'default' : 'secondary'}>{STATUS_LABEL[reminder.status]}</Badge><div className="text-xs mt-1">{BLACK_STAGE_LABELS[blackStage(reminder)]}</div>{blackStage(reminder) === 2 && !reminder.response_at && <div className="text-xs text-muted-foreground">Aguardando resposta</div>}</TableCell>
                      <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => openPreview(reminder)} title="Ver pop-up" aria-label={`Ver pop-up de ${reminder.customer_name}`}><Eye className="h-4 w-4" /></Button>
                          {link && <Button size="icon" variant="ghost" asChild title="Abrir WhatsApp"><a href={link} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /></a></Button>}
                          {blackStage(reminder) === 1 && <Button size="sm" variant="outline" disabled={previewSaving} onClick={() => void advanceStep(reminder, 'initial')}><Check className="h-4 w-4 mr-1" /> Enviado</Button>}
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

      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {preview && (
            <>
              <div className="-mt-2 mb-1 rounded-md border border-dashed bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground text-center">Pré-visualização • é assim que o aviso aparece para quem recebe</div>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><Zap className="h-5 w-5 text-primary" />{settings?.campaign_name || 'Black'} para avisar no WhatsApp</DialogTitle>
                <DialogDescription>1 cliente para avisar</DialogDescription>
              </DialogHeader>
              <BlackScriptView
                reminder={preview}
                message={previewMessage}
                onMessageChange={setPreviewMessage}
                imageUrl={activeImageUrl}
                onAttachImage={attachImage}
                onRemoveImage={removeImage}
                uploadingImage={uploadingImage}
                attachSavesGlobally={isAdmin}
                onStep={(step) => void advanceStep(preview, step)}
                giftConfigured={!!settings?.gift_message_template?.trim()}
                saving={previewSaving}
                footer={<div className="flex justify-between"><Button variant="ghost" size="sm" onClick={() => setPreviewMessage(buildBlackScriptMessage(settings, preview))}><RotateCcw className="h-4 w-4 mr-1" /> Restaurar mensagem</Button><Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Fechar</Button></div>}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};

const BlackReminders = () => {
  const { isAdmin } = useAuth();
  return (
    <AdminLayout>
      <div className="space-y-6">
        <div><h1 className="text-2xl font-bold flex items-center gap-2"><Zap className="h-6 w-6 text-primary" /> Black</h1><p className="text-muted-foreground">Mensagens para clientes que compraram com a etiqueta BLACK.</p></div>
        <Tabs defaultValue="avisos">
          <TabsList><TabsTrigger value="avisos">Avisos</TabsTrigger>{isAdmin && <TabsTrigger value="regras">Regras</TabsTrigger>}{isAdmin && <TabsTrigger value="usuarios">Quem recebe</TabsTrigger>}</TabsList>
          <TabsContent value="avisos"><RemindersTab /></TabsContent>
          {isAdmin && <TabsContent value="regras"><BlackRulesTab /></TabsContent>}
          {isAdmin && <TabsContent value="usuarios"><BlackViewersTab /></TabsContent>}
        </Tabs>
      </div>
    </AdminLayout>
  );
};

export default BlackReminders;
