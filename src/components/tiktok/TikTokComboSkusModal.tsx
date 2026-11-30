import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  bulkUpdateComboSkusActive,
  bulkUpdateComboSkusPrice,
  loadComboSkuDetails,
  updateComboSku,
  type ComboSkuDetailRow,
  type ComboSummaryRow,
} from '@/services/tiktokComboService';
import { calculateComboNetProceeds } from '@/lib/tiktokComboRules';
import { AlertTriangle, Loader2, Search } from 'lucide-react';

interface Props {
  combo: ComboSummaryRow | null;
  stockStoreId: string;
  stockStoreName: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

const PAGE_SIZE = 50;
const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function TikTokComboSkusModal({ combo, stockStoreId, stockStoreName, onClose, onChanged }: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<ComboSkuDetailRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'zero'>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(0);
  const [bulkPrice, setBulkPrice] = useState('');
  const [editingPrices, setEditingPrices] = useState<Record<string, string>>({});

  const reload = async () => {
    if (!combo) return;
    setLoading(true);
    try {
      const data = await loadComboSkuDetails(combo.id, combo.product_id, stockStoreId);
      setRows(data);
      setEditingPrices({});
    } catch (err) {
      toast({ title: 'Erro ao carregar opções', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (combo) {
      setPage(0);
      setSearch('');
      setSizeFilter('all');
      setStockFilter('all');
      setActiveFilter('all');
      reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combo?.id, stockStoreId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (sizeFilter !== 'all' && r.size_name !== sizeFilter) return false;
      if (stockFilter === 'in_stock' && r.calculated_stock <= 0) return false;
      if (stockFilter === 'zero' && r.calculated_stock > 0) return false;
      if (activeFilter === 'active' && !r.is_active) return false;
      if (activeFilter === 'inactive' && r.is_active) return false;
      if (q) {
        const hay = `${r.seller_sku} ${r.colors_label} ${r.size_name} ${r.recipe.map((i) => i.color).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, sizeFilter, stockFilter, activeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const activeCount = useMemo(() => rows.filter((r) => r.is_active).length, [rows]);
  const sizes = useMemo(() => Array.from(new Set(rows.map((r) => r.size_name))), [rows]);
  const isPublished = Boolean(combo?.tiktok_product_id && combo?.tiktok_status !== 'DELETED');

  const toggleActive = async (row: ComboSkuDetailRow) => {
    const next = !row.is_active;
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_active: next } : r)));
    try {
      await updateComboSku(row.id, { is_active: next });
      await onChanged();
    } catch (err) {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_active: !next } : r)));
      toast({ title: 'Erro ao atualizar opção', description: String((err as Error).message), variant: 'destructive' });
    }
  };

  const saveSinglePrice = async (row: ComboSkuDetailRow) => {
    const raw = editingPrices[row.id];
    if (raw === undefined) return;
    const parsed = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast({ title: 'Preço inválido', variant: 'destructive' });
      return;
    }
    try {
      await updateComboSku(row.id, { price: Number(parsed.toFixed(2)) });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, price: Number(parsed.toFixed(2)) } : r)));
      setEditingPrices((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      toast({ title: 'Preço atualizado' });
      await onChanged();
    } catch (err) {
      toast({ title: 'Erro ao salvar preço', description: String((err as Error).message), variant: 'destructive' });
    }
  };

  const runBulkActive = async (targetIds: string[], nextActive: boolean, label: string) => {
    if (targetIds.length === 0) return;
    setBusy(true);
    try {
      await bulkUpdateComboSkusActive(targetIds, nextActive);
      await reload();
      await onChanged();
      toast({ title: label, description: `${targetIds.length} opção(ões) atualizada(s).` });
    } catch (err) {
      toast({ title: 'Erro na atualização em massa', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const applyBulkPrice = async () => {
    if (!combo) return;
    const parsed = parseFloat(bulkPrice.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast({ title: 'Informe um preço válido', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      await bulkUpdateComboSkusPrice(combo.id, Number(parsed.toFixed(2)));
      await reload();
      await onChanged();
      setBulkPrice('');
      toast({ title: 'Preço aplicado', description: `${fmtBRL(parsed)} aplicado às opções ativas.` });
    } catch (err) {
      toast({ title: 'Erro ao aplicar preço', description: String((err as Error).message), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(combo)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{combo?.name} — Opções, receita e preços</DialogTitle>
          <DialogDescription>
            Ativas: <strong>{activeCount}</strong> / {rows.length} · Estoque calculado em <strong>{stockStoreName}</strong>.
            {isPublished && ` Publicado (#${combo?.tiktok_product_id}).`}
          </DialogDescription>
        </DialogHeader>

        {activeCount > 300 && !isPublished && (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              O TikTok Shop permite no máximo 300 SKUs por anúncio ({activeCount} ativas agora). Use os filtros abaixo para desmarcar opções sem estoque ou combinações indesejadas antes de publicar.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input className="pl-8 h-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar SKU ou cor..." />
          </div>
          <Select value={sizeFilter} onValueChange={(v) => { setSizeFilter(v); setPage(0); }}>
            <SelectTrigger className="w-[110px] h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tam: Todos</SelectItem>
              {sizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={stockFilter} onValueChange={(v) => { setStockFilter(v as typeof stockFilter); setPage(0); }}>
            <SelectTrigger className="w-[140px] h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Estoque: Todos</SelectItem>
              <SelectItem value="in_stock">Com estoque (&gt;0)</SelectItem>
              <SelectItem value="zero">Sem estoque (0)</SelectItem>
            </SelectContent>
          </Select>
          <Select value={activeFilter} onValueChange={(v) => { setActiveFilter(v as typeof activeFilter); setPage(0); }}>
            <SelectTrigger className="w-[130px] h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Status: Todas</SelectItem>
              <SelectItem value="active">Marcadas</SelectItem>
              <SelectItem value="inactive">Desmarcadas</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!isPublished && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => runBulkActive(rows.filter((r) => r.calculated_stock <= 0 && r.is_active).map((r) => r.id), false, 'Opções sem estoque desmarcadas')}>
                Desmarcar sem estoque
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => runBulkActive(filtered.filter((r) => r.is_active).map((r) => r.id), false, 'Filtradas desmarcadas')}>
                Desmarcar filtradas ({filtered.length})
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => runBulkActive(filtered.filter((r) => !r.is_active).map((r) => r.id), true, 'Filtradas marcadas')}>
                Marcar filtradas
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <Input className="w-28 h-8 text-xs" placeholder="Ex.: 112,90" value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} />
              <Button size="sm" variant="secondary" disabled={busy || !bulkPrice} onClick={applyBulkPrice}>
                Aplicar preço às ativas
              </Button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto rounded-md border">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">Ativo</TableHead>
                  <TableHead>SKU / Opção</TableHead>
                  <TableHead>Receita ({stockStoreName})</TableHead>
                  <TableHead>Estoque kit</TableHead>
                  <TableHead>Sugerido / Sobra / Lucro</TableHead>
                  <TableHead>Preço venda</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Nenhuma opção encontrada.</TableCell></TableRow>
                )}
                {pageRows.map((r) => {
                  const currentPrice = editingPrices[r.id] !== undefined ? Number(editingPrices[r.id].replace(',', '.')) || r.price : r.price;
                  const fee = calculateComboNetProceeds(currentPrice);
                  const profit = r.cost_sum != null ? fee.net - r.cost_sum : null;
                  return (
                    <TableRow key={r.id} className={!r.is_active ? 'opacity-50' : undefined}>
                      <TableCell>
                        <Checkbox disabled={isPublished} checked={r.is_active} onCheckedChange={() => toggleActive(r)} />
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-mono font-medium">{r.seller_sku}</div>
                        <div className="text-muted-foreground">{r.size_name} · {r.colors_label}</div>
                        {r.sync_error && <div className="text-destructive mt-0.5">{r.sync_error}</div>}
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.recipe.map((it) => (
                          <div key={it.variacao_id}>
                            {it.quantidade}× {it.color} {it.size} <span className="text-muted-foreground">(saldo: {it.stock})</span>
                          </div>
                        ))}
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.calculated_stock > 0 ? 'default' : 'secondary'}>{r.calculated_stock}</Badge>
                        {r.tiktok_stock != null && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">TikTok: {r.tiktok_stock}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          Sugerido: <strong>{fmtBRL(r.suggested_price)}</strong>{' '}
                          <span className="text-muted-foreground">(atacado {fmtBRL(r.wholesale_sum)})</span>
                        </div>
                        <div>
                          Sobra no bolso: <strong>{fmtBRL(fee.net)}</strong>{' '}
                          <span className="text-muted-foreground">
                            (taxas: {fmtBRL(fee.totalDeductions)} = com. {Math.round(fee.commissionRate * 100)}% + frete 6% + fixa {fmtBRL(fee.fixedFee)} + imp. 6% + afil. 10%)
                          </span>
                        </div>
                        {r.cost_sum != null && profit != null && (
                          <div>
                            Custo: {fmtBRL(r.cost_sum)} · Lucro:{' '}
                            <strong className={profit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}>
                              {fmtBRL(profit)}
                            </strong>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Input
                            className="w-24 h-8 text-xs"
                            disabled={isPublished}
                            value={editingPrices[r.id] ?? r.price.toFixed(2)}
                            onChange={(e) => setEditingPrices((p) => ({ ...p, [r.id]: e.target.value }))}
                          />
                          {!isPublished && editingPrices[r.id] !== undefined && (
                            <Button size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => saveSinglePrice(r)}>
                              Salvar
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          <span>Mostrando {filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} de {filtered.length}</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Anterior</Button>
            <span>Página {safePage + 1} / {totalPages}</span>
            <Button size="sm" variant="outline" disabled={safePage + 1 >= totalPages} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>Próxima</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}