import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Upload, Trash2, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useBlackStores } from '@/components/BlackSettingsTabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { uploadBlackImage } from '@/lib/black';
import { buildVipMessage, DEFAULT_VIP_GROUP_LINK, DEFAULT_VIP_TEMPLATE, type VipGroupSettings } from '@/lib/vipGroup';

interface Viewer { user_id: string; all_stores: boolean; store_ids: string[] }

export const useVipGroupSettings = () => useQuery({
  queryKey: ['vip-group-settings'],
  queryFn: async () => {
    const { data, error } = await supabase.from('vip_group_settings').select('id, group_link, message_template, image_url').eq('id', 1).maybeSingle();
    if (error) throw error;
    return data as VipGroupSettings | null;
  },
});

export const VipGroupMessageTab = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: settings, isLoading } = useVipGroupSettings();
  const [form, setForm] = useState({ group_link: DEFAULT_VIP_GROUP_LINK, message_template: DEFAULT_VIP_TEMPLATE, image_url: null as string | null });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setForm({
      group_link: settings.group_link || DEFAULT_VIP_GROUP_LINK,
      message_template: settings.message_template || DEFAULT_VIP_TEMPLATE,
      image_url: settings.image_url || null,
    });
  }, [settings]);

  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const imageUrl = await uploadBlackImage(file, 'grupo-vip');
      setForm((current) => ({ ...current, image_url: imageUrl }));
      toast.success('Imagem anexada! Clique em “Salvar” para liberar para a equipe.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao enviar imagem.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const link = form.group_link.trim();
    if (!/^https:\/\/\S+$/.test(link)) return toast.error('Informe o link do grupo começando com https://');
    if (!form.message_template.trim()) return toast.error('Escreva a mensagem do convite.');
    setSaving(true);
    const { error } = await supabase.from('vip_group_settings').upsert({
      id: 1,
      group_link: link,
      message_template: form.message_template.trim(),
      image_url: form.image_url,
      updated_at: new Date().toISOString(),
      updated_by: user?.id || null,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Convite do Grupo VIP salvo.');
    queryClient.invalidateQueries({ queryKey: ['vip-group-settings'] });
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const sample = buildVipMessage(form, { customer_name: 'MARIA SILVA', store_name: 'Bernardo Sayão' });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mensagem do convite</CardTitle>
        <CardDescription>Edite o texto, o link do grupo e a arte que a equipe envia pelo WhatsApp.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 max-w-2xl">
        <div className="space-y-1.5">
          <Label htmlFor="vip-link">Link do Grupo VIP</Label>
          <Input id="vip-link" value={form.group_link} onChange={(event) => setForm({ ...form, group_link: event.target.value })} placeholder="https://chat.whatsapp.com/..." />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vip-message">Mensagem do WhatsApp</Label>
          <Textarea id="vip-message" rows={14} value={form.message_template} onChange={(event) => setForm({ ...form, message_template: event.target.value })} />
          <p className="text-xs text-muted-foreground">Campos automáticos: {'{nome}'}, {'{nome_completo}'}, {'{loja}'}, {'{link_grupo}'}. Sem {'{link_grupo}'}, o link vai no final da mensagem.</p>
        </div>

        <div className="space-y-2">
          <Label>Imagem do convite (opcional)</Label>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageSelect} />
          {form.image_url ? (
            <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
              <img src={form.image_url} alt="Imagem do convite do Grupo VIP" className="w-full max-h-64 object-contain rounded-md bg-background border" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}><Upload className="h-4 w-4 mr-2" /> Trocar imagem</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, image_url: null })} disabled={uploading}><Trash2 className="h-4 w-4 mr-1 text-destructive" /> Remover</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="w-full rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted/40 transition-colors flex flex-col items-center gap-2">
              {uploading ? <Loader2 className="h-7 w-7 animate-spin text-primary" /> : <ImageIcon className="h-7 w-7 text-muted-foreground" />}
              <span className="text-sm font-medium">{uploading ? 'Enviando imagem...' : 'Clique para anexar a arte do Grupo VIP'}</span>
              <span className="text-xs text-muted-foreground">JPG, PNG ou WebP de até 8 MB.</span>
            </button>
          )}
        </div>

        <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Exemplo de como o cliente recebe:</p>
          <p className="whitespace-pre-line break-words">{sample}</p>
        </div>

        <Button onClick={save} disabled={saving || uploading}>
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
          Salvar
        </Button>
      </CardContent>
    </Card>
  );
};

export const VipGroupViewersTab = () => {
  const queryClient = useQueryClient();
  const { data: stores = [] } = useBlackStores();
  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['vip-group-staff'],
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
    queryKey: ['vip-group-viewers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('vip_group_viewers').select('user_id, all_stores, store_ids');
      if (error) throw error;
      return (data || []) as Viewer[];
    },
  });
  const viewerMap = useMemo(() => new Map(viewers.map((viewer) => [viewer.user_id, viewer])), [viewers]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['vip-group-viewers'] });
    queryClient.invalidateQueries({ queryKey: ['vip-group-viewer'] });
  };
  const saveViewer = async (viewer: Viewer) => {
    const { error } = await supabase.from('vip_group_viewers').upsert({ ...viewer, updated_at: new Date().toISOString() });
    if (error) return toast.error(error.message);
    refresh();
  };
  const toggleUser = async (userId: string, enabled: boolean) => {
    if (enabled) {
      await saveViewer({ user_id: userId, all_stores: true, store_ids: [] });
      toast.success('Usuário liberado para enviar convites do Grupo VIP');
    } else {
      const { error } = await supabase.from('vip_group_viewers').delete().eq('user_id', userId);
      if (error) return toast.error(error.message);
      toast.success('Usuário não envia mais convites do Grupo VIP');
      refresh();
    }
  };

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quem envia os convites</CardTitle>
        <CardDescription>Escolha os usuários e as lojas cujos clientes cada pessoa pode convidar. Administradores já veem todas as lojas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {staff.map((staffUser) => {
          const viewer = viewerMap.get(staffUser.user_id);
          return (
            <div key={staffUser.user_id} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{staffUser.name}</span>
                <Switch checked={!!viewer} onCheckedChange={(enabled) => toggleUser(staffUser.user_id, enabled)} aria-label={`Convites do Grupo VIP para ${staffUser.name}`} />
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
