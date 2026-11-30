import { useEffect, useState } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  tiktokService,
  type TikTokConfig,
  type TikTokSyncLog,
  type TikTokProductMapping,
  type TikTokOrderMapping,
  type TikTokAuthStatus,
  type TikTokMappingSummary,
} from '@/services/tiktokService';
import TikTokMappingsTab from '@/components/tiktok/TikTokMappingsTab';
import TikTokPublishTab from '@/components/tiktok/TikTokPublishTab';
import TikTokCombosTab from '@/components/tiktok/TikTokCombosTab';
import {
  Loader2,
  RefreshCw,
  Download,
  Upload,
  PlugZap,
  ShoppingBag,
  KeyRound,
  Trash2,
  AlertTriangle,
  Copy,
  ShieldAlert,
} from 'lucide-react';

const statusVariant = (status: string) => {
  if (status === 'success' || status === 'linked' || status === 'synced') return 'default';
  if (status === 'partial' || status === 'pending' || status === 'unmatched') return 'secondary';
  return 'destructive';
};

/** Accepts a raw auth code or the full redirect URL and returns just the code. */
const extractAuthCode = (input: string) => {
  const value = (input || '').trim();
  if (!value) return '';
  const match = value.match(/[?&]code=([^&\s]+)/);
  return match ? decodeURIComponent(match[1]) : value;
};

