import { supabase } from '@/integrations/supabase/client';

export interface VipInvite {
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
  customer_document: string | null;
  store_id: string | null;
  store_name: string | null;
  last_purchase_at: string;
  last_purchase_total: number;
  purchase_count: number;
  purchases_total: number;
  status: 'pending' | 'sent';
  sent_at: string | null;
  sent_by: string | null;
  total_count: number;
}

export interface VipGroupSettings {
  id: number;
  group_link: string;
  message_template: string;
  image_url: string | null;
}

export const DEFAULT_VIP_GROUP_LINK = 'https://chat.whatsapp.com/GBX9TVzcgQl3JxHrcb92Ls';
export const DEFAULT_VIP_TEMPLATE =
  'Olá, {nome}, tudo bem? Aqui é da Fio de Gala.\n\nQueremos convidar você para fazer parte do nosso Grupo VIP no WhatsApp! Quem está no grupo tem vantagens exclusivas:\n\n- Lançamentos antecipados\n- Descontos exclusivos\n- Ofertas exclusivas\n- Sorteios exclusivos\n- Prioridade na separação do pedido\n\nPara entrar, é só clicar no link abaixo:\n{link_grupo}\n\nEsperamos você por lá!';

export const VIP_PAGE_SIZE = 50;

/** Monta o convite; o link do grupo sempre vai na mensagem, mesmo se o modelo não tiver {link_grupo}. */
export const buildVipMessage = (
  settings: Pick<VipGroupSettings, 'message_template' | 'group_link'> | null | undefined,
  invite: Pick<VipInvite, 'customer_name' | 'store_name'>,
) => {
  const link = settings?.group_link?.trim() || DEFAULT_VIP_GROUP_LINK;
  const firstName = (invite.customer_name || '').trim().split(/\s+/)[0] || '';
  const values: Record<string, string> = {
    nome: firstName ? firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() : '',
    nome_completo: invite.customer_name || '',
    loja: invite.store_name || 'Fio de Gala',
    link_grupo: link,
  };
  const message = (settings?.message_template?.trim() || DEFAULT_VIP_TEMPLATE).replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? values[key] : match,
  );
  return message.includes(link) ? message : `${message}\n\n${link}`;
};

export interface VipInviteFilters {
  storeId?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: 'all' | 'pending' | 'sent';
  search?: string;
  page?: number;
}

export const fetchVipInvites = async (filters: VipInviteFilters = {}) => {
  const page = Math.max(1, filters.page || 1);
  const { data, error } = await supabase.rpc('get_vip_group_invites', {
    _store_id: filters.storeId || null,
    _date_from: filters.dateFrom || null,
    _date_to: filters.dateTo || null,
    _status: filters.status || 'all',
    _search: filters.search?.trim() || null,
    _limit: VIP_PAGE_SIZE,
    _offset: (page - 1) * VIP_PAGE_SIZE,
  });
  if (error) throw error;
  const rows = (data || []) as unknown as VipInvite[];
  return { rows, total: Number(rows[0]?.total_count || 0) };
};

export const setVipInviteStatus = async (customerId: string, status: 'pending' | 'sent') => {
  const { error } = await supabase.rpc('set_vip_group_invite_status', { _customer_id: customerId, _status: status });
  if (error) throw error;
};

export const saveVipImage = async (imageUrl: string | null, userId?: string | null) => {
  const stamp = { image_url: imageUrl, updated_at: new Date().toISOString(), updated_by: userId || null };
  const { data, error } = await supabase.from('vip_group_settings').update(stamp).eq('id', 1).select('id');
  if (error) throw error;
  if (!data?.length) {
    const { error: insertError } = await supabase.from('vip_group_settings').upsert({ id: 1, ...stamp });
    if (insertError) throw insertError;
  }
};
