import { useQuery } from '@tanstack/react-query';
import BlackReminderView from '@/components/BlackReminderView';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Check, PackageCheck } from 'lucide-react';
import { blackStage, BLACK_STAGE_LABELS, type BlackReminder, type BlackScriptStep } from '@/lib/black';
import { supabase } from '@/integrations/supabase/client';

type Props = Omit<React.ComponentProps<typeof BlackReminderView>, 'reminder'> & {
  reminder: BlackReminder;
  onStep: (step: BlackScriptStep) => void;
  giftConfigured: boolean;
};

export default function BlackScriptView({ onStep, giftConfigured, ...props }: Props) {
  const { reminder, saving } = props;
  const stage = blackStage(reminder);
  const records = [
    { label: 'Mensagem inicial enviada', at: reminder.sent_at, by: reminder.sent_by },
    { label: 'Resposta autorizada', at: reminder.response_at, by: reminder.response_by },
    { label: 'Mensagem do presente enviada', at: reminder.gift_sent_at, by: reminder.gift_sent_by },
    { label: 'Presente retirado', at: reminder.collected_at, by: reminder.collected_by },
  ];
  const ids = [...new Set(records.flatMap((record) => record.by ? [record.by] : []))];
  const { data: names = [] } = useQuery({
    queryKey: ['black-script-staff', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_staff_names', { _user_ids: ids });
      if (error) throw error;
      return data || [];
    },
  });
  const waitingResponse = stage === 2 && !reminder.response_at;
  return <div className="space-y-4">
    <ol className="grid grid-cols-3 gap-2" aria-label="Etapas da Black">
      {([1, 2, 3] as const).map((item) => <li key={item} aria-current={stage === item ? 'step' : undefined} className={stage === item ? 'border-b-2 border-primary pb-2 text-sm font-semibold text-primary' : 'border-b pb-2 text-sm text-muted-foreground'}>{BLACK_STAGE_LABELS[item]}</li>)}
    </ol>
    {reminder.collected_at && <Badge variant="secondary">Concluído · presente retirado</Badge>}
    {waitingResponse && <div className="space-y-1.5">
      <Button variant="outline" className="w-full whitespace-normal" disabled={saving} onClick={() => onStep('response')}><Check className="h-4 w-4 mr-2 shrink-0" />Cliente respondeu e autorizou</Button>
      <p className="text-xs text-muted-foreground">Quando o cliente responder, confirme acima para liberar o registro de envio da segunda mensagem.</p>
    </div>}
    {stage === 2 && !giftConfigured && <p role="status" className="text-xs text-muted-foreground">Usando texto provisório — você pode personalizar a mensagem definitiva em Regras.</p>}
    <BlackReminderView {...props}
      hideMessage={stage === 3}
      sendDisabled={waitingResponse || !!reminder.collected_at}
      messageLabel={stage === 1 ? 'Mensagem inicial' : 'Mensagem do presente'}
      onMarkSent={stage === 1 ? () => onStep('initial') : stage === 2 && !waitingResponse ? () => onStep('gift') : undefined}
      markSentLabel={stage === 1 ? 'Mensagem inicial enviada' : 'Mensagem do presente enviada'}
    />
    {stage === 3 && !reminder.collected_at && <Button className="w-full" disabled={saving} onClick={() => onStep('collected')}><PackageCheck className="h-4 w-4 mr-2" />Confirmar retirada do presente</Button>}
    <ul className="space-y-2 border-t pt-3 text-xs text-muted-foreground" aria-label="Histórico do script">
      {records.map((record) => <li key={record.label} className="flex flex-wrap justify-between gap-1"><span>{record.label}</span><span>{record.at ? `${new Date(record.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · ${names.find((person) => person.user_id === record.by)?.full_name || 'Equipe'}` : 'Pendente'}</span></li>)}
    </ul>
  </div>;
}