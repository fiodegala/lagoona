import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Upload, Trash2, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  buildBlackMessage,
  DEFAULT_BLACK_GIFT_TEMPLATE,
  DEFAULT_BLACK_TEMPLATE,
  normalizeBlackCampaignKey,
  uploadBlackImage,
  type BlackSettings,
} from '@/lib/black';

interface Store { id: string; name: string }
interface Viewer { user_id: string; all_stores: boolean; store_ids: string[] }

export const useBlackStores = () => useQuery({
  queryKey: ['black-stores'],
  queryFn: async () => {
    const { data, error } = await supabase.from('stores').select('id, name').eq('is_active', true).order('name');
    if (error) throw error;
    return (data || []) as Store[];
  },
});

export const useBlackSettings = () => useQuery({
  queryKey: ['black-settings'],
  queryFn: async () => {
    const { data, error } = await supabase.from('black_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return data as BlackSettings | null;
  },
});

export const BlackRulesTab = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: settings, isLoading } = useBlackSettings();
  const [form, setForm] = useState({
    enabled: true,
    campaign_name: 'Black Fio de Gala',
    campaign_key: 'black-2026',
    audience_mode: 'black_tag' as 'all_sales' | 'black_tag',
    message_template: DEFAULT_BLACK_TEMPLATE,
    gift_message_template: '',
    image_url: null as string | null,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setForm({
      enabled: settings.enabled,
      campaign_name: settings.campaign_name || 'Black Fio de Gala',
      campaign_key: settings.campaign_key || 'black-2026',
      audience_mode: settings.audience_mode || 'all_sales',
      message_template: settings.message_template || DEFAULT_BLACK_TEMPLATE,
      gift_message_template: settings.gift_message_template || '',
      image_url: settings.image_url || null,
    });
  }, [settings]);

  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const imageUrl = await uploadBlackImage(file);
      setForm((current) => ({ ...current, image_url: imageUrl }));
      toast.success('Imagem anexada! Clique em “Salvar regras” para liberar para a equipe.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao enviar imagem.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const campaignKey = normalizeBlackCampaignKey(form.campaign_key);
    if (!form.campaign_name.trim()) return toast.error('Informe o nome da campanha.');
    if (!campaignKey) return toast.error('Informe um código válido para a campanha.');
    if (!form.message_template.trim()) return toast.error('Escreva a mensagem da campanha.');
    setSaving(true);
    const { error } = await supabase.from('black_settings').upsert({
      id: 1,
      enabled: form.enabled,
      campaign_name: form.campaign_name.trim(),
      campaign_key: campaignKey,
      audience_mode: form.audience_mode,
      message_template: form.message_template.trim(),
      gift_message_template: form.gift_message_template.trim(),
      image_url: form.image_url,
      updated_at: new Date().toISOString(),
      updated_by: user?.id || null,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    setForm((current) => ({ ...current, campaign_key: campaignKey }));
    toast.success('Regras da Black salvas.');
    queryClient.invalidateQueries({ queryKey: ['black-settings'] });
    queryClient.invalidateQueries({ queryKey: ['black-template'] });
    queryClient.invalidateQueries({ queryKey: ['black-reminders-admin'] });
    queryClient.invalidateQueries({ queryKey: ['black-due-reminders'] });
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const sampleCustomer = {
    customer_name: 'MARIA SILVA',
    store_name: 'Bernardo Sayão',
    last_purchase_at: '2026-11-27T15:00:00-03:00',
    last_purchase_total: 299.9,
    purchase_count: 3,
    purchases_total: 749.7,
  };
  const sampleMessage = buildBlackMessage(form.message_template, sampleCustomer);
  const sampleGiftMessage = buildBlackMessage(form.gift_message_template.trim() || DEFAULT_BLACK_GIFT_TEMPLATE, sampleCustomer);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Regras da campanha Black</CardTitle>
        <CardDescription>Edite a mensagem e anexe a arte que a equipe deve enviar pelo WhatsApp aos clientes com etiqueta BLACK.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 max-w-2xl">
        <div className="flex items-center gap-3">
          <Switch checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} id="black-enabled" />
          <Label htmlFor="black-enabled">Mostrar pop-up automático para a equipe liberada</Label>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="black-name">Nome da campanha</Label>
            <Input id="black-name" value={form.campaign_name} onChange={(event) => setForm({ ...form, campaign_name: event.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="black-key">Código da campanha</Label>
            <Input id="black-key" value={form.campaign_key} onChange={(event) => setForm({ ...form, campaign_key: event.target.value })} />
            <p className="text-xs text-muted-foreground">Ex.: black-2026. Ao trocar o código, os envios começam como pendentes sem apagar a campanha anterior.</p>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
          <p className="text-sm font-medium">Público: somente vendas com a etiqueta BLACK</p>
          <p className="text-xs text-muted-foreground">Vendas canceladas, brindes e Consumidor Final ficam de fora. Cada cliente aparece uma única vez.</p>
        </div>

        <div className="space-y-2">
          <Label>Imagem da campanha</Label>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageSelect} />
          {form.image_url ? (
            <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
              <img src={form.image_url} alt="Imagem da campanha Black" className="w-full max-h-64 object-contain rounded-md bg-background border" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                  <Upload className="h-4 w-4 mr-2" /> Trocar imagem
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, image_url: null })} disabled={uploading}>
                  <Trash2 className="h-4 w-4 mr-1 text-destructive" /> Remover
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="w-full rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted/40 transition-colors flex flex-col items-center gap-2">
              {uploading ? <Loader2 className="h-7 w-7 animate-spin text-primary" /> : <ImageIcon className="h-7 w-7 text-muted-foreground" />}
              <span className="text-sm font-medium">{uploading ? 'Enviando imagem...' : 'Clique para anexar a arte da Black'}</span>
              <span className="text-xs text-muted-foreground">JPG, PNG ou WebP de até 8 MB.</span>
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="black-message">Etapa 1 · Mensagem inicial do WhatsApp</Label>
          <Textarea id="black-message" rows={7} value={form.message_template} onChange={(event) => setForm({ ...form, message_template: event.target.value })} />
          <p className="text-xs text-muted-foreground">Campos automáticos: {'{nome}'}, {'{nome_completo}'}, {'{loja}'}, {'{data_compra}'}, {'{valor_compra}'}, {'{quantidade_compras}'}, {'{total_compras}'}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="black-gift-message">Etapa 2 · Mensagem sobre o presente</Label>
          <Textarea id="black-gift-message" rows={7} value={form.gift_message_template} onChange={(event) => setForm({ ...form, gift_message_template: event.target.value })} />
          <p className="text-xs text-muted-foreground">
            {form.gift_message_template.trim() ? 'Campos automáticos: {nome}, {nome_completo}, {loja}, {data_compra}, {valor_compra}, {quantidade_compras}, {total_compras}' : 'Em branco: a etapa 2 mostra o texto provisório até você definir a mensagem definitiva aqui.'}
          </p>
        </div>

        <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Exemplo · Etapa 1 (mensagem inicial):</p>
          {form.image_url && <img src={form.image_url} alt="Prévia da campanha Black" className="max-h-44 rounded-md border bg-background object-contain" />}
          <p className="whitespace-pre-line">{sampleMessage}</p>
          <p className="text-xs font-medium text-muted-foreground border-t pt-2">Exemplo · Etapa 2 (mensagem do presente):</p>
          <p className="whitespace-pre-line">{sampleGiftMessage}</p>
        </div>

        <Button onClick={save} disabled={saving || uploading}>
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
          Salvar regras
        </Button>
      </CardContent>
    </Card>
  );
};

export const BlackViewersTab = () => {
  const queryClient = useQueryClient();
  const { data: stores = [] } = useBlackStores();
  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['black-staff'],
    queryFn: async () => {
      const { data: roles, error } = await supabase.from('user_roles').select('user_id');
      if (error) throw error;
      const ids = [...new Set((roles || []).map((role) => role.user_id))];
      if (!ids.length) return [];
      const { data: profiles, error: profilesError } = await supabase.from('profiles').select('user_id, full_name').in('user_id', ids);
      if (profilesError) throw profilesError;
      return (profiles || []).map((profile) => ({ user_id: profile.user_id, name: profile.full_name || 'Sem nome' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },
  });
  const { data: viewers = [] } = useQuery({
    queryKey: ['black-viewers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('black_viewers').select('user_id, all_stores, store_ids');
      if (error) throw error;
      return (data || []) as Viewer[];
    },
  });
  const viewerMap = useMemo(() => new Map(viewers.map((viewer) => [viewer.user_id, viewer])), [viewers]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['black-viewers'] });
    queryClient.invalidateQueries({ queryKey: ['black-viewer'] });
    queryClient.invalidateQueries({ queryKey: ['black-due-reminders'] });
  };
  const saveViewer = async (viewer: Viewer) => {
    const { error } = await supabase.from('black_viewers').upsert({ ...viewer, updated_at: new Date().toISOString() });
    if (error) return toast.error(error.message);
    refresh();
  };
  const toggleUser = async (userId: string, enabled: boolean) => {
    if (enabled) {
      await saveViewer({ user_id: userId, all_stores: true, store_ids: [] });
      toast.success('Usuário passa a receber os avisos da Black');
    } else {
      const { error } = await supabase.from('black_viewers').delete().eq('user_id', userId);
      if (error) return toast.error(error.message);
      toast.success('Usuário não recebe mais os avisos da Black');
      refresh();
    }
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quem recebe os avisos</CardTitle>
        <CardDescription>Escolha os usuários e as lojas cujos clientes cada pessoa deve contatar.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {staff.map((staffUser) => {
          const viewer = viewerMap.get(staffUser.user_id);
          return (
            <div key={staffUser.user_id} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{staffUser.name}</span>
                <Switch checked={!!viewer} onCheckedChange={(enabled) => toggleUser(staffUser.user_id, enabled)} aria-label={`Avisos da Black para ${staffUser.name}`} />
              </div>
              {viewer && (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  <label className="flex items-center gap-2 font-medium">
                    <Checkbox checked={viewer.all_stores} onCheckedChange={(checked) => saveViewer({ ...viewer, all_stores: !!checked })} />
                    Todas as lojas
                  </label>
                  {!viewer.all_stores && stores.map((store) => (
                    <label key={store.id} className="flex items-center gap-2">
                      <Checkbox checked={viewer.store_ids.includes(store.id)} onCheckedChange={(checked) => saveViewer({
                        ...viewer,
                        store_ids: checked ? [...viewer.store_ids, store.id] : viewer.store_ids.filter((id) => id !== store.id),
                      })} />
                      {store.name}
                    </label>
                  ))}
                  {!viewer.all_stores && viewer.store_ids.length === 0 && <span className="text-destructive text-xs">Marque pelo menos uma loja</span>}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
};
