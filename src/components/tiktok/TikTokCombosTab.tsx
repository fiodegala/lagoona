import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { tiktokService, type TikTokConfig } from '@/services/tiktokService';
import {
  deleteUnpublishedCombo,
  listCombos,
  type ComboSummaryRow,
} from '@/services/tiktokComboService';
import TikTokComboCreateDialog from './TikTokComboCreateDialog';
import TikTokComboSkusModal from './TikTokComboSkusModal';
import { Layers, Loader2, Plus, Send, Trash2, Upload, Eye } from 'lucide-react';

interface Props {
  config: TikTokConfig | null;
  stockStoreName: string;
  onRefreshAll: () => Promise<void>;
}

const DEFAULT_STOCK_STORE_ID = 'ad756bb1-e8ff-43a7-ac5c-c600ba7bd0e3';
const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function TikTokCombosTab({ config, stockStoreName, onRefreshAll }: Props) {
  const { toast } = useToast();
  const stockStoreId = config?.stock_store_id || DEFAULT_STOCK_STORE_ID;
  const [combos, setCombos] = useState<ComboSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [inspectCombo, setInspectCombo] = useState<ComboSummaryRow | null>(null);
  const [publishConfirm, setPublishConfirm] = useState<ComboSummaryRow | null>(null);

  const loadCombos = async () => {
    setLoading(true);
    try {
      const rows = await listCombos(stockStoreId);
      setCombos(rows);
    } catch (err) {
      toast({ title: 'Erro ao carregar combos', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCombos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockStoreId]);

  const handlePublish = async (combo: ComboSummaryRow) => {
    setBusyId(`pub:${combo.id}`);
    try {
      const res = await tiktokService.publishCombo(combo.id);
      if (res.skipped) {
        toast({ title: 'Combo já publicado', description: `Anúncio #${res.tiktok_product_id}` });
      } else {
        toast({
          title: 'Combo publicado no TikTok Shop',
          description: `Anúncio #${res.tiktok_product_id} (${res.tiktok_status || 'PENDING'}) com ${res.skus_created || 0} SKU(s).`,
        });
      }
      await loadCombos();
      await onRefreshAll();
    } catch (err) {
      toast({ title: 'Falha ao publicar combo', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const handlePushStock = async (combo: ComboSummaryRow) => {
    setBusyId(`stock:${combo.id}`);
    try {
      const res = await tiktokService.pushComboStock({ combo_id: combo.id });
      toast({
        title: 'Estoque do combo enviado',
        description: `${res.processed} SKU(s) atualizado(s)${res.failed ? ` · ${res.failed} falha(s)` : ''}`,
        variant: res.failed > 0 ? 'destructive' : 'default',
      });
      await loadCombos();
      await onRefreshAll();
    } catch (err) {
      toast({ title: 'Erro ao enviar estoque', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (combo: ComboSummaryRow) => {
    setBusyId(`del:${combo.id}`);
    try {
      await deleteUnpublishedCombo(combo.id);
      toast({ title: 'Combo removido' });
      await loadCombos();
    } catch (err) {
      toast({ title: 'Erro ao excluir', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          Kits publicados como anúncio único no TikTok Shop com baixa unitária em <strong>{stockStoreName}</strong>.
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Novo combo
        </Button>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Combo</TableHead>
                <TableHead>Peças / Grade</TableHead>
                <TableHead>Opções (ativas / c/ estoque)</TableHead>
                <TableHead>Preço</TableHead>
                <TableHead>Status TikTok</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Carregando combos...
                  </TableCell>
                </TableRow>
              )}
              {!loading && combos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                    <Layers className="h-6 w-6 mx-auto mb-2 opacity-50" />
                    Nenhum combo cadastrado ainda. Clique em <strong>Novo combo</strong> para começar.
                  </TableCell>
                </TableRow>
              )}
              {!loading &&
                combos.map((c) => {
                  const isPublished = Boolean(c.tiktok_product_id && c.tiktok_status !== 'DELETED');
                  const overLimit = c.active_skus > 300;
                  const priceText =
                    c.min_price == null
                      ? '—'
                      : c.min_price === c.max_price
                        ? fmtBRL(c.min_price)
                        : `${fmtBRL(c.min_price)} – ${fmtBRL(c.max_price || c.min_price)}`;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-medium text-sm">{c.name}</div>
                        <div className="text-xs text-muted-foreground">Base: {c.product_name}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div><strong>{c.quantity}</strong> peças/kit</div>
                        <div className="text-muted-foreground">
                          Tam: {c.allowed_sizes.join(', ')} · {c.allowed_colors.length} cores
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          <strong>{c.active_skus}</strong> / {c.total_skus} ativas
                        </div>
                        <div className="text-muted-foreground">{c.in_stock_active_skus} com estoque &gt; 0</div>
                      </TableCell>
                      <TableCell className="text-sm font-medium">{priceText}</TableCell>
                      <TableCell className="text-xs">
                        {isPublished ? (
                          <div className="space-y-0.5">
                            <Badge variant="default">{c.tiktok_status || 'PUBLICADO'}</Badge>
                            <div className="font-mono text-[11px] text-muted-foreground">#{c.tiktok_product_id}</div>
                          </div>
                        ) : (
                          <Badge variant="secondary">Não publicado</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => setInspectCombo(c)}>
                            <Eye className="h-3.5 w-3.5 mr-1" /> Opções
                          </Button>
                          {!isPublished ? (
                            <>
                              <Button
                                size="sm"
                                disabled={busyId !== null || c.active_skus === 0 || overLimit}
                                title={overLimit ? 'Reduza para até 300 SKUs ativos antes de publicar' : undefined}
                                onClick={() => setPublishConfirm(c)}
                              >
                                {busyId === `pub:${c.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Send className="h-3.5 w-3.5 mr-1" />}
                                Publicar
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busyId !== null}
                                onClick={() => handleDelete(c)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId !== null}
                              onClick={() => handlePushStock(c)}
                            >
                              {busyId === `stock:${c.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Upload className="h-3.5 w-3.5 mr-1" />}
                              Enviar estoque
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

      <TikTokComboCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        stockStoreId={stockStoreId}
        stockStoreName={stockStoreName}
        onCreated={loadCombos}
      />

      <TikTokComboSkusModal
        combo={inspectCombo}
        stockStoreId={stockStoreId}
        stockStoreName={stockStoreName}
        onClose={() => setInspectCombo(null)}
        onChanged={loadCombos}
      />

      <AlertDialog open={Boolean(publishConfirm)} onOpenChange={(v) => !v && setPublishConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publicar combo no TikTok Shop?</AlertDialogTitle>
            <AlertDialogDescription>
              O combo <strong>{publishConfirm?.name}</strong> será criado como um anúncio novo com{' '}
              <strong>{publishConfirm?.active_skus}</strong> SKU(s) ativos, estoque calculado de{' '}
              <strong>{stockStoreName}</strong>, tabela de medidas e marca FDG.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = publishConfirm;
                setPublishConfirm(null);
                if (target) handlePublish(target);
              }}
            >
              Publicar agora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}