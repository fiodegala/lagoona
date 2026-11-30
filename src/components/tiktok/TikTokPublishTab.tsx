import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { tiktokService, type TikTokConfig, type TikTokProductMapping } from '@/services/tiktokService';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Search, Send } from 'lucide-react';

interface LocalProductRow {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  variations_count: number;
  online_stock: number;
}

interface Props {
  config: TikTokConfig | null;
  stockStoreName?: string;
  mappings: TikTokProductMapping[];
  onPublished: () => Promise<void>;
}

export default function TikTokPublishTab({ config, stockStoreName = 'Bernardo Sayão', mappings, onPublished }: Props) {
  const { toast } = useToast();
  const [products, setProducts] = useState<LocalProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const linkedProductIds = useMemo(
    () =>
      new Set(
        mappings
          .filter((m) => m.product_id && m.tiktok_status !== 'DELETED')
          .map((m) => m.product_id) as string[],
      ),
    [mappings],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const stockStoreId = config?.stock_store_id || 'ad756bb1-e8ff-43a7-ac5c-c600ba7bd0e3';
        const fetchAllRows = async <T,>(
          buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
        ) => {
          const all: T[] = [];
          for (let from = 0; ; from += 1000) {
            const { data, error } = await buildQuery(from, from + 999);
            if (error || !data) break;
            all.push(...data);
            if (data.length < 1000) break;
          }
          return all;
        };

        const [prodRows, varRows, stockRows] = await Promise.all([
          fetchAllRows((from, to) =>
            supabase.from('products').select('id, name, price, image_url').order('name').range(from, to),
          ),
          fetchAllRows((from, to) =>
            supabase.from('product_variations').select('product_id').eq('is_active', true).range(from, to),
          ),
          fetchAllRows((from, to) =>
            supabase.from('store_stock').select('product_id, quantity').eq('store_id', stockStoreId).range(from, to),
          ),
        ]);
        if (cancelled) return;

        const varCounts = new Map<string, number>();
        for (const v of varRows) varCounts.set(v.product_id, (varCounts.get(v.product_id) || 0) + 1);

        const stockTotals = new Map<string, number>();
        for (const s of stockRows) {
          stockTotals.set(s.product_id, (stockTotals.get(s.product_id) || 0) + Math.max(0, Number(s.quantity || 0)));
        }

        setProducts(
          prodRows.map((p) => ({
            id: p.id,
            name: p.name,
            price: Number(p.price || 0),
            image_url: p.image_url,
            variations_count: varCounts.get(p.id) || 0,
            online_stock: stockTotals.get(p.id) || 0,
          })),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [config?.stock_store_id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePublish = async () => {
    const ids = Array.from(selectedIds).filter((id) => !linkedProductIds.has(id));
    if (ids.length === 0) return;
    setPublishing(true);
    let okCount = 0;
    const errors: string[] = [];

    try {
      const batchSize = 3;
      for (let i = 0; i < ids.length; i += batchSize) {
        const chunk = ids.slice(i, i + batchSize);
        const endIdx = Math.min(i + chunk.length, ids.length);
        setProgress(`Publicando lote ${i + 1}–${endIdx} de ${ids.length}...`);
        try {
          const res = await tiktokService.publishProducts(chunk, {
            save_mode: config?.default_save_mode || 'LISTING',
          });
          okCount += res.published.length;
          for (const f of res.failed) {
            const prod = products.find((p) => p.id === f.product_id);
            errors.push(`${prod?.name || f.product_id}: ${f.error}`);
          }
        } catch (err) {
          errors.push(`Lote ${i + 1}–${endIdx}: ${String((err as Error).message)}`);
        }
      }

      toast({
        title: errors.length === 0 ? 'Publicação concluída' : okCount > 0 ? 'Publicação parcial' : 'Falha ao publicar',
        description:
          errors.length === 0
            ? `${okCount} produto(s) enviados ao TikTok Shop e vinculados.`
            : `${okCount} publicados · ${errors.length} falha(s): ${errors[0]}`,
        variant: errors.length > 0 && okCount === 0 ? 'destructive' : 'default',
      });
      setSelectedIds(new Set());
      await onPublished();
    } finally {
      setPublishing(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto do sistema para publicar..."
            className="pl-9"
          />
        </div>
        <Button disabled={publishing || selectedIds.size === 0} onClick={handlePublish}>
          {publishing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
          Publicar no TikTok ({selectedIds.size})
        </Button>
      </div>

      {progress && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> {progress}
        </div>
      )}

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead>Produto</TableHead>
                <TableHead>Variações</TableHead>
                <TableHead>Varejo</TableHead>
                <TableHead>Est. ({stockStoreName})</TableHead>
                <TableHead>TikTok</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto" />
                  </TableCell>
                </TableRow>
              )}
              {!loading && filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Nenhum produto encontrado.
                  </TableCell>
                </TableRow>
              )}
              {!loading &&
                filtered.map((p) => {
                  const isLinked = linkedProductIds.has(p.id);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(p.id)}
                          disabled={isLinked || publishing}
                          onCheckedChange={() => toggle(p.id)}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          {p.image_url && (
                            <img src={p.image_url} alt="" className="h-9 w-9 rounded object-cover border shrink-0" />
                          )}
                          <span className="font-medium text-sm">{p.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{p.variations_count}</TableCell>
                      <TableCell className="text-sm">
                        {p.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </TableCell>
                      <TableCell className="text-sm">{p.online_stock}</TableCell>
                      <TableCell>
                        <Badge variant={isLinked ? 'default' : 'secondary'}>
                          {isLinked ? 'Já vinculado' : 'Não publicado'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}