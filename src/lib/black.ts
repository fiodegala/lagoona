import { supabase } from '@/integrations/supabase/client';
import { formatBRL, formatDateBR, spDateKey } from '@/lib/cashback';

export interface BlackReminder {
  campaign_key: string;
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
  stage?: 1 | 2 | 3;
  response_at?: string | null;
  response_by?: string | null;
  gift_sent_at?: string | null;
  gift_sent_by?: string | null;
  collected_at?: string | null;
  collected_by?: string | null;
}

export interface BlackSettings {
  id: number;
  enabled: boolean;
  campaign_name: string;
  campaign_key: string;
  audience_mode: 'all_sales' | 'black_tag';
  message_template: string;
  gift_message_template?: string;
  image_url: string | null;
}

export const DEFAULT_BLACK_TEMPLATE =
  'Olá, {nome}, tudo bem? Aqui é da Fio de Gala.\n\nPassando para agradecer e parabenizar você por participar e comprar na nossa live de Black! Foi uma alegria ter você com a gente.\n\nVocê acaba de ganhar um presente da Fio de Gala!\n\nMuito obrigado pela confiança e por fazer parte desse momento especial!';
export const DEFAULT_BLACK_GIFT_TEMPLATE =
  'Você acabou de ganhar um aroma da Fio de Gala!\n\nE não é só isso! Dia 20 de dezembro às 14 horas terá a nossa SUPER LIVE DE NATAL. Essa live será a maior live que a Fio de Gala já fez!\n\nMas eu preciso te pedir uma coisa: preciso que guarde segredo, pois só será revelado que acontecerá essa live no dia 17/12.\n\nEntão entre em nosso grupo VIP no link abaixo e já garanta a sua participação. E não conta pra ninguém, hein kkkkkk\n\nhttps://chat.whatsapp.com/GBX9TVzcgQl3JxHrcb92Ls';

export type BlackPeriodKey = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'custom';

export const BLACK_PERIOD_OPTIONS: { value: BlackPeriodKey; label: string }[] = [
  { value: 'all', label: 'Todo o período' },
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'week', label: 'Esta semana' },
  { value: 'month', label: 'Este mês' },
  { value: 'last_month', label: 'Mês passado' },
  { value: 'custom', label: 'Personalizado' },
];

const pad2 = (value: number) => String(value).padStart(2, '0');
const utcDateKey = (year: number, month: number, day: number) =>
  `${year}-${pad2(month + 1)}-${pad2(day)}`;
const localDateKey = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export const blackPeriodRange = (
  period: BlackPeriodKey,
  now: Date = new Date(),
  customFrom?: Date,
  customTo?: Date,
) => {
  const [year, month, day] = spDateKey(now).split('-').map(Number);
  const today = new Date(Date.UTC(year, month - 1, day));
  const key = (date: Date) => utcDateKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const addDays = (days: number) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + days);
    return key(date);
  };

  switch (period) {
    case 'today': return { from: key(today), to: key(today) };
    case 'yesterday': return { from: addDays(-1), to: addDays(-1) };
    case 'week': {
      const mondayOffset = (today.getUTCDay() + 6) % 7;
      return { from: addDays(-mondayOffset), to: key(today) };
    }
    case 'month': return { from: utcDateKey(year, month - 1, 1), to: key(today) };
    case 'last_month': {
      const start = new Date(Date.UTC(year, month - 2, 1));
      const end = new Date(Date.UTC(year, month - 1, 0));
      return { from: key(start), to: key(end) };
    }
    case 'custom': return {
      from: customFrom ? localDateKey(customFrom) : '',
      to: customTo ? localDateKey(customTo) : '',
    };
    default: return { from: '', to: '' };
  }
};

