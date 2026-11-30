import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  createComboWithOptions,
  loadProductVariationsForCombo,
  type BaseProductForCombo,
} from '@/services/tiktokComboService';
import { calculateComboNetProceeds, generateComboOptions } from '@/lib/tiktokComboRules';
import { AlertTriangle, Loader2, Search } from 'lucide-react';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stockStoreId: string;
  stockStoreName: string;
  onCreated: () => Promise<void>;
}

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function TikTokComboCreateDialog({ open, onOpenChange, stockStoreId, stockStoreName, onCreated }: Props) {
  const { toast } = useToast();
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [baseProduct, setBaseProduct] = useState<BaseProductForCombo | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(false);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('3');
  const [fixedPriceInput, setFixedPriceInput] = useState('');
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const all: Array<{ id: string; name: string }> = [];
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase.from('products').select('id, name').order('name').range(from, from + 999);
        if (!data || data.length === 0) break;
        all.push(...data);
        if (data.length < 1000) break;
      }
      setProducts(all);
    })();
  }, [open]);

  useEffect(() => {
    if (!selectedProductId) {
      setBaseProduct(null);
      setSelectedSizes([]);
      setSelectedColors([]);
      return;
    }
    let cancelled = false;
    setLoadingProduct(true);
    loadProductVariationsForCombo(selectedProductId, stockStoreId)
      .then((bp) => {
        if (cancelled) return;
        setBaseProduct(bp);
        setSelectedSizes(bp.sizes);
        setSelectedColors(bp.colors);
        if (!name.trim()) setName(`Kit ${Math.max(2, Number(quantity) || 3)} ${bp.name}`);
      })
      .catch((err) => {
        if (!cancelled) toast({ title: 'Erro ao carregar variações', description: String(err.message || err), variant: 'destructive' });
      })
      .finally(() => {
        if (!cancelled) setLoadingProduct(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProductId, stockStoreId]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 60);
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 60);
  }, [products, productSearch]);

  const colorStockSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of baseProduct?.variations || []) {
      map.set(v.color, (map.get(v.color) || 0) + Math.max(0, v.stock));
    }
    return map;
  }, [baseProduct]);

  const parsedQty = Math.max(2, Math.min(20, Math.floor(Number(quantity) || 0)));
  const parsedFixedPrice = useMemo(() => {
    const cleaned = fixedPriceInput.trim().replace(',', '.');
    if (!cleaned) return null;
    const n = parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : null;
  }, [fixedPriceInput]);

  const previewOptions = useMemo(() => {
    if (!baseProduct || selectedSizes.length === 0 || selectedColors.length === 0) return [];
    if (parsedQty < 2) return [];
    return generateComboOptions({
      productName: baseProduct.name,
      productWholesalePrice: baseProduct.wholesale_price,
      productRetailPrice: baseProduct.price,
      productImageUrl: baseProduct.image_url,
      quantity: parsedQty,
      variations: baseProduct.variations,
      allowedSizes: selectedSizes,
      allowedColors: selectedColors,
      fixedPrice: parsedFixedPrice,
    });
  }, [baseProduct, selectedSizes, selectedColors, parsedQty, parsedFixedPrice]);

  const sampleSuggestedPrice = previewOptions[0]?.suggested_price || 0;
  const samplePrice = previewOptions[0]?.price || 0;
  const sampleWholesale = previewOptions[0]?.wholesale_sum || 0;
  const sampleBreakdown = samplePrice > 0 ? calculateComboNetProceeds(samplePrice) : null;
  const sampleCostSum = baseProduct?.cost_price != null ? Number((baseProduct.cost_price * parsedQty).toFixed(2)) : null;
  const sampleProfit = sampleBreakdown && sampleCostSum != null ? sampleBreakdown.net - sampleCostSum : null;

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  const handleCreate = async () => {
    if (!baseProduct || !name.trim()) {
      toast({ title: 'Preencha nome e produto base', variant: 'destructive' });
      return;
    }
    if (previewOptions.length === 0) {
      toast({ title: 'Nenhuma combinação gerada', description: 'Selecione ao menos 1 tamanho e 1 cor.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const res = await createComboWithOptions({
        name: name.trim(),
        baseProduct,
        quantity: parsedQty,
        allowedSizes: selectedSizes,
        allowedColors: selectedColors,
        customOptions: previewOptions,
      });
      toast({
        title: 'Combo criado em rascunho',
        description: `${res.skusCount} opções geradas. Revise e edite antes de publicar no TikTok.`,
      });
      setSelectedProductId('');
      setName('');
      setQuantity('3');
      setFixedPriceInput('');
      setProductSearch('');
      onOpenChange(false);
      await onCreated();
    } catch (err) {
      const message = err instanceof Error && err.message.startsWith('Não foi possível')
        ? err.message
        : 'Não foi possível criar o combo. Tente novamente; se o problema continuar, avise o administrador.';
      toast({ title: 'Erro ao criar combo', description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo combo para TikTok Shop</DialogTitle>
          <DialogDescription>
            Gera todas as combinações de cores por tamanho (mesmo tamanho em todas as peças) com preço sugerido e receita unitária.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Nome do combo</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Kit 3 Cuecas FDG" />
            </div>
            <div className="space-y-1.5">
              <Label>Peças no kit</Label>
              <Input type="number" min={2} max={20} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Preço fixo (opcional)</Label>
              <Input value={fixedPriceInput} onChange={(e) => setFixedPriceInput(e.target.value)} placeholder="Sugerido" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Produto base do sistema</Label>
            <div className="relative">
              <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                className="pl-8"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar produto (ex.: CUECA FDG)..."
              />
            </div>
            <div className="max-h-36 overflow-y-auto rounded-md border divide-y text-sm">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedProductId(p.id);
                    if (!name.trim()) setName(`Kit ${parsedQty} ${p.name}`);
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-muted/60 ${selectedProductId === p.id ? 'bg-primary/10 font-medium' : ''}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          {loadingProduct && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando variações e estoque ({stockStoreName})...
            </div>
          )}

          {baseProduct && !loadingProduct && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Tamanhos permitidos ({selectedSizes.length}/{baseProduct.sizes.length})</Label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedSizes(selectedSizes.length === baseProduct.sizes.length ? [] : baseProduct.sizes)}>
                    {selectedSizes.length === baseProduct.sizes.length ? 'Desmarcar todos' : 'Marcar todos'}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {baseProduct.sizes.map((s) => (
                    <label key={s} htmlFor={`combo-size-${s}`} className="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm cursor-pointer select-none">
                      <Checkbox id={`combo-size-${s}`} checked={selectedSizes.includes(s)} onCheckedChange={() => toggleItem(selectedSizes, s, setSelectedSizes)} />
                      <span>{s}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>Cores permitidas ({selectedColors.length}/{baseProduct.colors.length})</Label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedColors(baseProduct.colors.filter((c) => (colorStockSummary.get(c) || 0) > 0))}
                    >
                      Só com estoque
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedColors(selectedColors.length === baseProduct.colors.length ? [] : baseProduct.colors)}>
                      {selectedColors.length === baseProduct.colors.length ? 'Desmarcar todas' : 'Marcar todas'}
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto rounded-md border p-2">
                  {baseProduct.colors.map((c) => (
                    <label key={c} htmlFor={`combo-color-${c}`} className="flex items-center justify-between gap-1 rounded px-2 py-1 text-xs hover:bg-muted/50 cursor-pointer select-none">
                      <span className="flex items-center gap-1.5 truncate">
                        <Checkbox id={`combo-color-${c}`} checked={selectedColors.includes(c)} onCheckedChange={() => toggleItem(selectedColors, c, setSelectedColors)} />
                        <span className="truncate">{c}</span>
                      </span>
                      <Badge variant="outline" className="text-[10px] shrink-0">{colorStockSummary.get(c) || 0}</Badge>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-sm">
                  <span>Prévia: {previewOptions.length} combinações geradas</span>
                  {samplePrice > 0 && (
                    <span>
                      {parsedFixedPrice ? `Preço fixo: ${fmtBRL(samplePrice)} (sugerido: ${fmtBRL(sampleSuggestedPrice)})` : `Preço sugerido: ${fmtBRL(sampleSuggestedPrice)}`}
                    </span>
                  )}
                </div>
                {sampleBreakdown && (
                  <div className="text-muted-foreground space-y-0.5">
                    <p>
                      Atacado das peças: {fmtBRL(sampleWholesale)} · Taxas TikTok (comissão {Math.round(sampleBreakdown.commissionRate * 100)}% {fmtBRL(sampleBreakdown.commission)} + frete {fmtBRL(sampleBreakdown.shippingProgram)} + fixa {fmtBRL(sampleBreakdown.fixedFee)} + imposto 6% {fmtBRL(sampleBreakdown.tax)} + afiliado 10% {fmtBRL(sampleBreakdown.affiliate)}) → sobra no bolso{' '}
                      <strong className="text-foreground">{fmtBRL(sampleBreakdown.net)}</strong>.
                    </p>
                    {sampleCostSum != null && sampleProfit != null && (
                      <p>
                        Custo cadastrado ({parsedQty}× {fmtBRL(baseProduct.cost_price!)} = {fmtBRL(sampleCostSum)}) → lucro sobre o custo:{' '}
                        <strong className={sampleProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}>
                          {fmtBRL(sampleProfit)}
                        </strong>.
                      </p>
                    )}
                  </div>
                )}
                {previewOptions.length > 300 && (
                  <div className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400 pt-1">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      O TikTok Shop aceita até 300 SKUs por anúncio. Você pode salvar todas as {previewOptions.length} combinações e desmarcar as desejadas antes de publicar.
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={handleCreate} disabled={saving || !baseProduct || previewOptions.length === 0}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Criar combo (sem publicar)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}