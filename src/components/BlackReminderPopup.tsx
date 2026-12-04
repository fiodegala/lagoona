import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Zap, ChevronRight, Clock } from 'lucide-react';
import BlackScriptView from '@/components/BlackScriptView';
import { toast } from 'sonner';
import { blackStage, buildBlackScriptMessage, DEFAULT_BLACK_TEMPLATE, fetchBlackReminders, setBlackScriptStep, type BlackScriptStep } from '@/lib/black';

const SNOOZE_KEY = 'black-popup-snoozed';

const BlackReminderPopup = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [localImageRemoved, setLocalImageRemoved] = useState(false);

  const { data: viewer } = useQuery({
    queryKey: ['black-viewer', user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase.from('black_viewers').select('user_id, all_stores, store_ids').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: settings } = useQuery({
    queryKey: ['black-template'],
    enabled: !!viewer,
    queryFn: async () => {
      const { data, error } = await supabase.from('black_settings').select('enabled, campaign_name, message_template, gift_message_template, image_url').eq('id', 1).maybeSingle();
      if (error) throw error;
      return data ?? { enabled: true, campaign_name: 'Black Fio de Gala', message_template: DEFAULT_BLACK_TEMPLATE, gift_message_template: '', image_url: null };
    },
  });

  const { data: reminders = [] } = useQuery({
    queryKey: ['black-due-reminders', user?.id, viewer?.all_stores, (viewer?.store_ids || []).join(',')],
    enabled: !!viewer && (viewer.all_stores || (viewer.store_ids || []).length > 0) && settings?.enabled !== false,
    refetchInterval: 10 * 60 * 1000,
    queryFn: () => fetchBlackReminders({ onlyPopup: true, status: 'pending', limit: 200 }),
  });

  const queue = reminders.filter((reminder) => !doneIds.has(reminder.customer_id));
  const current = queue[Math.min(index, Math.max(queue.length - 1, 0))];

  useEffect(() => {
    if (queue.length > 0 && !open && sessionStorage.getItem(SNOOZE_KEY) !== '1') setOpen(true);
    if (queue.length === 0 && open) setOpen(false);
  }, [queue.length, open]);

  useEffect(() => {
    if (current) setMessage(buildBlackScriptMessage(settings, current));
  }, [current?.customer_id, current ? blackStage(current) : null, settings?.message_template, settings?.gift_message_template]);

  useEffect(() => () => {
    if (localImageUrl) URL.revokeObjectURL?.(localImageUrl);
  }, [localImageUrl]);

  if (!open || !current) return null;

  const imageUrl = localImageUrl ?? (localImageRemoved ? null : settings?.image_url ?? null);
  const remindLater = () => {
    sessionStorage.setItem(SNOOZE_KEY, '1');
    setOpen(false);
  };
  const skip = () => setIndex((currentIndex) => (currentIndex + 1) % queue.length);

  const attachLocalImage = (file: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      toast.error('Selecione uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (localImageUrl) URL.revokeObjectURL?.(localImageUrl);
    setLocalImageUrl(URL.createObjectURL(file));
    setLocalImageRemoved(false);
    toast.success('Imagem anexada! Copie ou baixe para enviar junto.');
  };
  const removeLocalImage = () => {
    if (localImageUrl) URL.revokeObjectURL?.(localImageUrl);
    setLocalImageUrl(null);
    setLocalImageRemoved(true);
  };

  const markStep = async (step: BlackScriptStep) => {
    setSaving(true);
    try {
      await setBlackScriptStep(current.customer_id, step);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar a etapa.');
      return;
    } finally {
      setSaving(false);
    }
    toast.success(step === 'collected' ? 'Retirada confirmada' : 'Etapa registrada');
    if (step === 'collected') setDoneIds((previous) => new Set(previous).add(current.customer_id));
    queryClient.invalidateQueries({ queryKey: ['black-due-reminders'] });
    queryClient.invalidateQueries({ queryKey: ['black-reminders-admin'] });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) remindLater(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" />
            {settings?.campaign_name || 'Black'} para avisar no WhatsApp
          </DialogTitle>
          <DialogDescription>
            {queue.length > 1 ? `${Math.min(index, queue.length - 1) + 1} de ${queue.length} clientes para avisar` : '1 cliente para avisar'}
          </DialogDescription>
        </DialogHeader>
        <BlackScriptView
          reminder={current}
          message={message}
          onMessageChange={setMessage}
          imageUrl={imageUrl}
          onAttachImage={attachLocalImage}
          onRemoveImage={removeLocalImage}
          onStep={(step) => void markStep(step)}
          giftConfigured={!!settings?.gift_message_template?.trim()}
          saving={saving}
          footer={
            <div className="flex justify-between">
              <Button variant="ghost" size="sm" onClick={remindLater}><Clock className="h-4 w-4 mr-1" /> Lembrar depois</Button>
              {queue.length > 1 && <Button variant="ghost" size="sm" onClick={skip}>Próximo <ChevronRight className="h-4 w-4 ml-1" /></Button>}
            </div>
          }
        />
      </DialogContent>
    </Dialog>
  );
};

export default BlackReminderPopup;
