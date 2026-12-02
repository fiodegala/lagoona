import { useMemo, useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Product } from '@/services/products';

type Scope = 'catalog' | 'selected' | 'filtered';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  selectedIds: string[];
  filteredIds: string[];
}

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function CatalogPdfDialog({ open, onOpenChange, products, selectedIds, filteredIds }: Props) {
  const catalogIds = useMemo(
    () => // only the "Catálogo" switch matters ("Site" is the is_active flag and is independent)
    products.filter((p) => p.visible_in_catalog !== false).map((p) => p.id),
    [products],
  );
  const now = new Date();
  const [scope, setScope] = useState<Scope>(
    selectedIds.length > 0 ? 'selected' : catalogIds.length > 0 ? 'catalog' : 'filtered',
  );
  const [title, setTitle] = useState('Catálogo');
  const [subtitle, setSubtitle] = useState(`${MONTHS[now.getMonth()]} ${now.getFullYear()}`);
  const [showRetail, setShowRetail] = useState(true);
  const [showWholesale, setShowWholesale] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);
  const [includeFinalPages, setIncludeFinalPages] = useState(true);
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [sort, setSort] = useState<'best90' | 'bestAll' | 'category'>('best90');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pct, setPct] = useState(0);

  const ids = scope === 'selected' ? selectedIds : scope === 'filtered' ? filteredIds : catalogIds;

  const handleGenerate = async () => {
    if (ids.length === 0) {
      toast.error('Nenhum produto para gerar o catálogo');
      return;
    }
    setBusy(true);
    setPct(1);
    try {
      // loaded on demand so the products page stays fast
      const { generateCatalogPdf } = await import('@/lib/catalogPdf/browser');
      const result = await generateCatalogPdf({
        productIds: ids,
        onlyInStock,
        sort,
        options: { title: title.trim() || 'Catálogo', subtitle: subtitle.trim(), showRetail, showWholesale, includeCover, includeFinalPages },
        onStatus: (msg, p) => {
          setStatus(msg);
          setPct(p);
        },
      });
      if (!result.blob) {
        toast.error('Nenhum dos produtos escolhidos tem a grade mínima (2 por tamanho ou 5 no total)');
        return;
      }
      const name = `CATALOGO_FDG_${(subtitle || title).toUpperCase().replace(/[^A-Z0-9À-Ú]+/gi, '_')}.pdf`;
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const mb = (result.blob.size / 1024 / 1024).toFixed(1).replace('.', ',');
      toast.success(`Catálogo gerado: ${result.products} produtos, ${result.pages} páginas, ${mb} MB`);
      if (result.skippedNoStock.length > 0) {
        toast.info(`${result.skippedNoStock.length} produto(s) sem grade mínima ficaram de fora`);
      }
      onOpenChange(false);
    } catch (e) {
      console.error('Catalog PDF error', e);
      toast.error('Erro ao gerar o catálogo. Tente novamente.');
    } finally {
      setBusy(false);
      setStatus('');
      setPct(0);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Gerar catálogo em PDF</DialogTitle>
          <DialogDescription>
            Monta o catálogo com fotos, cores com grade, tamanhos e preços de varejo e atacado. Arquivo leve, pronto para o WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label>Quais produtos</Label>
            <RadioGroup value={scope} onValueChange={(v) => setScope(v as Scope)} className="gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <RadioGroupItem value="catalog" /> Todos marcados como "Catálogo" ({catalogIds.length})
              </label>
              <label className={`flex items-center gap-2 ${selectedIds.length ? 'cursor-pointer' : 'opacity-50'}`}>
                <RadioGroupItem value="selected" disabled={selectedIds.length === 0} /> Selecionados na lista ({selectedIds.length})
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <RadioGroupItem value="filtered" /> Resultado da busca/filtro atual ({filteredIds.length})
              </label>
            </RadioGroup>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="cat-title">Título da capa</Label>
              <Input id="cat-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cat-sub">Subtítulo</Label>
              <Input id="cat-sub" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Ordem dos produtos</Label>
            <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="best90">Mais vendidos primeiro (últimos 90 dias)</SelectItem>
                <SelectItem value="bestAll">Mais vendidos primeiro (todo o período)</SelectItem>
                <SelectItem value="category">Por categoria (calças, camisetas, camisas…)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <label className="flex items-center justify-between gap-2">Preço de varejo <Switch checked={showRetail} onCheckedChange={setShowRetail} /></label>
            <label className="flex items-center justify-between gap-2">Preço de atacado <Switch checked={showWholesale} onCheckedChange={setShowWholesale} /></label>
            <label className="flex items-center justify-between gap-2">Capa <Switch checked={includeCover} onCheckedChange={setIncludeCover} /></label>
            <label className="flex items-center justify-between gap-2">Trocas + Atacado FDG <Switch checked={includeFinalPages} onCheckedChange={setIncludeFinalPages} /></label>
            <label className="flex items-center justify-between gap-2 col-span-2"><span>Só cores com grade mínima<span className="block text-xs text-muted-foreground">2 peças em cada tamanho ou 5 no total</span></span> <Switch checked={onlyInStock} onCheckedChange={setOnlyInStock} /></label>
          </div>

          {busy && (
            <div className="space-y-1">
              <Progress value={pct} />
              <p className="text-xs text-muted-foreground">{status}</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
          <Button onClick={handleGenerate} disabled={busy || ids.length === 0} className="gap-2">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            Gerar PDF ({ids.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