export const buildBlackMessage = (
  template: string | null | undefined,
  reminder: Pick<BlackReminder, 'customer_name' | 'store_name' | 'last_purchase_at' | 'last_purchase_total' | 'purchase_count' | 'purchases_total'>,
) => {
  const firstName = (reminder.customer_name || '').trim().split(/\s+/)[0] || '';
  const prettyName = firstName ? firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() : '';
  const values: Record<string, string> = {
    nome: prettyName,
    nome_completo: reminder.customer_name || '',
    loja: reminder.store_name || 'Fio de Gala',
    data_compra: formatDateBR(reminder.last_purchase_at),
    valor_compra: formatBRL(reminder.last_purchase_total),
    quantidade_compras: String(reminder.purchase_count || 0),
    total_compras: formatBRL(reminder.purchases_total),
  };
  return (template?.trim() || DEFAULT_BLACK_TEMPLATE).replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? values[key] : match,
  );
};

export interface BlackReminderFilters {
  storeId?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: 'all' | 'pending' | 'sent';
  search?: string;
  onlyPopup?: boolean;
  limit?: number;
}

export type BlackScriptStep = 'initial' | 'response' | 'gift' | 'collected';
export const blackStage = (reminder: BlackReminder): 1 | 2 | 3 =>
  reminder.stage ?? (reminder.gift_sent_at ? 3 : reminder.sent_at ? 2 : 1);
export const BLACK_STAGE_LABELS = { 1: '1 · Mensagem inicial', 2: '2 · Mensagem do presente', 3: '3 · Retirada do presente' } as const;
export const buildBlackScriptMessage = (settings: Pick<BlackSettings, 'message_template' | 'gift_message_template'> | null | undefined, reminder: BlackReminder) => {
  if (blackStage(reminder) === 1) return buildBlackMessage(settings?.message_template, reminder);
  return buildBlackMessage(settings?.gift_message_template?.trim() || DEFAULT_BLACK_GIFT_TEMPLATE, reminder);
};
export const setBlackScriptStep = async (customerId: string, step: BlackScriptStep) => {
  const { error } = await supabase.rpc('set_black_script_step', { _customer_id: customerId, _step: step });
  if (error) throw error;
};

export const fetchBlackReminders = async (filters: BlackReminderFilters = {}): Promise<BlackReminder[]> => {
  const pageSize = filters.limit ? Math.min(1000, Math.max(1, filters.limit)) : 1000;
  const all: BlackReminder[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.rpc('get_black_script_reminders', {
      _store_id: filters.storeId || null,
      _date_from: filters.dateFrom || null,
      _date_to: filters.dateTo || null,
      _status: filters.status || 'all',
      _search: filters.search?.trim() || null,
      _only_popup: filters.onlyPopup || false,
      _limit: pageSize,
      _offset: offset,
    });
    if (error) throw error;
    const rows = (data || []) as unknown as BlackReminder[];
    all.push(...rows);
    if (filters.limit || rows.length < pageSize) break;
    offset += pageSize;
  }
  return all;
};

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const uploadBlackImage = async (file: File, folder = 'black'): Promise<string> => {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    throw new Error('Selecione uma imagem JPG, PNG ou WebP.');
  }
  if (file.size > MAX_IMAGE_BYTES) throw new Error('A imagem deve ter no máximo 8 MB.');
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const { error } = await supabase.storage.from('product-images').upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw new Error('Erro ao enviar imagem: ' + error.message);
  const { data } = supabase.storage.from('product-images').getPublicUrl(path);
  return data.publicUrl;
};

export const saveBlackImage = async (imageUrl: string | null, userId?: string | null) => {
  const { data, error } = await supabase
    .from('black_settings')
    .update({ image_url: imageUrl, updated_at: new Date().toISOString(), updated_by: userId || null })
    .eq('id', 1)
    .select('id');
  if (error) throw error;
  if (!data?.length) {
    const { error: insertError } = await supabase.from('black_settings').upsert({
      id: 1,
      enabled: true,
      campaign_name: 'Black Fio de Gala',
      campaign_key: 'black-2026',
      audience_mode: 'black_tag',
      message_template: DEFAULT_BLACK_TEMPLATE,
      image_url: imageUrl,
      updated_at: new Date().toISOString(),
      updated_by: userId || null,
    });
    if (insertError) throw insertError;
  }
};

export const normalizeBlackCampaignKey = (value: string) =>
  value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