export default function TikTokIntegration() {
  const { toast } = useToast();
  const [config, setConfig] = useState<TikTokConfig | null>(null);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [logs, setLogs] = useState<TikTokSyncLog[]>([]);
  const [productMappings, setProductMappings] = useState<TikTokProductMapping[]>([]);
  const [orderMappings, setOrderMappings] = useState<TikTokOrderMapping[]>([]);
  const [summary, setSummary] = useState<TikTokMappingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<string | null>(null);
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);
  const [authCode, setAuthCode] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [authStatus, setAuthStatus] = useState<TikTokAuthStatus | null>(null);
  const [authWarning, setAuthWarning] = useState<string | null>(null);
  const [weightKg, setWeightKg] = useState('0.3');
  const [lengthCm, setLengthCm] = useState('25');
  const [widthCm, setWidthCm] = useState('20');
  const [heightCm, setHeightCm] = useState('5');

  const webhookUrl = `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/tiktok-webhook`;

  const loadAll = async () => {
    try {
      const [cfg, status, logsData, prodMaps, orderMaps, sum] = await Promise.all([
        tiktokService.getConfig(),
        tiktokService.authStatus().catch(() => null),
        tiktokService.getLogs(),
        tiktokService.getProductMappings(),
        tiktokService.getOrderMappings(),
        tiktokService.getMappingSummary().catch(() => null),
      ]);
      setConfig(cfg);
      setWeightKg(String(cfg.default_weight_kg ?? 0.3));
      setLengthCm(String(cfg.default_length_cm ?? 25));
      setWidthCm(String(cfg.default_width_cm ?? 20));
      setHeightCm(String(cfg.default_height_cm ?? 5));
      setAuthStatus(status);
      setLogs(logsData);
      setProductMappings(prodMaps);
      setOrderMappings(orderMaps);
      setSummary(sum);
    } catch (err) {
      toast({ title: 'Erro ao carregar', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    supabase.from('stores').select('id, name').order('name').then(({ data }) => setStores(data || []));
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (key: string, fn: () => Promise<unknown>, successMsg: (r: never) => string) => {
    setBusy(key);
    try {
      const result = await fn();
      toast({ title: 'Concluído', description: successMsg(result as never) });
      await loadAll();
    } catch (err) {
      toast({ title: 'Falha na operação', description: String((err as Error).message), variant: 'destructive' });
      await loadAll();
    } finally {
      setBusy(null);
      setPullProgress(null);
    }
  };

  const updateConfig = async (patch: Partial<TikTokConfig>) => {
    try {
      const updated = await tiktokService.saveConfig(patch);
      setConfig(updated);
      toast({ title: 'Configuração salva' });
    } catch (err) {
      toast({ title: 'Erro ao salvar', description: String((err as Error).message), variant: 'destructive' });
    }
  };

  const saveShippingDefaults = async () => {
    const w = parseFloat(weightKg.replace(',', '.'));
    const l = parseInt(lengthCm, 10);
    const wd = parseInt(widthCm, 10);
    const h = parseInt(heightCm, 10);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(l) || l <= 0 || !Number.isFinite(wd) || wd <= 0 || !Number.isFinite(h) || h <= 0) {
      toast({ title: 'Dimensões inválidas', description: 'Informe peso e medidas maiores que zero.', variant: 'destructive' });
      return;
    }
    await updateConfig({
      default_weight_kg: w,
      default_length_cm: l,
      default_width_cm: wd,
      default_height_cm: h,
    });
  };

  const stockStoreName = stores.find((s) => s.id === config?.stock_store_id)?.name || 'Bernardo Sayão';
  const salesStoreName = stores.find((s) => s.id === (config?.sales_store_id || config?.store_id))?.name || 'TikTok Shop';

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <ShoppingBag className="h-6 w-6" /> TikTok Shop
            </h1>
            <p className="text-muted-foreground text-sm">
              Importe produtos e pedidos do TikTok Shop e envie o estoque automaticamente.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() =>
              run('test', () => tiktokService.testConnection(), (r: { shops: { name: string }[] }) =>
                `Conectado a: ${r.shops?.map((s) => s.name).join(', ') || 'loja TikTok'}`,
              )
            }
          >
            {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <PlugZap className="h-4 w-4 mr-2" />}
            Testar conexão
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Autorização do vendedor</CardTitle>
            <CardDescription>
              O número que aparece no Partner Center é o <strong>ID da autorização</strong> e não serve para gerar token. Gere o
              link abaixo com o <strong>Service ID</strong> do seu app, autorize a loja e copie o parâmetro <code>code</code> da
              URL de retorno — é esse valor que deve ser colado no campo "auth code".
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-2 flex-1 min-w-[220px]">
                <Label>Service ID do app</Label>
                <Input
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  placeholder="Ex.: 7496250824178567890"
                />
              </div>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  run('auth-url', async () => {
                    const r = await tiktokService.authUrl(serviceId.trim());
                    window.open(r.url, '_blank', 'noopener');
                    return r;
                  }, () => 'Link de autorização aberto em nova aba')
                }
              >
                {busy === 'auth-url' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <KeyRound className="h-4 w-4 mr-2" />}
                Gerar link de autorização
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-2 flex-1 min-w-[260px]">
                <Label>Código de autorização (auth code) ou URL de retorno</Label>
                <Input
                  value={authCode}
                  onChange={(e) => setAuthCode(e.target.value)}
                  placeholder="Cole o code ROW_... ou a URL completa de retorno"
                />
              </div>
              <Button
                disabled={busy !== null || !extractAuthCode(authCode)}
                onClick={() =>
                  run('authorize', async () => {
                    const r = await tiktokService.authorize(extractAuthCode(authCode));
                    setAuthCode('');
                    setAuthWarning(r.shop_fetch_warning || null);
                    const st = await tiktokService.authStatus();
                    setAuthStatus(st);
                    return r;
                  }, (r: { seller_name: string | null; shop_cipher_configured: boolean; shop_fetch_warning: string | null; shops: { name: string }[] }) => {
                    if (r.shop_fetch_warning) {
                      return `Token salvo, mas a loja não foi lida automaticamente. Clique em Testar conexão ou Limpar autorização e refaça.`;
                    }
                    return `Autorizado${r.seller_name ? `: ${r.seller_name}` : ''}${r.shops?.length ? ` — loja ${r.shops.map((s) => s.name).join(', ')}` : ''}`;
                  })
                }
              >
                {busy === 'authorize' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <KeyRound className="h-4 w-4 mr-2" />}
                Autorizar
              </Button>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  run('refresh-token', async () => {
                    const r = await tiktokService.refreshToken();
                    setAuthStatus(await tiktokService.authStatus());
                    return r;
                  }, () => 'Token renovado')
                }
              >
                {busy === 'refresh-token' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                Renovar token
              </Button>
              <Button
                variant="outline"
                disabled={busy !== null || !authStatus?.has_token}
                onClick={() =>
                  run('clear-auth', async () => {
                    const r = await tiktokService.clearAuth();
                    setAuthStatus(await tiktokService.authStatus());
                    setAuthWarning(null);
                    return r;
                  }, () => 'Autorização removida. Gere um novo link e autorize novamente.')
                }
              >
                {busy === 'clear-auth' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                Limpar autorização
              </Button>
            </div>

            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant={authStatus?.has_token ? 'default' : 'destructive'}>
                {authStatus?.has_token ? 'Token ativo' : 'Sem token'}
              </Badge>
              <Badge variant={authStatus?.shop_cipher_configured ? 'default' : 'secondary'}>
                {authStatus?.shop_cipher_configured ? 'Shop cipher OK' : 'Shop cipher pendente'}
              </Badge>
              {authStatus?.seller_name && <Badge variant="secondary">Vendedor: {authStatus.seller_name}</Badge>}
              {authStatus?.shop_name && <Badge variant="secondary">Loja: {authStatus.shop_name}</Badge>}
              {authStatus?.token_created_at && (
                <Badge variant="secondary">
                  Token criado em {new Date(authStatus.token_created_at).toLocaleString('pt-BR')}
                </Badge>
              )}
              {authStatus?.access_token_expires_at && (
                <Badge variant="secondary">
                  Expira em {new Date(authStatus.access_token_expires_at).toLocaleString('pt-BR')}
                </Badge>
              )}
              <Badge variant="outline">Renovação automática antes de vencer</Badge>
            </div>

            {authWarning && (
              <div className="flex items-start gap-2 rounded-md border border-yellow-600/30 bg-yellow-50 p-3 text-sm text-yellow-800 dark:bg-yellow-950/30 dark:text-yellow-200">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <p className="font-medium">Atenção na autorização</p>
                  <p className="mt-1">{authWarning}</p>
                  <p className="mt-1">
                    Se o teste de conexão continuar falhando, clique em <strong>Limpar autorização</strong>, gere um novo link
                    no Partner Center com os escopos marcados e autorize novamente.
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Configuração</CardTitle>
            <CardDescription>
              Defina de qual loja sai o estoque para o TikTok, em qual loja as vendas entram no sistema e os padrões de envio.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Loja de estoque</Label>
                  <Select
                    value={config?.stock_store_id || ''}
                    onValueChange={(value) => updateConfig({ stock_store_id: value })}
                  >
                    <SelectTrigger><SelectValue placeholder="Selecione a loja de estoque" /></SelectTrigger>
                    <SelectContent>
                      {stores.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    O estoque enviado ao TikTok e a baixa/estorno de pedidos usam esta loja.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Loja das vendas</Label>
                  <Select
                    value={config?.sales_store_id || config?.store_id || ''}
                    onValueChange={(value) => updateConfig({ sales_store_id: value, store_id: value })}
                  >
                    <SelectTrigger><SelectValue placeholder="Selecione a loja das vendas" /></SelectTrigger>
                    <SelectContent>
                      {stores.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Pedidos do TikTok aparecem em Vendas e no Dashboard atribuídos a esta loja.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <Label htmlFor="active" className="cursor-pointer">Integração ativa</Label>
                    <p className="text-xs text-muted-foreground">Libera a rotina automática a cada 5 min e o webhook.</p>
                  </div>
                  <Switch id="active" checked={!!config?.is_active} onCheckedChange={(v) => updateConfig({ is_active: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <Label htmlFor="stock" className="cursor-pointer">Enviar estoque ao TikTok</Label>
                    <p className="text-xs text-muted-foreground">Atualiza SKUs vinculados ao alterar estoque da loja {stockStoreName}.</p>
                  </div>
                  <Switch id="stock" checked={!!config?.auto_sync_stock} onCheckedChange={(v) => updateConfig({ auto_sync_stock: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <Label htmlFor="orders" className="cursor-pointer">Importar pedidos do TikTok</Label>
                    <p className="text-xs text-muted-foreground">Recebe via webhook e rotina a cada 5 min para a loja {salesStoreName}.</p>
                  </div>
                  <Switch id="orders" checked={!!config?.auto_import_orders} onCheckedChange={(v) => updateConfig({ auto_import_orders: v })} />
                </div>
              </div>
            </div>

            <div className="rounded-md border p-3 space-y-3">
              <div className="text-sm font-medium">Padrão de envio para publicar produtos no TikTok</div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Peso (kg)</Label>
                  <Input value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Comp. (cm)</Label>
                  <Input value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Larg. (cm)</Label>
                  <Input value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Alt. (cm)</Label>
                  <Input value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Publicação</Label>
                  <Select
                    value={config?.default_save_mode || 'LISTING'}
                    onValueChange={(v) => updateConfig({ default_save_mode: v as 'LISTING' | 'DRAFT' })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LISTING">Publicar</SelectItem>
                      <SelectItem value="DRAFT">Rascunho</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button variant="outline" size="sm" onClick={saveShippingDefaults}>
                  Salvar padrão
                </Button>
              </div>
            </div>

            <div className="rounded-md border p-3 space-y-2">
              <Label className="text-xs font-medium">URL do Webhook (cadastrar no TikTok Partner Center → Webhooks → ORDER_STATUS_CHANGE)</Label>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-muted px-3 py-1.5 text-xs font-mono break-all">{webhookUrl}</code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(webhookUrl);
                    toast({ title: 'URL copiada' });
                  }}
                >
                  <Copy className="h-3.5 w-3.5 mr-1" /> Copiar
                </Button>
              </div>
            </div>

            {summary && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Resumo dos vínculos: <strong>{summary.total_listings}</strong> anúncios ·{' '}
                  <strong className="text-emerald-600">{summary.matched_skus} SKUs batem</strong> ·{' '}
                  {(summary.suggested_skus || 0) > 0 && (
                    <>
                      <strong className="text-blue-600">{summary.suggested_skus} sugestões</strong> ·{' '}
                    </>
                  )}
                  {(summary.error_skus || 0) > 0 && (
                    <>
                      <strong className="text-destructive">{summary.error_skus} com erro</strong> ·{' '}
                    </>
                  )}
                  <strong className="text-amber-600">{summary.unmatched_skus} sem correspondência</strong> (nunca serão alterados nem zerados).
                </span>
              </div>
            )}

            {pullProgress && (
              <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {pullProgress}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                disabled={busy !== null}
                onClick={() =>
                  run(
                    'pull-products',
                    () =>
                      tiktokService.pullProducts(({ pages, listings, skus }) =>
                        setPullProgress(`Importando páginas (${pages}) · ${listings} anúncios · ${skus} SKUs lidos...`),
                      ),
                    (r: { listings: number; processed: number; matched: number; unmatched: number }) =>
                      `${r.listings} anúncios · ${r.processed} SKUs · ${r.matched} vinculados · ${r.unmatched} sem correspondência`,
                  )
                }
              >
                {busy === 'pull-products' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Download className="h-4 w-4 mr-2" />}
                Importar produtos
              </Button>
              <Button
                variant="secondary"
                disabled={busy !== null}
                onClick={() => setConfirmPushOpen(true)}
              >
                {busy === 'push-stock' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                Enviar estoque
              </Button>
              <Button
                variant="secondary"
                disabled={busy !== null}
                onClick={() =>
                  run('pull-orders', () => tiktokService.pullOrders(72), (r: { created: number; updated: number; failed: number }) =>
                    `${r.created} pedidos novos · ${r.updated} atualizados · ${r.failed} falhas`,
                  )
                }
              >
                {busy === 'pull-orders' ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                Importar pedidos (72h)
              </Button>
            </div>

            <div className="text-xs text-muted-foreground">
              <div>
                Última sincronização de produtos: {config?.last_sync_at ? new Date(config.last_sync_at).toLocaleString('pt-BR') : '—'} ·
                {' '}Última de pedidos: {config?.last_order_sync_at ? new Date(config.last_order_sync_at).toLocaleString('pt-BR') : '—'}
              </div>
              <div>
                Baixa automática de estoque em {stockStoreName}:{' '}
                {config?.stock_deduction_enabled_at
                  ? `ativa para pedidos criados a partir de ${new Date(config.stock_deduction_enabled_at).toLocaleString('pt-BR')} (anteriores entram em Vendas sem baixar estoque)`
                  : 'será definida automaticamente quando a integração for ativada'}
              </div>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="products">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="products">Vínculos ({productMappings.length})</TabsTrigger>
            <TabsTrigger value="publish">Publicar no TikTok</TabsTrigger>
            <TabsTrigger value="combos">Combos</TabsTrigger>
            <TabsTrigger value="orders">Pedidos ({orderMappings.length})</TabsTrigger>
            <TabsTrigger value="logs">Histórico ({logs.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="products">
            <TikTokMappingsTab mappings={productMappings} summary={summary} onRefresh={loadAll} />
          </TabsContent>

          <TabsContent value="publish">
            <TikTokPublishTab config={config} stockStoreName={stockStoreName} mappings={productMappings} onPublished={loadAll} />
          </TabsContent>

          <TabsContent value="combos">
            <TikTokCombosTab config={config} stockStoreName={stockStoreName} onRefreshAll={loadAll} />
          </TabsContent>

          <TabsContent value="orders">
            <Card>
              {orderMappings.some((o) => o.sync_status === 'error' || Boolean(o.sync_error)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-destructive/5 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2 text-destructive">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      {orderMappings.filter((o) => o.sync_status === 'error' || Boolean(o.sync_error)).length} pedido(s) com erro na gravação.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy !== null}
                    onClick={() =>
                      run('retry-orders', () => tiktokService.retryOrderErrors(), (r: { created: number; updated: number; failed: number }) =>
                        `${r.created} gravado(s) · ${r.updated} atualizado(s) · ${r.failed} falha(s)`,
                      )
                    }
                  >
                    {busy === 'retry-orders' ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}
                    Reprocessar falhas
                  </Button>
                </div>
              )}
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pedido TikTok</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Estoque ({stockStoreName})</TableHead>
                      <TableHead>Data do pedido</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orderMappings.length === 0 && (
                      <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Nenhum pedido importado ainda.</TableCell></TableRow>
                    )}
                    {orderMappings.map((o) => {
                      const hasError = o.sync_status === 'error' || Boolean(o.sync_error);
                      return (
                        <TableRow key={o.id} className={hasError ? 'bg-destructive/5' : undefined}>
                          <TableCell className="font-mono text-xs">{o.tiktok_order_id}</TableCell>
                          <TableCell className="text-sm">{o.buyer_name || '—'}</TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="secondary">{o.local_status || o.tiktok_status}</Badge>
                                {hasError && <Badge variant="destructive">Erro na gravação</Badge>}
                              </div>
                              {o.sync_error && (
                                <p className="text-xs text-destructive max-w-md whitespace-normal break-words">
                                  {o.sync_error}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>{o.total != null ? o.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}</TableCell>
                          <TableCell className="text-xs">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1">
                                {o.stock_restored ? (
                                  <span>Devolvido</span>
                                ) : o.stock_deducted ? (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">Baixado</span>
                                ) : o.stock_deduction_skipped_reason ? (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    Sem baixa ({o.stock_deduction_skipped_reason})
                                  </span>
                                ) : (
                                  <span>Pendente</span>
                                )}
                                {o.needs_stock_check && (
                                  <Badge variant="destructive" className="text-[10px]">Conferir estoque</Badge>
                                )}
                              </div>
                              {Array.isArray(o.stock_movements) && o.stock_movements.length > 0 && (
                                <div className="text-[11px] text-muted-foreground space-y-0.5">
                                  {o.stock_movements.map((m, idx) => (
                                    <div key={idx} className={m.shortage ? 'text-destructive font-medium' : undefined}>
                                      {m.quantity}× {m.label} ({m.before_qty}→{m.after_qty})
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(o.tiktok_created_at || o.created_at).toLocaleString('pt-BR')}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="logs">
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Direção</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Processados</TableHead>
                      <TableHead>Mensagem</TableHead>
                      <TableHead>Data</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.length === 0 && (
                      <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Sem registros.</TableCell></TableRow>
                    )}
                    {logs.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>{l.sync_type}</TableCell>
                        <TableCell>
                          {l.direction === 'inbound' ? 'TikTok → Sistema' : l.direction === 'outbound' ? 'Sistema → TikTok' : '—'}
                        </TableCell>
                        <TableCell><Badge variant={statusVariant(l.status)}>{l.status}</Badge></TableCell>
                        <TableCell>{l.items_processed} / {l.items_failed} falhas</TableCell>
                        <TableCell className="max-w-md text-xs">
                          <div>{l.message || '—'}</div>
                          {Array.isArray(l.details?.errors) && l.details.errors.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-destructive whitespace-normal break-words">
                              {l.details.errors.slice(0, 3).map((errText, idx) => (
                                <div key={idx}>{errText}</div>
                              ))}
                            </div>
                          )}
                          {Array.isArray(l.details?.failed) && l.details.failed.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-destructive whitespace-normal break-words">
                              {l.details.failed.slice(0, 3).map((f, idx) => (
                                <div key={idx}>{f.error}</div>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString('pt-BR')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={confirmPushOpen} onOpenChange={setConfirmPushOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar envio de estoque ao TikTok Shop</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Origem do estoque: <strong>{stockStoreName}</strong>.
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Anúncios encontrados no TikTok: <strong>{summary?.total_listings ?? 0}</strong></li>
                  <li>SKUs vinculados que serão atualizados: <strong>{summary?.matched_skus ?? 0}</strong></li>
                  <li>SKUs sem correspondência (intocados, não serão zerados): <strong>{summary?.unmatched_skus ?? 0}</strong></li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmPushOpen(false);
                run('push-stock', () => tiktokService.pushStock(), (r: { processed: number; failed: number; message?: string }) =>
                  r.message || `${r.processed} SKUs atualizados · ${r.failed} falhas`,
                );
              }}
            >
              Enviar estoque agora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
