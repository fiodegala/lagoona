import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { tiktokService, type TikTokMappingSummary, type TikTokProductMapping } from '@/services/tiktokService';
import type { SuggestedMatch } from '@/lib/tiktokSmartMatch';
import { useToast } from '@/hooks/use-toast';
import { Link2, Unlink, Search, Loader2, Sparkles, RotateCcw, Check, X } from 'lucide-react';

interface Props {
  mappings: TikTokProductMapping[];
  summary: TikTokMappingSummary | null;
  onRefresh: () => Promise<void>;
}

interface SearchVariation {
  id: string;
  product_id: string;
  sku: string | null;
  barcode: string | null;
  price: number | null;
  product_name: string;
}

const statusBadge = (status: string) => {
  if (status === 'linked' || status === 'synced') return { label: status === 'synced' ? 'Sincronizado' : 'Vinculado', variant: 'default' as const };
  if (status === 'suggested') return { label: 'Sugestão', variant: 'outline' as const };
  if (status === 'unmatched') return { label: 'Sem vínculo', variant: 'secondary' as const };
  return { label: 'Erro', variant: 'destructive' as const };
};

export default function TikTokMappingsTab({ mappings, summary, onRefresh }: Props) {
  const { toast } = useToast();
  const [filter, setFilter] = useState<'all' | 'linked' | 'suggested' | 'error' | 'unmatched'>('all');
  const [search, setSearch] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);
  const [linkingRow, setLinkingRow] = useState<TikTokProductMapping | null>(null);
  const [varQuery, setVarQuery] = useState('');
  const [varResults, setVarResults] = useState<SearchVariation[]>([]);
  const [searchingVars, setSearchingVars] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [runningSmartMatch, setRunningSmartMatch] = useState(false);
  const [retryingErrors, setRetryingErrors] = useState(false);

  const counts = useMemo(() => {
    let linked = 0;
    let suggested = 0;
    let error = 0;
    let unmatched = 0;
    for (const m of mappings) {
      if (m.product_id) {
        linked++;
        if (m.sync_status === 'error' || m.sync_error) error++;
      } else if (m.sync_status === 'suggested') {
        suggested++;
      } else {
        unmatched++;
      }
    }
    return { linked, suggested, error, unmatched };
  }, [mappings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mappings.filter((m) => {
      if (filter === 'linked' && !m.product_id) return false;
      if (filter === 'suggested' && m.sync_status !== 'suggested') return false;
      if (filter === 'error' && m.sync_status !== 'error' && !m.sync_error) return false;
      if (filter === 'unmatched' && (m.product_id || m.sync_status === 'suggested')) return false;
      if (!q) return true;
      return (
        (m.seller_sku || '').toLowerCase().includes(q) ||
        (m.tiktok_title || '').toLowerCase().includes(q) ||
        (m.tiktok_product_id || '').toLowerCase().includes(q) ||
        (m.tiktok_variant_name || '').toLowerCase().includes(q) ||
        (m.sync_error || '').toLowerCase().includes(q) ||
        (m.products?.name || '').toLowerCase().includes(q)
      );
    });
  }, [mappings, filter, search]);

  const searchVariations = async (term: string) => {
    setVarQuery(term);
    const clean = term.trim();
    if (clean.length < 2) {
      setVarResults([]);
      return;
    }
    setSearchingVars(true);
    try {
      const [varRes, prodRes] = await Promise.all([
        supabase
          .from('product_variations')
          .select('id, product_id, sku, barcode, price, products(name)')
          .or(`sku.ilike.%${clean}%,barcode.ilike.%${clean}%`)
          .limit(20),
        supabase.from('products').select('id, name, price').ilike('name', `%${clean}%`).limit(10),
      ]);

      const items: SearchVariation[] = (varRes.data || []).map((v: any) => ({
        id: v.id,
        product_id: v.product_id,
        sku: v.sku,
        barcode: v.barcode,
        price: v.price,
        product_name: v.products?.name || 'Produto',
      }));

      const prodIds = (prodRes.data || []).map((p: any) => p.id);
      if (prodIds.length > 0) {
        const { data: prodVars } = await supabase
          .from('product_variations')
          .select('id, product_id, sku, barcode, price, products(name)')
          .in('product_id', prodIds)
          .limit(30);
        const seen = new Set(items.map((i) => i.id));
        for (const v of prodVars || []) {
          if (seen.has(v.id)) continue;
          seen.add(v.id);
          items.push({
            id: v.id,
            product_id: v.product_id,
            sku: v.sku,
            barcode: v.barcode,
            price: v.price,
            product_name: (v as any).products?.name || 'Produto',
          });
        }
      }
      setVarResults(items.slice(0, 30));
    } finally {
      setSearchingVars(false);
    }
  };

  const handleLink = async (v: SearchVariation) => {
    if (!linkingRow) return;
    setSavingId(v.id);
    try {
      await tiktokService.linkMapping(linkingRow.id, v.product_id, v.id);
      toast({ title: 'SKU vinculado', description: `${linkingRow.seller_sku || linkingRow.tiktok_sku_id} → ${v.sku || v.product_name}` });
      setLinkingRow(null);
      setVarQuery('');
      setVarResults([]);
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro ao vincular', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const handleUnlink = async (m: TikTokProductMapping) => {
    setSavingId(m.id);
    try {
      await tiktokService.unlinkMapping(m.id);
      toast({ title: 'Vínculo removido' });
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro ao desvincular', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const handleApproveSuggestion = async (m: TikTokProductMapping, s: SuggestedMatch) => {
    setSavingId(`${m.id}:${s.variation_id || s.product_id}`);
    try {
      await tiktokService.linkMapping(m.id, s.product_id, s.variation_id, true);
      toast({
        title: 'Sugestão aprovada',
        description: `${m.seller_sku || m.tiktok_sku_id} → ${s.product_name} (${s.color}/${s.size})`,
      });
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro ao aprovar sugestão', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const handleDismissSuggestion = async (m: TikTokProductMapping) => {
    setSavingId(m.id);
    try {
      await tiktokService.dismissSuggestion(m.id);
      toast({ title: 'Sugestão ignorada' });
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro ao ignorar sugestão', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const handleSmartMatch = async () => {
    setRunningSmartMatch(true);
    try {
      const res = await tiktokService.smartMatch();
      toast({
        title: 'Vínculo inteligente concluído',
        description: `${res.auto_linked} vinculados · ${res.suggested} sugestões · ${res.unmatched} sem correspondência`,
      });
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro no vínculo inteligente', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setRunningSmartMatch(false);
    }
  };

  const handleRetryErrors = async () => {
    setRetryingErrors(true);
    try {
      const res = await tiktokService.pushStock({ only_errors: true });
      toast({
        title: res.failed > 0 ? 'Reenvio concluído com falhas' : 'Reenvio concluído',
        description: `${res.processed} atualizados · ${res.failed} falha(s)`,
        variant: res.failed > 0 ? 'destructive' : 'default',
      });
      await onRefresh();
    } catch (err) {
      toast({ title: 'Erro ao reenviar', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setRetryingErrors(false);
    }
  };

  const visibleRows = showAllRows ? filtered : filtered.slice(0, 200);

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">Anúncios no TikTok</div>
            <div className="text-xl font-bold">{summary.total_listings}</div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">Total de SKUs</div>
            <div className="text-xl font-bold">{summary.total_skus}</div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">SKUs vinculados</div>
            <div className="text-xl font-bold text-emerald-600">{summary.matched_skus}</div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">Sugestões pendentes</div>
            <div className="text-xl font-bold text-blue-600">{summary.suggested_skus ?? counts.suggested}</div>
          </div>
          <div className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">Sem correspondência</div>
            <div className="text-xl font-bold text-amber-600">{summary.unmatched_skus}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por SKU, título no TikTok ou produto..."
            className="pl-9"
          />
        </div>
        <Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onClick={() => setFilter('all')}>
          Todos ({mappings.length})
        </Button>
        <Button size="sm" variant={filter === 'linked' ? 'default' : 'outline'} onClick={() => setFilter('linked')}>
          Vinculados ({counts.linked})
        </Button>
        <Button size="sm" variant={filter === 'suggested' ? 'default' : 'outline'} onClick={() => setFilter('suggested')}>
          Sugestões ({counts.suggested})
        </Button>
        <Button size="sm" variant={filter === 'error' ? 'destructive' : 'outline'} onClick={() => setFilter('error')}>
          Com erro ({counts.error})
        </Button>
        <Button size="sm" variant={filter === 'unmatched' ? 'default' : 'outline'} onClick={() => setFilter('unmatched')}>
          Sem vínculo ({counts.unmatched})
        </Button>
        <Button size="sm" variant="secondary" disabled={runningSmartMatch} onClick={handleSmartMatch}>
          {runningSmartMatch ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Sparkles className="h-3.5 w-3.5 mr-1" />}
          Vincular automaticamente
        </Button>
        {counts.error > 0 && (
          <Button size="sm" variant="outline" disabled={retryingErrors} onClick={handleRetryErrors}>
            {retryingErrors ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <RotateCcw className="h-3.5 w-3.5 mr-1" />}
            Reenviar com erro ({counts.error})
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Anúncio / SKU TikTok</TableHead>
                <TableHead>Produto / Variação no sistema</TableHead>
                <TableHead>Est. TikTok</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                    Nenhum SKU encontrado.
                  </TableCell>
                </TableRow>
              )}
              {visibleRows.map((m) => {
                const badge = statusBadge(m.sync_status);
                const suggestions = Array.isArray(m.suggested_matches) ? m.suggested_matches : [];
                return (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-sm line-clamp-1">{m.tiktok_title || m.tiktok_product_id}</span>
                        {m.tiktok_status && m.tiktok_status !== 'ACTIVATE' && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                            {m.tiktok_status === 'DELETED' ? 'Excluído no TikTok' : m.tiktok_status}
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        SKU: {m.seller_sku || '—'} · ID: {m.tiktok_sku_id || m.tiktok_product_id}
                      </div>
                      {m.tiktok_variant_name && (
                        <div className="text-xs text-muted-foreground">Variação TikTok: {m.tiktok_variant_name}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {m.products?.name ? (
                        <div>
                          <div className="text-sm">{m.products.name}</div>
                          {m.product_variations?.sku && (
                            <div className="font-mono text-xs text-muted-foreground">{m.product_variations.sku}</div>
                          )}
                          {m.match_reason && (
                            <div className="text-xs text-muted-foreground">{m.match_reason}</div>
                          )}
                        </div>
                      ) : suggestions.length > 0 ? (
                        <div className="space-y-1.5">
                          {suggestions.map((s) => {
                            const btnKey = `${m.id}:${s.variation_id || s.product_id}`;
                            return (
                              <div key={btnKey} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-muted/40 px-2 py-1 text-xs">
                                <div className="min-w-0">
                                  <div className="font-medium">{s.product_name}</div>
                                  <div className="text-muted-foreground">
                                    {s.color || '—'} / {s.size || '—'}
                                    {(s.sku || s.barcode) ? ` · ${s.sku || s.barcode}` : ''}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="h-7 px-2 text-xs"
                                  disabled={savingId === btnKey}
                                  onClick={() => handleApproveSuggestion(m, s)}
                                >
                                  {savingId === btnKey ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3 mr-1" />}
                                  Aprovar
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">
                          {m.match_reason || 'Sem correspondência automática'}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{m.tiktok_stock ?? '—'}</TableCell>
                    <TableCell className="max-w-xs">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      {m.sync_error && (
                        <p className="mt-1 text-xs text-destructive break-words whitespace-normal">{m.sync_error}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setLinkingRow(m);
                            searchVariations(m.seller_sku || m.tiktok_title?.split(' ')[0] || '');
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5 mr-1" />
                          {m.product_id ? 'Trocar' : 'Vincular'}
                        </Button>
                        {!m.product_id && suggestions.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Ignorar sugestão"
                            disabled={savingId === m.id}
                            onClick={() => handleDismissSuggestion(m)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {m.product_id && (
                          <Button size="sm" variant="ghost" disabled={savingId === m.id} onClick={() => handleUnlink(m)}>
                            <Unlink className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {filtered.length > 200 && !showAllRows && (
            <div className="border-t p-3 text-center">
              <Button size="sm" variant="outline" onClick={() => setShowAllRows(true)}>
                Mostrar todos os {filtered.length} SKUs
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!linkingRow} onOpenChange={(o) => !o && setLinkingRow(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Vincular SKU manualmente</DialogTitle>
            <DialogDescription>
              {linkingRow?.tiktok_title || linkingRow?.tiktok_product_id} · SKU TikTok: {linkingRow?.seller_sku || '—'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={varQuery}
              onChange={(e) => searchVariations(e.target.value)}
              placeholder="Digite o nome do produto ou SKU da variação no sistema..."
            />
            {searchingVars && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Buscando variações...
              </div>
            )}
            <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
              {varResults.length === 0 && !searchingVars && (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  Digite ao menos 2 caracteres para buscar.
                </div>
              )}
              {varResults.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 p-2.5 hover:bg-muted/40">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{v.product_name}</div>
                    <div className="font-mono text-xs text-muted-foreground">SKU: {v.sku || v.barcode || '—'}</div>
                  </div>
                  <Button size="sm" disabled={savingId === v.id} onClick={() => handleLink(v)}>
                    {savingId === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Selecionar'}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}