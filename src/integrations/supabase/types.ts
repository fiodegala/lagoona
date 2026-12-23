export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      abandoned_carts: {
        Row: {
          created_at: string
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          id: string
          item_count: number
          items: NonNullable<Json>
          notified_at: string | null
          recovered_at: string | null
          recovery_coupon_code: string | null
          session_id: string
          shipping_address: Json | null
          status: string
          subtotal: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          item_count?: number
          items?: NonNullable<Json>
          notified_at?: string | null
          recovered_at?: string | null
          recovery_coupon_code?: string | null
          session_id: string
          shipping_address?: Json | null
          status?: string
          subtotal?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          item_count?: number
          items?: NonNullable<Json>
          notified_at?: string | null
          recovered_at?: string | null
          recovery_coupon_code?: string | null
          session_id?: string
          shipping_address?: Json | null
          status?: string
          subtotal?: number
          updated_at?: string
        }
        Relationships: []
      }
      admin_announcements: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          image_url: string | null
          is_active: boolean
          link_text: string | null
          link_url: string | null
          message: string
          target_type: string
          target_user_ids: string[] | null
          title: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_text?: string | null
          link_url?: string | null
          message: string
          target_type?: string
          target_user_ids?: string[] | null
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_text?: string | null
          link_url?: string | null
          message?: string
          target_type?: string
          target_user_ids?: string[] | null
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: []
      }
      affiliate_sales: {
        Row: {
          affiliate_id: string
          commission_amount: number
          commission_percent: number
          created_at: string
          id: string
          order_id: string | null
          sale_amount: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          commission_amount?: number
          commission_percent?: number
          created_at?: string
          id?: string
          order_id?: string | null
          sale_amount?: number
          status?: string
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          commission_amount?: number
          commission_percent?: number
          created_at?: string
          id?: string
          order_id?: string | null
          sale_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_sales_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_sales_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_withdrawals: {
        Row: {
          admin_notes: string | null
          affiliate_id: string
          amount: number
          bank_info: Json | null
          created_at: string
          id: string
          pix_key: string | null
          processed_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          affiliate_id: string
          amount: number
          bank_info?: Json | null
          created_at?: string
          id?: string
          pix_key?: string | null
          processed_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          affiliate_id?: string
          amount?: number
          bank_info?: Json | null
          created_at?: string
          id?: string
          pix_key?: string | null
          processed_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_withdrawals_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliates: {
        Row: {
          balance_available: number
          balance_pending: number
          bank_account: string | null
          bank_agency: string | null
          bank_name: string | null
          clicks: number
          commission_percent: number
          created_at: string
          document: string | null
          email: string
          id: string
          name: string
          notes: string | null
          phone: string | null
          pix_key: string | null
          referral_code: string
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          balance_available?: number
          balance_pending?: number
          bank_account?: string | null
          bank_agency?: string | null
          bank_name?: string | null
          clicks?: number
          commission_percent?: number
          created_at?: string
          document?: string | null
          email: string
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          pix_key?: string | null
          referral_code: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          balance_available?: number
          balance_pending?: number
          bank_account?: string | null
          bank_agency?: string | null
          bank_name?: string | null
          clicks?: number
          commission_percent?: number
          created_at?: string
          document?: string | null
          email?: string
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          pix_key?: string | null
          referral_code?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      announcement_dismissals: {
        Row: {
          announcement_id: string
          dismissed_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          dismissed_at?: string
          id?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          dismissed_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_dismissals_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "admin_announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      api_key_logs: {
        Row: {
          api_key_id: string
          created_at: string
          endpoint: string
          id: string
          ip_address: string | null
          method: string
          request_body_size: number | null
          response_time_ms: number | null
          status_code: number
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          created_at?: string
          endpoint: string
          id?: string
          ip_address?: string | null
          method: string
          request_body_size?: number | null
          response_time_ms?: number | null
          status_code: number
          user_agent?: string | null
        }
        Update: {
          api_key_id?: string
          created_at?: string
          endpoint?: string
          id?: string
          ip_address?: string | null
          method?: string
          request_body_size?: number | null
          response_time_ms?: number | null
          status_code?: number
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_key_logs_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          allowed_ips: string[] | null
          created_at: string
          created_by: string | null
          description: string | null
          expires_at: string | null
          id: string
          last_used_at: string | null
          last_used_ip: string | null
          name: string
          public_key: string
          rate_limit_per_minute: number
          scopes: string[]
          secret_key_hash: string
          status: Database["public"]["Enums"]["api_key_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_ips?: string[] | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          last_used_ip?: string | null
          name: string
          public_key: string
          rate_limit_per_minute?: number
          scopes?: string[]
          secret_key_hash: string
          status?: Database["public"]["Enums"]["api_key_status"]
          updated_at?: string
        }
        Update: {
          allowed_ips?: string[] | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          last_used_ip?: string | null
          name?: string
          public_key?: string
          rate_limit_per_minute?: number
          scopes?: string[]
          secret_key_hash?: string
          status?: Database["public"]["Enums"]["api_key_status"]
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          user_id: string
          user_name?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          user_id?: string
          user_name?: string | null
        }
        Relationships: []
      }
      banners: {
        Row: {
          created_at: string
          id: string
          image_url: string
          image_url_mobile: string | null
          is_active: boolean
          link_url: string | null
          media_type: string
          overlay_enabled: boolean
          sort_order: number
          subtitle: string | null
          title: string | null
          type: string
          updated_at: string
          video_url: string | null
          video_url_mobile: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          image_url_mobile?: string | null
          is_active?: boolean
          link_url?: string | null
          media_type?: string
          overlay_enabled?: boolean
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          type?: string
          updated_at?: string
          video_url?: string | null
          video_url_mobile?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          image_url_mobile?: string | null
          is_active?: boolean
          link_url?: string | null
          media_type?: string
          overlay_enabled?: boolean
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          type?: string
          updated_at?: string
          video_url?: string | null
          video_url_mobile?: string | null
        }
        Relationships: []
      }
      birthday_reminders: {
        Row: {
          birthday_year: number
          created_at: string
          customer_id: string
          id: string
          notice_inactive: boolean
          sent_at: string | null
          sent_by: string | null
          status: string
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birthday_year: number
          created_at?: string
          customer_id: string
          id?: string
          notice_inactive?: boolean
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          birthday_year?: number
          created_at?: string
          customer_id?: string
          id?: string
          notice_inactive?: boolean
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "birthday_reminders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "birthday_reminders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      birthday_settings: {
        Row: {
          days_after: number
          days_before: number
          enabled: boolean
          gift_image_url: string | null
          id: number
          message_template: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          days_after?: number
          days_before?: number
          enabled?: boolean
          gift_image_url?: string | null
          id?: number
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          days_after?: number
          days_before?: number
          enabled?: boolean
          gift_image_url?: string | null
          id?: number
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      birthday_viewers: {
        Row: {
          all_stores: boolean
          store_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      black_reminders: {
        Row: {
          campaign_key: string
          collected_at: string | null
          collected_by: string | null
          created_at: string
          customer_id: string
          gift_sent_at: string | null
          gift_sent_by: string | null
          id: string
          response_at: string | null
          response_by: string | null
          sent_at: string | null
          sent_by: string | null
          status: string
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_key: string
          collected_at?: string | null
          collected_by?: string | null
          created_at?: string
          customer_id: string
          gift_sent_at?: string | null
          gift_sent_by?: string | null
          id?: string
          response_at?: string | null
          response_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          campaign_key?: string
          collected_at?: string | null
          collected_by?: string | null
          created_at?: string
          customer_id?: string
          gift_sent_at?: string | null
          gift_sent_by?: string | null
          id?: string
          response_at?: string | null
          response_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "black_reminders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "black_reminders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      black_settings: {
        Row: {
          audience_mode: string
          campaign_key: string
          campaign_name: string
          enabled: boolean
          gift_message_template: string
          id: number
          image_url: string | null
          message_template: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          audience_mode?: string
          campaign_key?: string
          campaign_name?: string
          enabled?: boolean
          gift_message_template?: string
          id?: number
          image_url?: string | null
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          audience_mode?: string
          campaign_key?: string
          campaign_name?: string
          enabled?: boolean
          gift_message_template?: string
          id?: number
          image_url?: string | null
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      black_viewers: {
        Row: {
          all_stores: boolean
          store_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_event_participants: {
        Row: {
          created_at: string
          event_id: string
          id: string
          status: Database["public"]["Enums"]["calendar_participant_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          status?: Database["public"]["Enums"]["calendar_participant_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          status?: Database["public"]["Enums"]["calendar_participant_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_event_reminders: {
        Row: {
          created_at: string
          event_id: string
          id: string
          minutes_before: number
          notified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          minutes_before?: number
          notified_at?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          minutes_before?: number
          notified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          all_day: boolean
          category: Database["public"]["Enums"]["calendar_event_category"]
          color: string
          created_at: string
          created_by: string
          description: string | null
          ends_at: string
          id: string
          link: string | null
          location: string | null
          recurrence: Database["public"]["Enums"]["calendar_recurrence"]
          recurrence_until: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          category?: Database["public"]["Enums"]["calendar_event_category"]
          color?: string
          created_at?: string
          created_by: string
          description?: string | null
          ends_at: string
          id?: string
          link?: string | null
          location?: string | null
          recurrence?: Database["public"]["Enums"]["calendar_recurrence"]
          recurrence_until?: string | null
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          all_day?: boolean
          category?: Database["public"]["Enums"]["calendar_event_category"]
          color?: string
          created_at?: string
          created_by?: string
          description?: string | null
          ends_at?: string
          id?: string
          link?: string | null
          location?: string | null
          recurrence?: Database["public"]["Enums"]["calendar_recurrence"]
          recurrence_until?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      cashback_reminders: {
        Row: {
          cashback_percent: number
          cashback_value: number
          created_at: string
          created_by: string | null
          customer_document: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          expires_at: string
          id: string
          items: NonNullable<Json>
          max_cover_percent: number | null
          min_use_value: number
          notice_inactive: boolean
          redeemed_at: string | null
          redeemed_by: string | null
          redeemed_sale_id: string | null
          sale_date: string
          sale_id: string
          sale_total: number
          seller_id: string | null
          sent_at: string | null
          sent_by: string | null
          source: string
          status: string
          store_id: string | null
          store_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cashback_percent?: number
          cashback_value?: number
          created_at?: string
          created_by?: string | null
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          expires_at: string
          id?: string
          items?: NonNullable<Json>
          max_cover_percent?: number | null
          min_use_value?: number
          notice_inactive?: boolean
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_sale_id?: string | null
          sale_date: string
          sale_id: string
          sale_total?: number
          seller_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          source?: string
          status?: string
          store_id?: string | null
          store_name?: string | null
          updated_at?: string
        }
        Update: {
          cashback_percent?: number
          cashback_value?: number
          created_at?: string
          created_by?: string | null
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          expires_at?: string
          id?: string
          items?: NonNullable<Json>
          max_cover_percent?: number | null
          min_use_value?: number
          notice_inactive?: boolean
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_sale_id?: string | null
          sale_date?: string
          sale_id?: string
          sale_total?: number
          seller_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          source?: string
          status?: string
          store_id?: string | null
          store_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashback_reminders_redeemed_sale_id_fkey"
            columns: ["redeemed_sale_id"]
            isOneToOne: false
            referencedRelation: "pos_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashback_reminders_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "pos_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      cashback_settings: {
        Row: {
          enabled: boolean
          id: number
          max_cover_percent: number
          message_template: string
          min_sale_value: number
          min_use_mode: string
          min_use_value: number
          old_sales_message_template: string | null
          percent: number
          sale_types: string[]
          updated_at: string
          updated_by: string | null
          validity_days: number
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: number
          max_cover_percent?: number
          message_template?: string
          min_sale_value?: number
          min_use_mode?: string
          min_use_value?: number
          old_sales_message_template?: string | null
          percent?: number
          sale_types?: string[]
          updated_at?: string
          updated_by?: string | null
          validity_days?: number
        }
        Update: {
          enabled?: boolean
          id?: number
          max_cover_percent?: number
          message_template?: string
          min_sale_value?: number
          min_use_mode?: string
          min_use_value?: number
          old_sales_message_template?: string | null
          percent?: number
          sale_types?: string[]
          updated_at?: string
          updated_by?: string | null
          validity_days?: number
        }
        Relationships: []
      }
      cashback_viewers: {
        Row: {
          all_stores: boolean
          created_at: string
          store_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_stores?: boolean
          created_at?: string
          store_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          all_stores?: boolean
          created_at?: string
          store_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      combo_sku_itens: {
        Row: {
          combo_sku_id: string
          created_at: string
          id: string
          quantidade: number
          variacao_id: string
        }
        ComputedFields: never
        Insert: {
          combo_sku_id: string
          created_at?: string
          id?: string
          quantidade: number
          variacao_id: string
        }
        Update: {
          combo_sku_id?: string
          created_at?: string
          id?: string
          quantidade?: number
          variacao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "combo_sku_itens_combo_sku_id_fkey"
            columns: ["combo_sku_id"]
            isOneToOne: false
            referencedRelation: "combo_skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_sku_itens_variacao_id_fkey"
            columns: ["variacao_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      combo_skus: {
        Row: {
          colors_label: string
          combo_id: string
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          last_pushed_stock: number | null
          last_synced_at: string | null
          price: number
          seller_sku: string
          size_name: string
          suggested_price: number
          sync_error: string | null
          sync_status: string
          tiktok_sku_id: string | null
          tiktok_stock: number | null
          updated_at: string
          wholesale_sum: number
        }
        ComputedFields: never
        Insert: {
          colors_label: string
          combo_id: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          last_pushed_stock?: number | null
          last_synced_at?: string | null
          price?: number
          seller_sku: string
          size_name: string
          suggested_price?: number
          sync_error?: string | null
          sync_status?: string
          tiktok_sku_id?: string | null
          tiktok_stock?: number | null
          updated_at?: string
          wholesale_sum?: number
        }
        Update: {
          colors_label?: string
          combo_id?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          last_pushed_stock?: number | null
          last_synced_at?: string | null
          price?: number
          seller_sku?: string
          size_name?: string
          suggested_price?: number
          sync_error?: string | null
          sync_status?: string
          tiktok_sku_id?: string | null
          tiktok_stock?: number | null
          updated_at?: string
          wholesale_sum?: number
        }
        Relationships: [
          {
            foreignKeyName: "combo_skus_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
        ]
      }
      combos: {
        Row: {
          allowed_colors: string[]
          allowed_sizes: string[]
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          product_id: string
          quantity: number
          tiktok_product_id: string | null
          tiktok_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_colors?: string[]
          allowed_sizes?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          product_id: string
          quantity: number
          tiktok_product_id?: string | null
          tiktok_status?: string | null
          updated_at?: string
        }
        Update: {
          allowed_colors?: string[]
          allowed_sizes?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          product_id?: string
          quantity?: number
          tiktok_product_id?: string | null
          tiktok_status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "combos_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          id: string
          joined_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          joined_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name?: string | null
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      coupon_usage: {
        Row: {
          coupon_id: string
          customer_email: string
          discount_applied: number
          id: string
          order_id: string | null
          used_at: string
        }
        ComputedFields: never
        Insert: {
          coupon_id: string
          customer_email: string
          discount_applied: number
          id?: string
          order_id?: string | null
          used_at?: string
        }
        Update: {
          coupon_id?: string
          customer_email?: string
          discount_applied?: number
          id?: string
          order_id?: string | null
          used_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupon_usage_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_usage_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          applicable_categories: string[] | null
          applicable_products: string[] | null
          applicable_shipping_zones: string[] | null
          applicable_to_combos: boolean
          applicable_to_promotional: boolean
          code: string
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          max_uses_per_customer: number | null
          maximum_discount: number | null
          minimum_order_value: number | null
          progressive_tiers: Json | null
          show_in_wheel: boolean
          starts_at: string | null
          updated_at: string
          uses_count: number
        }
        ComputedFields: never
        Insert: {
          applicable_categories?: string[] | null
          applicable_products?: string[] | null
          applicable_shipping_zones?: string[] | null
          applicable_to_combos?: boolean
          applicable_to_promotional?: boolean
          code: string
          created_at?: string
          description?: string | null
          discount_type: string
          discount_value: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_customer?: number | null
          maximum_discount?: number | null
          minimum_order_value?: number | null
          progressive_tiers?: Json | null
          show_in_wheel?: boolean
          starts_at?: string | null
          updated_at?: string
          uses_count?: number
        }
        Update: {
          applicable_categories?: string[] | null
          applicable_products?: string[] | null
          applicable_shipping_zones?: string[] | null
          applicable_to_combos?: boolean
          applicable_to_promotional?: boolean
          code?: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_customer?: number | null
          maximum_discount?: number | null
          minimum_order_value?: number | null
          progressive_tiers?: Json | null
          show_in_wheel?: boolean
          starts_at?: string | null
          updated_at?: string
          uses_count?: number
        }
        Relationships: []
      }
      customer_addresses: {
        Row: {
          address: string
          city: string
          complement: string | null
          created_at: string
          id: string
          is_default: boolean
          label: string
          neighborhood: string | null
          number: string | null
          recipient_name: string
          state: string
          updated_at: string
          user_id: string
          zip_code: string
        }
        ComputedFields: never
        Insert: {
          address: string
          city: string
          complement?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          label?: string
          neighborhood?: string | null
          number?: string | null
          recipient_name: string
          state: string
          updated_at?: string
          user_id: string
          zip_code: string
        }
        Update: {
          address?: string
          city?: string
          complement?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          label?: string
          neighborhood?: string | null
          number?: string | null
          recipient_name?: string
          state?: string
          updated_at?: string
          user_id?: string
          zip_code?: string
        }
        Relationships: []
      }
      customer_feedback_prints: {
        Row: {
          caption: string | null
          created_at: string
          customer_name: string
          id: string
          image_url: string
          is_active: boolean
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          image_url: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          image_url?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          address_complement: string | null
          address_number: string | null
          birthday: string | null
          city: string | null
          created_at: string
          credit_balance: number
          customer_type: string
          document: string | null
          email: string | null
          external_id: string | null
          id: string
          inscricao_estadual: string | null
          inscricao_municipal: string | null
          is_active: boolean
          is_campaign: boolean
          name: string
          neighborhood: string | null
          nome_fantasia: string | null
          notes: string | null
          phone: string | null
          profession: string | null
          razao_social: string | null
          referral_source: string | null
          responsavel_nome: string | null
          responsavel_telefone: string | null
          state: string | null
          store_id: string | null
          updated_at: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_complement?: string | null
          address_number?: string | null
          birthday?: string | null
          city?: string | null
          created_at?: string
          credit_balance?: number
          customer_type?: string
          document?: string | null
          email?: string | null
          external_id?: string | null
          id?: string
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          is_active?: boolean
          is_campaign?: boolean
          name: string
          neighborhood?: string | null
          nome_fantasia?: string | null
          notes?: string | null
          phone?: string | null
          profession?: string | null
          razao_social?: string | null
          referral_source?: string | null
          responsavel_nome?: string | null
          responsavel_telefone?: string | null
          state?: string | null
          store_id?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          address_complement?: string | null
          address_number?: string | null
          birthday?: string | null
          city?: string | null
          created_at?: string
          credit_balance?: number
          customer_type?: string
          document?: string | null
          email?: string | null
          external_id?: string | null
          id?: string
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          is_active?: boolean
          is_campaign?: boolean
          name?: string
          neighborhood?: string | null
          nome_fantasia?: string | null
          notes?: string | null
          phone?: string | null
          profession?: string | null
          razao_social?: string | null
          referral_source?: string | null
          responsavel_nome?: string | null
          responsavel_telefone?: string | null
          state?: string | null
          store_id?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      department_managers: {
        Row: {
          created_at: string
          department_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_managers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "service_order_departments"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_requests: {
        Row: {
          created_at: string
          customer_address: Json | null
          customer_document: string | null
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          error_message: string | null
          fiscal_key: string | null
          fiscal_number: string | null
          fiscal_pdf_url: string | null
          fiscal_type: string
          fiscal_url: string | null
          id: string
          metadata: Json | null
          order_id: string | null
          requested_by: string | null
          sale_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_address?: Json | null
          customer_document?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          error_message?: string | null
          fiscal_key?: string | null
          fiscal_number?: string | null
          fiscal_pdf_url?: string | null
          fiscal_type: string
          fiscal_url?: string | null
          id?: string
          metadata?: Json | null
          order_id?: string | null
          requested_by?: string | null
          sale_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_address?: Json | null
          customer_document?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          error_message?: string | null
          fiscal_key?: string | null
          fiscal_number?: string | null
          fiscal_pdf_url?: string | null
          fiscal_type?: string
          fiscal_url?: string | null
          id?: string
          metadata?: Json | null
          order_id?: string | null
          requested_by?: string | null
          sale_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_requests_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "pos_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      import_history: {
        Row: {
          created_at: string
          errors: string[] | null
          errors_count: number
          file_name: string
          id: string
          import_type: string
          records_inserted: number
          records_sent: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          errors?: string[] | null
          errors_count?: number
          file_name: string
          id?: string
          import_type: string
          records_inserted?: number
          records_sent?: number
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          errors?: string[] | null
          errors_count?: number
          file_name?: string
          id?: string
          import_type?: string
          records_inserted?: number
          records_sent?: number
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      instagram_integrations: {
        Row: {
          access_token: string
          connected_at: string
          expires_at: string | null
          id: string
          instagram_user_id: string | null
          instagram_username: string | null
          scopes: string[] | null
          status: string
          token_type: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          connected_at?: string
          expires_at?: string | null
          id?: string
          instagram_user_id?: string | null
          instagram_username?: string | null
          scopes?: string[] | null
          status?: string
          token_type?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          connected_at?: string
          expires_at?: string | null
          id?: string
          instagram_user_id?: string | null
          instagram_username?: string | null
          scopes?: string[] | null
          status?: string
          token_type?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      job_applications: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string | null
          name: string
          phone: string
          position: string
          resume_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message?: string | null
          name: string
          phone: string
          position: string
          resume_url?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          name?: string
          phone?: string
          position?: string
          resume_url?: string | null
        }
        Relationships: []
      }
      manual_videos: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_active: boolean
          section_key: string
          sort_order: number
          title: string
          updated_at: string
          video_url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_active?: boolean
          section_key: string
          sort_order?: number
          title: string
          updated_at?: string
          video_url: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_active?: boolean
          section_key?: string
          sort_order?: number
          title?: string
          updated_at?: string
          video_url?: string
        }
        Relationships: []
      }
      measurement_tables: {
        Row: {
          category_id: string
          columns: NonNullable<Json>
          created_at: string
          id: string
          name: string
          rows: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          columns?: NonNullable<Json>
          created_at?: string
          id?: string
          name?: string
          rows?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          category_id?: string
          columns?: NonNullable<Json>
          created_at?: string
          id?: string
          name?: string
          rows?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "measurement_tables_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: true
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscribers: {
        Row: {
          created_at: string
          email: string
          id: string
          is_active: boolean
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_active?: boolean
          phone?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          phone?: string | null
        }
        Relationships: []
      }
      olist_integration: {
        Row: {
          api_token: string | null
          auto_sync_interval_minutes: number
          created_at: string
          environment: string
          id: string
          is_active: boolean
          last_error: string | null
          last_order_sync_at: string | null
          last_product_sync_at: string | null
          metadata: Json | null
          sync_invoices: boolean
          sync_orders: boolean
          sync_products: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_token?: string | null
          auto_sync_interval_minutes?: number
          created_at?: string
          environment?: string
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_order_sync_at?: string | null
          last_product_sync_at?: string | null
          metadata?: Json | null
          sync_invoices?: boolean
          sync_orders?: boolean
          sync_products?: boolean
          updated_at?: string
        }
        Update: {
          api_token?: string | null
          auto_sync_interval_minutes?: number
          created_at?: string
          environment?: string
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_order_sync_at?: string | null
          last_product_sync_at?: string | null
          metadata?: Json | null
          sync_invoices?: boolean
          sync_orders?: boolean
          sync_products?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      olist_order_mappings: {
        Row: {
          created_at: string
          id: string
          invoice_key: string | null
          invoice_number: string | null
          last_synced_at: string | null
          local_order_id: string | null
          metadata: Json | null
          olist_order_code: string
          olist_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invoice_key?: string | null
          invoice_number?: string | null
          last_synced_at?: string | null
          local_order_id?: string | null
          metadata?: Json | null
          olist_order_code: string
          olist_status?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          invoice_key?: string | null
          invoice_number?: string | null
          last_synced_at?: string | null
          local_order_id?: string | null
          metadata?: Json | null
          olist_order_code?: string
          olist_status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "olist_order_mappings_local_order_id_fkey"
            columns: ["local_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      olist_product_mappings: {
        Row: {
          created_at: string
          id: string
          last_synced_at: string | null
          local_product_id: string
          metadata: Json | null
          olist_product_id: string
          olist_sku: string | null
          sync_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_synced_at?: string | null
          local_product_id: string
          metadata?: Json | null
          olist_product_id: string
          olist_sku?: string | null
          sync_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_synced_at?: string | null
          local_product_id?: string
          metadata?: Json | null
          olist_product_id?: string
          olist_sku?: string | null
          sync_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "olist_product_mappings_local_product_id_fkey"
            columns: ["local_product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      olist_sync_logs: {
        Row: {
          completed_at: string | null
          created_at: string
          details: Json | null
          direction: string
          error_message: string | null
          id: string
          records_failed: number
          records_processed: number
          started_at: string
          status: string
          sync_type: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          details?: Json | null
          direction?: string
          error_message?: string | null
          id?: string
          records_failed?: number
          records_processed?: number
          started_at?: string
          status?: string
          sync_type: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          details?: Json | null
          direction?: string
          error_message?: string | null
          id?: string
          records_failed?: number
          records_processed?: number
          started_at?: string
          status?: string
          sync_type?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          created_at: string
          customer_email: string
          customer_id: string | null
          customer_name: string | null
          external_id: string | null
          id: string
          items: NonNullable<Json>
          metadata: Json | null
          notes: string | null
          payment_method: string | null
          payment_status: string | null
          shipped_at: string | null
          shipping_address: Json | null
          shipping_carrier: string | null
          status: string
          store_id: string | null
          total: number
          tracking_code: string | null
          tracking_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email: string
          customer_id?: string | null
          customer_name?: string | null
          external_id?: string | null
          id?: string
          items: NonNullable<Json>
          metadata?: Json | null
          notes?: string | null
          payment_method?: string | null
          payment_status?: string | null
          shipped_at?: string | null
          shipping_address?: Json | null
          shipping_carrier?: string | null
          status?: string
          store_id?: string | null
          total: number
          tracking_code?: string | null
          tracking_url?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_email?: string
          customer_id?: string | null
          customer_name?: string | null
          external_id?: string | null
          id?: string
          items?: NonNullable<Json>
          metadata?: Json | null
          notes?: string | null
          payment_method?: string | null
          payment_status?: string | null
          shipped_at?: string | null
          shipping_address?: Json | null
          shipping_carrier?: string | null
          status?: string
          store_id?: string | null
          total?: number
          tracking_code?: string | null
          tracking_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_webhooks: {
        Row: {
          created_at: string
          error_message: string | null
          event_type: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          event_type: string
          id?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          provider: string
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          status?: string
        }
        Relationships: []
      }
      pos_sales: {
        Row: {
          action_tag_id: string | null
          action_tag_ids: string[] | null
          amount_received: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cashback_discount_amount: number
          cashback_message_sender_id: string | null
          cashback_notice_status: string | null
          cashback_reminder_id: string | null
          change_amount: number | null
          coupon_code: string | null
          coupon_id: string | null
          created_at: string
          customer_document: string | null
          customer_id: string | null
          customer_name: string | null
          dedup_hash: string | null
          discount_amount: number | null
          discount_type: string | null
          discount_value: number | null
          id: string
          is_campaign: boolean
          items: NonNullable<Json>
          local_id: string
          notes: string | null
          payment_details: Json | null
          payment_method: string
          sale_type: string | null
          seller_id: string | null
          session_id: string | null
          status: string
          store_id: string | null
          subtotal: number
          synced: boolean
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_tag_id?: string | null
          action_tag_ids?: string[] | null
          amount_received?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cashback_discount_amount?: number
          cashback_message_sender_id?: string | null
          cashback_notice_status?: string | null
          cashback_reminder_id?: string | null
          change_amount?: number | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          dedup_hash?: string | null
          discount_amount?: number | null
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          is_campaign?: boolean
          items?: NonNullable<Json>
          local_id: string
          notes?: string | null
          payment_details?: Json | null
          payment_method: string
          sale_type?: string | null
          seller_id?: string | null
          session_id?: string | null
          status?: string
          store_id?: string | null
          subtotal: number
          synced?: boolean
          total: number
          updated_at?: string
          user_id: string
        }
        Update: {
          action_tag_id?: string | null
          action_tag_ids?: string[] | null
          amount_received?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cashback_discount_amount?: number
          cashback_message_sender_id?: string | null
          cashback_notice_status?: string | null
          cashback_reminder_id?: string | null
          change_amount?: number | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          dedup_hash?: string | null
          discount_amount?: number | null
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          is_campaign?: boolean
          items?: NonNullable<Json>
          local_id?: string
          notes?: string | null
          payment_details?: Json | null
          payment_method?: string
          sale_type?: string | null
          seller_id?: string | null
          session_id?: string | null
          status?: string
          store_id?: string | null
          subtotal?: number
          synced?: boolean
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_sales_action_tag_id_fkey"
            columns: ["action_tag_id"]
            isOneToOne: false
            referencedRelation: "sale_action_tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sales_cashback_reminder_id_fkey"
            columns: ["cashback_reminder_id"]
            isOneToOne: false
            referencedRelation: "cashback_reminders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sales_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sales_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sales_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_sessions: {
        Row: {
          closed_at: string | null
          closing_balance: number | null
          created_at: string
          difference: number | null
          expected_balance: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_balance: number
          status: string
          store_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closing_balance?: number | null
          created_at?: string
          difference?: number | null
          expected_balance?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_balance?: number
          status?: string
          store_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          closing_balance?: number | null
          created_at?: string
          difference?: number | null
          expected_balance?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_balance?: number
          status?: string
          store_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_sessions_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          payment_method: string | null
          session_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          payment_method?: string | null
          session_id: string
          type: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          payment_method?: string | null
          session_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_transactions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      product_attribute_values: {
        Row: {
          attribute_id: string
          color_hex: string | null
          created_at: string
          id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          color_hex?: string | null
          created_at?: string
          id?: string
          value: string
        }
        Update: {
          attribute_id?: string
          color_hex?: string | null
          created_at?: string
          id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_attribute_values_attribute_id_fkey"
            columns: ["attribute_id"]
            isOneToOne: false
            referencedRelation: "product_attributes"
            referencedColumns: ["id"]
          },
        ]
      }
      product_attributes: {
        Row: {
          created_at: string
          id: string
          name: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          product_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_attributes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_combo_items: {
        Row: {
          combo_id: string
          id: string
          product_id: string
          quantity: number
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          combo_id: string
          id?: string
          product_id: string
          quantity?: number
          variation_id?: string | null
        }
        Update: {
          combo_id?: string
          id?: string
          product_id?: string
          quantity?: number
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_combo_items_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "product_combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_combo_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_combo_items_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_combos: {
        Row: {
          combo_price: number
          created_at: string
          description: string | null
          free_shipping: boolean
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          combo_price: number
          created_at?: string
          description?: string | null
          free_shipping?: boolean
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          combo_price?: number
          created_at?: string
          description?: string | null
          free_shipping?: boolean
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      product_reviews: {
        Row: {
          comment: string | null
          created_at: string
          customer_email: string
          customer_name: string
          helpful_count: number
          id: string
          is_approved: boolean
          is_verified_purchase: boolean
          product_id: string
          rating: number
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          customer_email: string
          customer_name: string
          helpful_count?: number
          id?: string
          is_approved?: boolean
          is_verified_purchase?: boolean
          product_id: string
          rating: number
          title?: string | null
          updated_at?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          customer_email?: string
          customer_name?: string
          helpful_count?: number
          id?: string
          is_approved?: boolean
          is_verified_purchase?: boolean
          product_id?: string
          rating?: number
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_upsells: {
        Row: {
          created_at: string
          discount_percent: number
          id: string
          is_active: boolean
          product_id: string
          sort_order: number
          updated_at: string
          upsell_product_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_percent?: number
          id?: string
          is_active?: boolean
          product_id: string
          sort_order?: number
          updated_at?: string
          upsell_product_id: string
        }
        Update: {
          created_at?: string
          discount_percent?: number
          id?: string
          is_active?: boolean
          product_id?: string
          sort_order?: number
          updated_at?: string
          upsell_product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_upsells_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_upsells_upsell_product_id_fkey"
            columns: ["upsell_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variation_values: {
        Row: {
          attribute_value_id: string
          id: string
          variation_id: string
        }
        ComputedFields: never
        Insert: {
          attribute_value_id: string
          id?: string
          variation_id: string
        }
        Update: {
          attribute_value_id?: string
          id?: string
          variation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variation_values_attribute_value_id_fkey"
            columns: ["attribute_value_id"]
            isOneToOne: false
            referencedRelation: "product_attribute_values"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variation_values_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variations: {
        Row: {
          barcode: string | null
          created_at: string
          exclusive_price: number | null
          id: string
          image_url: string | null
          is_active: boolean
          price: number | null
          product_id: string
          promotional_price: number | null
          sku: string | null
          sort_order: number
          stock: number
          updated_at: string
          visible_catalog: boolean
          visible_pdv: boolean
          visible_site: boolean
          wholesale_price: number | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          created_at?: string
          exclusive_price?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          price?: number | null
          product_id: string
          promotional_price?: number | null
          sku?: string | null
          sort_order?: number
          stock?: number
          updated_at?: string
          visible_catalog?: boolean
          visible_pdv?: boolean
          visible_site?: boolean
          wholesale_price?: number | null
        }
        Update: {
          barcode?: string | null
          created_at?: string
          exclusive_price?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          price?: number | null
          product_id?: string
          promotional_price?: number | null
          sku?: string | null
          sort_order?: number
          stock?: number
          updated_at?: string
          visible_catalog?: boolean
          visible_pdv?: boolean
          visible_site?: boolean
          wholesale_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          category_id: string | null
          cost_price: number | null
          created_at: string
          depth_cm: number | null
          description: string | null
          exclusive_price: number | null
          external_id: string | null
          height_cm: number | null
          id: string
          image_url: string | null
          is_active: boolean
          is_lagoona: boolean
          metadata: Json | null
          min_stock: number
          name: string
          price: number
          promotional_price: number | null
          stock: number
          updated_at: string
          visible_in_catalog: boolean
          visible_in_pos: boolean
          weight_kg: number | null
          wholesale_price: number | null
          width_cm: number | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          category_id?: string | null
          cost_price?: number | null
          created_at?: string
          depth_cm?: number | null
          description?: string | null
          exclusive_price?: number | null
          external_id?: string | null
          height_cm?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_lagoona?: boolean
          metadata?: Json | null
          min_stock?: number
          name: string
          price: number
          promotional_price?: number | null
          stock?: number
          updated_at?: string
          visible_in_catalog?: boolean
          visible_in_pos?: boolean
          weight_kg?: number | null
          wholesale_price?: number | null
          width_cm?: number | null
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          cost_price?: number | null
          created_at?: string
          depth_cm?: number | null
          description?: string | null
          exclusive_price?: number | null
          external_id?: string | null
          height_cm?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_lagoona?: boolean
          metadata?: Json | null
          min_stock?: number
          name?: string
          price?: number
          promotional_price?: number | null
          stock?: number
          updated_at?: string
          visible_in_catalog?: boolean
          visible_in_pos?: boolean
          weight_kg?: number | null
          wholesale_price?: number | null
          width_cm?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_products_category"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string | null
          address_number: string | null
          avatar_url: string | null
          birthday: string | null
          city: string | null
          complement: string | null
          created_at: string
          document: string | null
          full_name: string
          id: string
          neighborhood: string | null
          phone: string | null
          state: string | null
          updated_at: string
          user_id: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_number?: string | null
          avatar_url?: string | null
          birthday?: string | null
          city?: string | null
          complement?: string | null
          created_at?: string
          document?: string | null
          full_name: string
          id?: string
          neighborhood?: string | null
          phone?: string | null
          state?: string | null
          updated_at?: string
          user_id: string
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          address_number?: string | null
          avatar_url?: string | null
          birthday?: string | null
          city?: string | null
          complement?: string | null
          created_at?: string
          document?: string | null
          full_name?: string
          id?: string
          neighborhood?: string | null
          phone?: string | null
          state?: string | null
          updated_at?: string
          user_id?: string
          zip_code?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          is_active: boolean
          subscription: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          is_active?: boolean
          subscription: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          is_active?: boolean
          subscription?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      quote_history: {
        Row: {
          action: string
          changes: Json | null
          created_at: string
          id: string
          quote_id: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          changes?: Json | null
          created_at?: string
          id?: string
          quote_id: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          action?: string
          changes?: Json | null
          created_at?: string
          id?: string
          quote_id?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_history_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          converted_sale_id: string | null
          created_at: string
          customer_document: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          discount_amount: number | null
          discount_type: string | null
          discount_value: number | null
          expires_at: string | null
          id: string
          items: NonNullable<Json>
          local_id: string
          notes: string | null
          payment_details: Json | null
          payment_method: string | null
          status: string
          store_id: string | null
          subtotal: number
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_sale_id?: string | null
          created_at?: string
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number | null
          discount_type?: string | null
          discount_value?: number | null
          expires_at?: string | null
          id?: string
          items?: NonNullable<Json>
          local_id: string
          notes?: string | null
          payment_details?: Json | null
          payment_method?: string | null
          status?: string
          store_id?: string | null
          subtotal: number
          total: number
          updated_at?: string
          user_id: string
        }
        Update: {
          converted_sale_id?: string | null
          created_at?: string
          customer_document?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number | null
          discount_type?: string | null
          discount_value?: number | null
          expires_at?: string | null
          id?: string
          items?: NonNullable<Json>
          local_id?: string
          notes?: string | null
          payment_details?: Json | null
          payment_method?: string | null
          status?: string
          store_id?: string | null
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_converted_sale_id_fkey"
            columns: ["converted_sale_id"]
            isOneToOne: false
            referencedRelation: "pos_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      review_media: {
        Row: {
          created_at: string
          id: string
          media_type: string
          review_id: string
          thumbnail_url: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          media_type: string
          review_id: string
          thumbnail_url?: string | null
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          media_type?: string
          review_id?: string
          thumbnail_url?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_media_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "product_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_media_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "product_reviews_public"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_action_tags: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      sales_goals: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          store_id: string | null
          target_amount: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          store_id?: string | null
          target_amount?: number
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          store_id?: string | null
          target_amount?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_goals_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      score_predictions: {
        Row: {
          created_at: string
          full_name: string
          id: string
          notes: string | null
          score_brasil: number
          score_haiti: number
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          notes?: string | null
          score_brasil: number
          score_haiti: number
          whatsapp: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          notes?: string | null
          score_brasil?: number
          score_haiti?: number
          whatsapp?: string
        }
        Relationships: []
      }
      service_order_comments: {
        Row: {
          comment: string
          created_at: string
          id: string
          service_order_id: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          comment: string
          created_at?: string
          id?: string
          service_order_id: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          service_order_id?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_order_comments_service_order_id_fkey"
            columns: ["service_order_id"]
            isOneToOne: false
            referencedRelation: "service_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      service_order_departments: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      service_orders: {
        Row: {
          action_reason: string | null
          action_type: string | null
          actioned_at: string | null
          actioned_by: string | null
          approved_at: string | null
          approved_by: string | null
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string
          department: string
          description: string
          id: string
          image_url: string | null
          priority: string
          status: string
          title: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          action_reason?: string | null
          action_type?: string | null
          actioned_at?: string | null
          actioned_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          department: string
          description: string
          id?: string
          image_url?: string | null
          priority?: string
          status?: string
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          action_reason?: string | null
          action_type?: string | null
          actioned_at?: string | null
          actioned_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          department?: string
          description?: string
          id?: string
          image_url?: string | null
          priority?: string
          status?: string
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: []
      }
      shipping_zones: {
        Row: {
          base_price: number
          created_at: string
          estimated_days_max: number
          estimated_days_min: number
          free_shipping_min_value: number | null
          id: string
          is_active: boolean
          name: string
          price_per_kg: number
          updated_at: string
          zip_end: string
          zip_start: string
        }
        ComputedFields: never
        Insert: {
          base_price?: number
          created_at?: string
          estimated_days_max?: number
          estimated_days_min?: number
          free_shipping_min_value?: number | null
          id?: string
          is_active?: boolean
          name: string
          price_per_kg?: number
          updated_at?: string
          zip_end: string
          zip_start: string
        }
        Update: {
          base_price?: number
          created_at?: string
          estimated_days_max?: number
          estimated_days_min?: number
          free_shipping_min_value?: number | null
          id?: string
          is_active?: boolean
          name?: string
          price_per_kg?: number
          updated_at?: string
          zip_end?: string
          zip_start?: string
        }
        Relationships: []
      }
      site_analytics_events: {
        Row: {
          created_at: string
          duration_ms: number | null
          element_area: string | null
          element_id: string | null
          element_text: string | null
          event_type: string
          id: string
          metadata: Json | null
          page_path: string
          page_title: string | null
          product_id: string | null
          screen_width: number | null
          session_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          element_area?: string | null
          element_id?: string | null
          element_text?: string | null
          event_type: string
          id?: string
          metadata?: Json | null
          page_path: string
          page_title?: string | null
          product_id?: string | null
          screen_width?: number | null
          session_id: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          element_area?: string | null
          element_id?: string | null
          element_text?: string | null
          event_type?: string
          id?: string
          metadata?: Json | null
          page_path?: string
          page_title?: string | null
          product_id?: string | null
          screen_width?: number | null
          session_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_analytics_events_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          approved_by: string | null
          created_at: string
          from_store_id: string
          id: string
          notes: string | null
          product_id: string
          quantity: number
          requested_by: string
          status: string
          to_store_id: string
          updated_at: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          from_store_id: string
          id?: string
          notes?: string | null
          product_id: string
          quantity?: number
          requested_by: string
          status?: string
          to_store_id: string
          updated_at?: string
          variation_id?: string | null
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          from_store_id?: string
          id?: string
          notes?: string | null
          product_id?: string
          quantity?: number
          requested_by?: string
          status?: string
          to_store_id?: string
          updated_at?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_from_store_id_fkey"
            columns: ["from_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_store_id_fkey"
            columns: ["to_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      store_config: {
        Row: {
          created_at: string
          id: string
          is_public: boolean
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_public?: boolean
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          is_public?: boolean
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      store_stock: {
        Row: {
          id: string
          product_id: string
          quantity: number
          store_id: string
          updated_at: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          product_id: string
          quantity?: number
          store_id: string
          updated_at?: string
          variation_id?: string | null
        }
        Update: {
          id?: string
          product_id?: string
          quantity?: number
          store_id?: string
          updated_at?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_stock_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_stock_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          type?: string
        }
        Relationships: []
      }
      tiktok_auth: {
        Row: {
          access_token: string | null
          access_token_expires_at: string | null
          created_at: string
          id: string
          open_id: string | null
          refresh_token: string | null
          refresh_token_expires_at: string | null
          seller_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          id?: string
          open_id?: string | null
          refresh_token?: string | null
          refresh_token_expires_at?: string | null
          seller_name?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          id?: string
          open_id?: string | null
          refresh_token?: string | null
          refresh_token_expires_at?: string | null
          seller_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      tiktok_integration: {
        Row: {
          auto_import_orders: boolean
          auto_sync_price: boolean
          auto_sync_stock: boolean
          created_at: string
          default_height_cm: number
          default_length_cm: number
          default_save_mode: string
          default_weight_kg: number
          default_width_cm: number
          id: string
          is_active: boolean
          last_order_sync_at: string | null
          last_sync_at: string | null
          sales_store_id: string | null
          shop_cipher: string | null
          shop_id: string | null
          shop_name: string | null
          singleton_key: boolean
          stock_deduction_enabled_at: string | null
          stock_store_id: string | null
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_import_orders?: boolean
          auto_sync_price?: boolean
          auto_sync_stock?: boolean
          created_at?: string
          default_height_cm?: number
          default_length_cm?: number
          default_save_mode?: string
          default_weight_kg?: number
          default_width_cm?: number
          id?: string
          is_active?: boolean
          last_order_sync_at?: string | null
          last_sync_at?: string | null
          sales_store_id?: string | null
          shop_cipher?: string | null
          shop_id?: string | null
          shop_name?: string | null
          singleton_key?: boolean
          stock_deduction_enabled_at?: string | null
          stock_store_id?: string | null
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          auto_import_orders?: boolean
          auto_sync_price?: boolean
          auto_sync_stock?: boolean
          created_at?: string
          default_height_cm?: number
          default_length_cm?: number
          default_save_mode?: string
          default_weight_kg?: number
          default_width_cm?: number
          id?: string
          is_active?: boolean
          last_order_sync_at?: string | null
          last_sync_at?: string | null
          sales_store_id?: string | null
          shop_cipher?: string | null
          shop_id?: string | null
          shop_name?: string | null
          singleton_key?: boolean
          stock_deduction_enabled_at?: string | null
          stock_store_id?: string | null
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_integration_sales_store_id_fkey"
            columns: ["sales_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_integration_stock_store_id_fkey"
            columns: ["stock_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_integration_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_internal_secrets: {
        Row: {
          created_at: string
          id: number
          trigger_token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          trigger_token?: string
        }
        Update: {
          created_at?: string
          id?: number
          trigger_token?: string
        }
        Relationships: []
      }
      tiktok_order_mappings: {
        Row: {
          buyer_name: string | null
          created_at: string
          id: string
          items_count: number
          local_status: string | null
          needs_stock_check: boolean
          order_id: string | null
          pos_sale_id: string | null
          raw_payload: Json | null
          stock_deducted: boolean
          stock_deduction_skipped_reason: string | null
          stock_movements: Json | null
          stock_restored: boolean
          sync_error: string | null
          sync_status: string
          tiktok_created_at: string | null
          tiktok_order_id: string
          tiktok_status: string | null
          total: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_name?: string | null
          created_at?: string
          id?: string
          items_count?: number
          local_status?: string | null
          needs_stock_check?: boolean
          order_id?: string | null
          pos_sale_id?: string | null
          raw_payload?: Json | null
          stock_deducted?: boolean
          stock_deduction_skipped_reason?: string | null
          stock_movements?: Json | null
          stock_restored?: boolean
          sync_error?: string | null
          sync_status?: string
          tiktok_created_at?: string | null
          tiktok_order_id: string
          tiktok_status?: string | null
          total?: number | null
          updated_at?: string
        }
        Update: {
          buyer_name?: string | null
          created_at?: string
          id?: string
          items_count?: number
          local_status?: string | null
          needs_stock_check?: boolean
          order_id?: string | null
          pos_sale_id?: string | null
          raw_payload?: Json | null
          stock_deducted?: boolean
          stock_deduction_skipped_reason?: string | null
          stock_movements?: Json | null
          stock_restored?: boolean
          sync_error?: string | null
          sync_status?: string
          tiktok_created_at?: string | null
          tiktok_order_id?: string
          tiktok_status?: string | null
          total?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_order_mappings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_order_mappings_pos_sale_id_fkey"
            columns: ["pos_sale_id"]
            isOneToOne: false
            referencedRelation: "pos_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_product_mappings: {
        Row: {
          created_at: string
          id: string
          last_pushed_stock: number | null
          last_synced_at: string | null
          match_reason: string | null
          product_id: string | null
          seller_sku: string | null
          suggested_matches: Json | null
          sync_error: string | null
          sync_status: string
          tiktok_price: number | null
          tiktok_product_id: string
          tiktok_sku_id: string | null
          tiktok_status: string | null
          tiktok_stock: number | null
          tiktok_title: string | null
          tiktok_variant_name: string | null
          updated_at: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_pushed_stock?: number | null
          last_synced_at?: string | null
          match_reason?: string | null
          product_id?: string | null
          seller_sku?: string | null
          suggested_matches?: Json | null
          sync_error?: string | null
          sync_status?: string
          tiktok_price?: number | null
          tiktok_product_id: string
          tiktok_sku_id?: string | null
          tiktok_status?: string | null
          tiktok_stock?: number | null
          tiktok_title?: string | null
          tiktok_variant_name?: string | null
          updated_at?: string
          variation_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          last_pushed_stock?: number | null
          last_synced_at?: string | null
          match_reason?: string | null
          product_id?: string | null
          seller_sku?: string | null
          suggested_matches?: Json | null
          sync_error?: string | null
          sync_status?: string
          tiktok_price?: number | null
          tiktok_product_id?: string
          tiktok_sku_id?: string | null
          tiktok_status?: string | null
          tiktok_stock?: number | null
          tiktok_title?: string | null
          tiktok_variant_name?: string | null
          updated_at?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_product_mappings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_product_mappings_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_stock_sync_queue: {
        Row: {
          id: string
          last_error: string | null
          processed_at: string | null
          product_id: string
          quantity: number
          queued_at: string
          store_id: string
          variation_id: string | null
          variation_key: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_error?: string | null
          processed_at?: string | null
          product_id: string
          quantity?: number
          queued_at?: string
          store_id: string
          variation_id?: string | null
          variation_key?: string
        }
        Update: {
          id?: string
          last_error?: string | null
          processed_at?: string | null
          product_id?: string
          quantity?: number
          queued_at?: string
          store_id?: string
          variation_id?: string | null
          variation_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_stock_sync_queue_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_stock_sync_queue_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_stock_sync_queue_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "product_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_sync_logs: {
        Row: {
          created_at: string
          details: Json | null
          direction: string
          id: string
          items_failed: number
          items_processed: number
          message: string | null
          status: string
          sync_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: Json | null
          direction?: string
          id?: string
          items_failed?: number
          items_processed?: number
          message?: string | null
          status?: string
          sync_type: string
        }
        Update: {
          created_at?: string
          details?: Json | null
          direction?: string
          id?: string
          items_failed?: number
          items_processed?: number
          message?: string | null
          status?: string
          sync_type?: string
        }
        Relationships: []
      }
      used_nonces: {
        Row: {
          api_key_id: string
          id: string
          nonce: string
          used_at: string
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          id?: string
          nonce: string
          used_at?: string
        }
        Update: {
          api_key_id?: string
          id?: string
          nonce?: string
          used_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "used_nonces_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      user_extra_stores: {
        Row: {
          created_at: string
          store_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          store_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          store_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_extra_stores_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      user_favorites: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_favorites_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      user_menu_permissions: {
        Row: {
          allowed_menus: string[]
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_menus?: string[]
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed_menus?: string[]
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          store_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          store_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          store_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      video_testimonials: {
        Row: {
          created_at: string
          customer_name: string
          id: string
          is_active: boolean
          sort_order: number
          title: string
          updated_at: string
          video_url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name?: string
          id?: string
          is_active?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
          video_url: string
        }
        Update: {
          created_at?: string
          customer_name?: string
          id?: string
          is_active?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
          video_url?: string
        }
        Relationships: []
      }
      vip_group_invites: {
        Row: {
          created_at: string
          customer_id: string
          sent_at: string | null
          sent_by: string | null
          status: string
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vip_group_invites_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vip_group_invites_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vip_group_settings: {
        Row: {
          group_link: string
          id: number
          image_url: string | null
          message_template: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          group_link?: string
          id?: number
          image_url?: string | null
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          group_link?: string
          id?: number
          image_url?: string | null
          message_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      vip_group_viewers: {
        Row: {
          all_stores: boolean
          store_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          all_stores?: boolean
          store_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      vm_editors: {
        Row: {
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      vm_posts: {
        Row: {
          category: string | null
          created_at: string
          created_by: string
          description: string | null
          id: string
          images: NonNullable<Json>
          is_active: boolean
          store_id: string | null
          title: string
          updated_at: string
          videos: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          store_id?: string | null
          title: string
          updated_at?: string
          videos?: NonNullable<Json>
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          store_id?: string | null
          title?: string
          updated_at?: string
          videos?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "vm_posts_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_logs: {
        Row: {
          created_at: string
          customer_name: string | null
          error_message: string | null
          id: string
          message_type: string
          order_id: string | null
          phone: string
          status: string
          zapi_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name?: string | null
          error_message?: string | null
          id?: string
          message_type?: string
          order_id?: string | null
          phone: string
          status?: string
          zapi_message_id?: string | null
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          error_message?: string | null
          id?: string
          message_type?: string
          order_id?: string | null
          phone?: string
          status?: string
          zapi_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      zapi_webhook_logs: {
        Row: {
          created_at: string
          event_type: string
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      product_reviews_public: {
        Row: {
          comment: string | null
          created_at: string | null
          customer_name: string | null
          helpful_count: number | null
          id: string | null
          is_approved: boolean | null
          is_verified_purchase: boolean | null
          product_id: string | null
          rating: number | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string | null
          customer_name?: string | null
          helpful_count?: number | null
          id?: string | null
          is_approved?: boolean | null
          is_verified_purchase?: boolean | null
          product_id?: string | null
          rating?: number | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          customer_name?: string | null
          helpful_count?: number | null
          id?: string | null
          is_approved?: boolean | null
          is_verified_purchase?: boolean | null
          product_id?: string | null
          rating?: number | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      adjust_store_stock_internal: {
        Args: {
          _allow_negative?: boolean
          _delta: number
          _product_id: string
          _skip_tiktok_sync?: boolean
          _store_id: string
          _variation_id: string
        }
        Returns: {
          after_qty: number
          before_qty: number
          row_created: boolean
        }[]
      }
      birthday_date_in_year: {
        Args: { _birthday: string; _year: number }
        Returns: string
      }
      can_manage_goals: { Args: { _user_id: string }; Returns: boolean }
      can_manage_products: { Args: { _user_id: string }; Returns: boolean }
      can_manage_sales: { Args: { _user_id: string }; Returns: boolean }
      can_manage_users: { Args: { _user_id: string }; Returns: boolean }
      can_view_birthday_store: {
        Args: { _store_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_black_store: {
        Args: { _store_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_cashback_store: {
        Args: { _store_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_vip_group_store: {
        Args: { _store_id: string; _user_id: string }
        Returns: boolean
      }
      cashback_item_image: { Args: { _item: Json }; Returns: string }
      cashback_min_next_purchase: {
        Args: { _cashback: number; _cover_percent: number }
        Returns: number
      }
      cleanup_old_nonces: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_cashback_reminders_from_sales: {
        Args: { _sale_ids: string[]; _validity_from_today?: boolean }
        Returns: number
      }
      deduct_sale_stock: {
        Args: { _items: Json; _store_id: string }
        Returns: Json
      }
      delete_manual_cashback_reminder: {
        Args: { _reminder_id: string }
        Returns: undefined
      }
      get_active_customer_cashback: {
        Args: { _customer_id: string; _store_id: string }
        Returns: {
          cashback_value: number
          expires_at: string
          id: string
          message_sent_by: string
          message_sent_by_name: string
          message_status: string
          min_use_value: number
          sale_date: string
          sale_id: string
          sale_total: number
          store_name: string
        }[]
      }
      get_birthday_reminders: {
        Args: { _only_popup_due?: boolean; _year?: number }
        Returns: {
          birthday: string
          birthday_date: string
          birthday_year: number
          customer_document: string
          customer_id: string
          customer_name: string
          customer_phone: string
          sent_at: string
          sent_by: string
          status: string
          store_id: string
          store_name: string
          turning_age: number
        }[]
      }
      get_black_reminders: {
        Args: {
          _date_from?: string
          _date_to?: string
          _limit?: number
          _offset?: number
          _only_popup?: boolean
          _search?: string
          _status?: string
          _store_id?: string
        }
        Returns: {
          campaign_key: string
          customer_document: string
          customer_id: string
          customer_name: string
          customer_phone: string
          last_purchase_at: string
          last_purchase_total: number
          purchase_count: number
          purchases_total: number
          sent_at: string
          sent_by: string
          status: string
          store_id: string
          store_name: string
        }[]
      }
      get_black_script_reminders: {
        Args: {
          _date_from?: string
          _date_to?: string
          _limit?: number
          _offset?: number
          _only_popup?: boolean
          _search?: string
          _status?: string
          _store_id?: string
        }
        Returns: Json[]
      }
      get_cashback_redemption_results: {
        Args: Record<PropertyKey, never>
        Returns: {
          cashback_total: number
          last_redeemed_at: string
          sales_count: number
          sales_total: number
          sender_id: string
          sender_name: string
        }[]
      }
      get_product_stock: {
        Args: { _product_id: string }
        Returns: {
          product_id: string
          quantity: number
          variation_id: string
        }[]
      }
      get_staff_names: {
        Args: { _user_ids: string[] }
        Returns: {
          full_name: string
          user_id: string
        }[]
      }
      get_vip_group_invites: {
        Args: {
          _date_from?: string
          _date_to?: string
          _limit?: number
          _offset?: number
          _search?: string
          _status?: string
          _store_id?: string
        }
        Returns: {
          customer_document: string
          customer_id: string
          customer_name: string
          customer_phone: string
          last_purchase_at: string
          last_purchase_total: number
          purchase_count: number
          purchases_total: number
          sent_at: string
          sent_by: string
          status: string
          store_id: string
          store_name: string
          total_count: number
        }[]
      }
      has_any_admin_role: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_vm_stock_role: { Args: { _user_id: string }; Returns: boolean }
      increment_affiliate_clicks: {
        Args: { ref_code: string }
        Returns: undefined
      }
      is_admin_or_manager: { Args: { _user_id: string }; Returns: boolean }
      is_conversation_member: {
        Args: { _conversation_id: string; _user_id: string }
        Returns: boolean
      }
      is_department_manager_for_department: {
        Args: { _department: string; _user_id: string }
        Returns: boolean
      }
      is_event_participant: {
        Args: { _event_id: string; _user_id: string }
        Returns: boolean
      }
      is_online_store_user: { Args: { _user_id: string }; Returns: boolean }
      is_vm_editor: { Args: { _user_id: string }; Returns: boolean }
      process_stock_transfer: {
        Args: { _action: string; _transfer_id: string; _user_id: string }
        Returns: Json
      }
      set_birthday_reminder_status: {
        Args: { _customer_id: string; _status: string; _year: number }
        Returns: undefined
      }
      set_black_reminder_status: {
        Args: { _customer_id: string; _status: string }
        Returns: undefined
      }
      set_black_script_step: {
        Args: { _customer_id: string; _step: string }
        Returns: undefined
      }
      set_cashback_reminder_status: {
        Args: { _reminder_id: string; _status: string }
        Returns: undefined
      }
      set_pos_sale_action_tag: {
        Args: { _action_tag_id: string; _sale_id: string }
        Returns: undefined
      }
      set_pos_sale_action_tags: {
        Args: { _action_tag_ids: string[]; _sale_id: string }
        Returns: undefined
      }
      set_vip_group_invite_status: {
        Args: { _customer_id: string; _status: string }
        Returns: undefined
      }
      upsert_cashback_reminder: {
        Args: { _sale_id: string }
        Returns: undefined
      }
      user_accessible_store_ids: {
        Args: { _user_id: string }
        Returns: string[]
      }
      user_store_id: { Args: { _user_id: string }; Returns: string }
      user_store_ids: { Args: { _user_id: string }; Returns: string[] }
    }
    Enums: {
      api_key_status: "active" | "revoked" | "expired"
      app_role:
        | "admin"
        | "manager"
        | "support"
        | "seller"
        | "vm_stock"
        | "cashier"
      calendar_event_category:
        | "meeting"
        | "task"
        | "training"
        | "reminder"
        | "other"
      calendar_participant_status: "pending" | "confirmed" | "declined"
      calendar_recurrence: "none" | "daily" | "weekly" | "monthly"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      api_key_status: ["active", "revoked", "expired"],
      app_role: [
        "admin",
        "manager",
        "support",
        "seller",
        "vm_stock",
        "cashier",
      ],
      calendar_event_category: [
        "meeting",
        "task",
        "training",
        "reminder",
        "other",
      ],
      calendar_participant_status: ["pending", "confirmed", "declined"],
      calendar_recurrence: ["none", "daily", "weekly", "monthly"],
    },
  },
} as const
