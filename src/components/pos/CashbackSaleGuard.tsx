import { useState } from 'react';
import { AlertCircle, CheckCircle2, Gift, Loader2, RotateCcw, WalletCards } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Customer } from '@/components/pos/CustomerSelector';
import { ActiveCustomerCashback } from '@/hooks/useActiveCustomerCashback';
import { useSaleActionTags } from '@/hooks/useSaleActionTags';
import { formatBRL, formatDateBR } from '@/lib/cashback';

export type CashbackNoticeStatus = 'used' | 'not_cashback' | 'below_minimum';

export interface CashbackSaleDecision {
  reminderId: string;
  status: CashbackNoticeStatus;
  discountAmount: number;
  /** Etiqueta incluída automaticamente pela confirmação; pode ser removida ao rever. */
  autoTagId?: string;
}

interface CashbackSaleGuardProps {
  customer: Customer;
  reminders: ActiveCustomerCashback[];
  isLoading: boolean;
  isError: boolean;
  totalBeforeCashback: number;
  decision: CashbackSaleDecision | null;
  onDecision: (decision: CashbackSaleDecision | null) => void;
  onRetry: () => void;
  actionTagIds?: string[];
  onActionTagsChange?: (ids: string[]) => void;
}

const missingForCashback = (total: number, minimum: number) => Math.max(0, minimum - total);
const isCashbackEligible = (total: number, minimum: number) => missingForCashback(total, minimum) < 0.01;

function CashbackProgress({ reminder, total }: { reminder: ActiveCustomerCashback; total: number }) {
  const missing = missingForCashback(total, Number(reminder.min_use_value));
  const eligible = missing < 0.01;
  const progress = Number(reminder.min_use_value) > 0
    ? Math.min(100, Math.max(0, (total / Number(reminder.min_use_value)) * 100))
    : 100;

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Cashback disponível</p>
          <p className="text-2xl font-bold text-primary">{formatBRL(Number(reminder.cashback_value))}</p>
        </div>
        <Badge variant={eligible ? 'default' : 'secondary'}>
          {eligible ? 'Cashback liberado' : 'Compra mínima não atingida'}
        </Badge>
      </div>
      <div className="space-y-2">
        <div className="flex justify-between gap-3 text-sm">
          <span>Total desta compra: <strong>{formatBRL(total)}</strong></span>
          <span>Mínimo: <strong>{formatBRL(Number(reminder.min_use_value))}</strong></span>
        </div>
        <Progress value={progress} aria-label="Progresso para liberar o cashback" />
        {eligible ? (
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <CheckCircle2 className="h-4 w-4" /> O cliente já pode usar este cashback.
          </p>
        ) : (
          <p className="text-sm font-medium">
            Faltam <strong className="text-primary">{formatBRL(missing)}</strong> para liberar o cashback.
          </p>
        )}
      </div>
    </div>
  );
}

