import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ActiveCustomerCashback {
  id: string;
  sale_id: string;
  sale_date: string;
  sale_total: number;
  cashback_value: number;
  min_use_value: number;
  expires_at: string;
  store_name: string | null;
  message_status: string;
  message_sent_by: string | null;
  message_sent_by_name: string | null;
}

export function useActiveCustomerCashback(customerId?: string, storeId?: string, enabled = true) {
  return useQuery({
    queryKey: ['pos-active-customer-cashback', customerId, storeId],
    enabled: enabled && !!customerId && !!storeId,
    refetchOnMount: 'always',
    queryFn: async (): Promise<ActiveCustomerCashback[]> => {
      const { data, error } = await supabase.rpc('get_active_customer_cashback', {
        _customer_id: customerId!,
        _store_id: storeId!,
      });
      if (error) throw error;
      return (data || []) as ActiveCustomerCashback[];
    },
  });
}