export default function CashbackSaleGuard({
  customer,
  reminders,
  isLoading,
  isError,
  totalBeforeCashback,
  decision,
  onDecision,
  onRetry,
  actionTagIds = [],
  onActionTagsChange,
}: CashbackSaleGuardProps) {
  const { data: actionTags = [] } = useSaleActionTags();
  const [selectedId, setSelectedId] = useState('');
  const selected = reminders.find((reminder) => reminder.id === selectedId) || null;
  const decidedReminder = reminders.find((reminder) => reminder.id === decision?.reminderId) || null;
  const mustDecide = reminders.length > 0 && !decision;

  const confirm = (status: CashbackNoticeStatus) => {
    if (!selected) return;
    const cashbackTag = status === 'used'
      ? actionTags.find((tag) => tag.is_active && tag.name.trim().toLowerCase() === 'cashback')
      : undefined;
    const autoTagId = cashbackTag && !actionTagIds.includes(cashbackTag.id) ? cashbackTag.id : undefined;
    if (autoTagId) onActionTagsChange?.([...actionTagIds, autoTagId]);
    onDecision({
      reminderId: selected.id,
      status,
      discountAmount: status === 'used' ? Number(selected.cashback_value) : 0,
      ...(autoTagId ? { autoTagId } : {}),
    });
  };

  const review = () => {
    if (decision?.autoTagId) onActionTagsChange?.(actionTagIds.filter((id) => id !== decision.autoTagId));
    setSelectedId(decision?.reminderId || '');
    onDecision(null);
  };

  if (isLoading) {
    return <div className="mb-4 flex items-center gap-2 rounded-lg border p-3 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Verificando cashback do cliente…</div>;
  }

  if (isError) {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
        <span>Não foi possível verificar o cashback deste cliente.</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}><RotateCcw className="mr-2 h-4 w-4" />Tentar novamente</Button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
        {reminders.length === 0 ? (
          <div className="flex items-center gap-2"><WalletCards className="h-4 w-4 text-muted-foreground" /><span>Nenhum cashback ativo para <strong>{customer.name}</strong>.</span></div>
        ) : decision?.status === 'used' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-medium text-primary"><CheckCircle2 className="h-4 w-4" />Cashback de {formatBRL(decision.discountAmount)} aplicado. A venda será marcada como CASHBACK.</div>
            <Button type="button" variant="ghost" size="sm" onClick={review}>Rever</Button>
          </div>
        ) : decision ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{decision.status === 'below_minimum' ? 'Compra abaixo do mínimo; nenhum cashback foi aplicado.' : 'O vendedor informou o benefício; nenhum cashback foi aplicado nesta venda.'}</span>
            <Button type="button" variant="ghost" size="sm" onClick={review}>Rever</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2"><Gift className="h-4 w-4 text-primary" /><strong>Confirme o cashback ativo antes do pagamento.</strong></div>
        )}
      </div>

      <Dialog open={mustDecide} onOpenChange={() => undefined}>
        <DialogContent
          className="max-w-2xl max-h-[90vh] overflow-y-auto [&>button:last-child]:hidden"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl"><Gift className="h-6 w-6 text-primary" />Cashback ativo para este cliente</DialogTitle>
            <DialogDescription>Informe o cliente e confirme a decisão antes de escolher a forma de pagamento.</DialogDescription>
          </DialogHeader>

          <div className="rounded-lg bg-muted/50 p-3 text-sm">
            <p className="font-semibold">{customer.name}</p>
            <p className="text-muted-foreground">{[customer.document, customer.phone].filter(Boolean).join(' • ') || 'Cliente cadastrado'}</p>
          </div>

          {reminders.length > 1 && (
            <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>Este cliente tem {reminders.length} cashbacks válidos. Escolha <strong>apenas um</strong> para esta venda; os outros continuarão ativos.</span>
            </div>
          )}

          <RadioGroup value={selectedId} onValueChange={setSelectedId} className="space-y-3" aria-label="Cashbacks ativos do cliente">
            {reminders.map((reminder) => (
              <Label
                key={reminder.id}
                htmlFor={`cashback-${reminder.id}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors hover:bg-muted/40"
              >
                <RadioGroupItem
                  id={`cashback-${reminder.id}`}
                  value={reminder.id}
                  className="mt-1"
                  aria-label={`${formatBRL(Number(reminder.cashback_value))} de cashback, compra mínima ${formatBRL(Number(reminder.min_use_value))}, válido até ${formatDateBR(reminder.expires_at)}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{formatBRL(Number(reminder.cashback_value))} de cashback</strong>
                    <Badge variant="outline">Válido até {formatDateBR(reminder.expires_at)}</Badge>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Compra de {formatDateBR(reminder.sale_date)} em {reminder.store_name || 'loja Fio de Gala'} • Mínimo {formatBRL(Number(reminder.min_use_value))}
                  </span>
                  {reminder.message_sent_by_name && <span className="mt-1 block text-xs text-muted-foreground">Mensagem enviada por {reminder.message_sent_by_name}</span>}
                </span>
              </Label>
            ))}
          </RadioGroup>

          {selected ? <CashbackProgress reminder={selected} total={totalBeforeCashback} /> : (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Selecione um cashback para ver o progresso desta compra.</p>
          )}

          {selected && (
            <DialogFooter className="gap-2 sm:gap-2">
              {isCashbackEligible(totalBeforeCashback, Number(selected.min_use_value)) ? (
                <>
                  <Button type="button" variant="outline" onClick={() => confirm('not_cashback')}>Não aplicar nesta venda</Button>
                  <Button type="button" onClick={() => confirm('used')}>Sim, aplicar cashback e marcar CASHBACK</Button>
                </>
              ) : (
                <Button type="button" className="w-full" onClick={() => confirm('below_minimum')}>Entendi, continuar sem cashback</Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {decision && decidedReminder && decision.status !== 'used' && (
        <div className="sr-only">Cashback selecionado com validade até {formatDateBR(decidedReminder.expires_at)}.</div>
      )}
    </>
  );
}
