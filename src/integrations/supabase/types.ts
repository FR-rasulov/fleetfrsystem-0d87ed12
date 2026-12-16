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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      access_requests: {
        Row: {
          auth_provider: string
          company_id: string | null
          created_at: string
          decided_at: string | null
          display_name: string
          email: string
          organization_id: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_provider?: string
          company_id?: string | null
          created_at?: string
          decided_at?: string | null
          display_name?: string
          email?: string
          organization_id?: string | null
          status?: string
          user_id: string
        }
        Update: {
          auth_provider?: string
          company_id?: string | null
          created_at?: string
          decided_at?: string | null
          display_name?: string
          email?: string
          organization_id?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_snapshot: NonNullable<Json>
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          organization_id: string | null
          read_by: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_snapshot?: NonNullable<Json>
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id?: string | null
          read_by?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_snapshot?: NonNullable<Json>
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id?: string | null
          read_by?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_logs: {
        Row: {
          actor_id: string | null
          actor_snapshot: Json | null
          attachment_id: string | null
          attachment_ids: Json | null
          caption: string | null
          case_id: string
          created_at: string
          edited_at: string | null
          id: string
          message: string
          metadata: Json | null
          organization_id: string | null
          pinned: boolean | null
          reply_to_id: string | null
          status: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_snapshot?: Json | null
          attachment_id?: string | null
          attachment_ids?: Json | null
          caption?: string | null
          case_id: string
          created_at?: string
          edited_at?: string | null
          id?: string
          message?: string
          metadata?: Json | null
          organization_id?: string | null
          pinned?: boolean | null
          reply_to_id?: string | null
          status?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          actor_snapshot?: Json | null
          attachment_id?: string | null
          attachment_ids?: Json | null
          caption?: string | null
          case_id?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          message?: string
          metadata?: Json | null
          organization_id?: string | null
          pinned?: boolean | null
          reply_to_id?: string | null
          status?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      attachments: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: Json | null
          description: string | null
          entity_id: string
          entity_type: string
          file_type: string
          id: string
          name: string
          organization_id: string | null
          storage_path: string | null
          updated_at: string
          url: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          description?: string | null
          entity_id: string
          entity_type: string
          file_type?: string
          id?: string
          name: string
          organization_id?: string | null
          storage_path?: string | null
          updated_at?: string
          url: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          description?: string | null
          entity_id?: string
          entity_type?: string
          file_type?: string
          id?: string
          name?: string
          organization_id?: string | null
          storage_path?: string | null
          updated_at?: string
          url?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      case_shops: {
        Row: {
          case_id: string
          created_at: string
          id: string
          note: string | null
          organization_id: string | null
          shop_address_snapshot: string
          shop_email_snapshot: string | null
          shop_id: string | null
          shop_name_snapshot: string
          shop_phone_snapshot: string | null
        }
        ComputedFields: never
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string | null
          shop_address_snapshot?: string
          shop_email_snapshot?: string | null
          shop_id?: string | null
          shop_name_snapshot?: string
          shop_phone_snapshot?: string | null
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string | null
          shop_address_snapshot?: string
          shop_email_snapshot?: string | null
          shop_id?: string | null
          shop_name_snapshot?: string
          shop_phone_snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_shops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cases: {
        Row: {
          address: string | null
          agent_id: string | null
          attachments: NonNullable<Json>
          case_number: string
          category: string
          company_id: string
          created_at: string
          deleted_at: string | null
          deleted_by: Json | null
          done_date: string | null
          driver_name: string
          id: string
          issue_description: string
          open_date: string
          operational_outcome_id: string | null
          organization_id: string | null
          resolution_method_id: string | null
          responsible_party: string | null
          status_id: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          agent_id?: string | null
          attachments?: NonNullable<Json>
          case_number: string
          category?: string
          company_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          done_date?: string | null
          driver_name?: string
          id?: string
          issue_description?: string
          open_date?: string
          operational_outcome_id?: string | null
          organization_id?: string | null
          resolution_method_id?: string | null
          responsible_party?: string | null
          status_id: string
          vehicle_id: string
        }
        Update: {
          address?: string | null
          agent_id?: string | null
          attachments?: NonNullable<Json>
          case_number?: string
          category?: string
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          done_date?: string | null
          driver_name?: string
          id?: string
          issue_description?: string
          open_date?: string
          operational_outcome_id?: string | null
          organization_id?: string | null
          resolution_method_id?: string | null
          responsible_party?: string | null
          status_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cases_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cases_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          attachments: NonNullable<Json>
          contacts: NonNullable<Json>
          created_at: string
          deleted_at: string | null
          deleted_by: Json | null
          description: string | null
          dot: string | null
          id: string
          logo_storage_path: string | null
          logo_url: string | null
          mc: string | null
          name: string
          notes: string | null
          organization_id: string | null
          slug: string
          state: string
          supported_payment_methods: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          attachments?: NonNullable<Json>
          contacts?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          description?: string | null
          dot?: string | null
          id?: string
          logo_storage_path?: string | null
          logo_url?: string | null
          mc?: string | null
          name: string
          notes?: string | null
          organization_id?: string | null
          slug: string
          state?: string
          supported_payment_methods?: NonNullable<Json>
        }
        Update: {
          address?: string | null
          attachments?: NonNullable<Json>
          contacts?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          deleted_by?: Json | null
          description?: string | null
          dot?: string | null
          id?: string
          logo_storage_path?: string | null
          logo_url?: string | null
          mc?: string | null
          name?: string
          notes?: string | null
          organization_id?: string | null
          slug?: string
          state?: string
          supported_payment_methods?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "companies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      company_branding: {
        Row: {
          company_id: string | null
          id: string
          logo_storage_path: string | null
          logo_url: string | null
          name: string
          organization_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          id?: string
          logo_storage_path?: string | null
          logo_url?: string | null
          name?: string
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          id?: string
          logo_storage_path?: string | null
          logo_url?: string | null
          name?: string
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_branding_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_branding_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_branding_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "owner_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      in_app_notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      inspection_statuses: {
        Row: {
          color: string
          created_at: string
          id: string
          is_final: boolean
          name: string
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id: string
          is_final?: boolean
          name: string
          organization_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_final?: boolean
          name?: string
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inspection_statuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_outcomes: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          name: string
          organization_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operational_outcomes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      owner_accounts: {
        Row: {
          company_id: string | null
          created_at: string
          id: string
          must_change_password: boolean
          organization_id: string | null
          password_hash: string
          security_word_hash: string | null
          security_word_required: boolean
          totp_enabled: boolean
          totp_pending_secret: string | null
          totp_secret: string | null
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          id?: string
          must_change_password?: boolean
          organization_id?: string | null
          password_hash: string
          security_word_hash?: string | null
          security_word_required?: boolean
          totp_enabled?: boolean
          totp_pending_secret?: string | null
          totp_secret?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          id?: string
          must_change_password?: boolean
          organization_id?: string | null
          password_hash?: string
          security_word_hash?: string | null
          security_word_required?: boolean
          totp_enabled?: boolean
          totp_pending_secret?: string | null
          totp_secret?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_announcement_recipients: {
        Row: {
          announcement_id: string
          created_at: string
          excluded: boolean
          id: string
          is_read: boolean
          read_at: string | null
          recipient_user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string
          excluded?: boolean
          id?: string
          is_read?: boolean
          read_at?: string | null
          recipient_user_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string
          excluded?: boolean
          id?: string
          is_read?: boolean
          read_at?: string | null
          recipient_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_announcement_recipients_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "owner_announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_announcements: {
        Row: {
          created_at: string
          id: string
          message: string
          owner_id: string | null
          send_to_all: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          owner_id?: string | null
          send_to_all?: boolean
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          owner_id?: string | null
          send_to_all?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_announcements_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "owner_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_login_attempts: {
        Row: {
          created_at: string
          id: string
          success: boolean
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          success?: boolean
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          success?: boolean
          username?: string
        }
        Relationships: []
      }
      owner_sessions: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          mfa_failures: number
          mfa_pending: boolean
          owner_id: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          mfa_failures?: number
          mfa_pending?: boolean
          owner_id: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          mfa_failures?: number
          mfa_pending?: boolean
          owner_id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_sessions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "owner_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          case_id: string
          created_at: string
          id: string
          method: string
          organization_id: string | null
          original_amount: number | null
          paid_amount: number | null
          savings_amount: number | null
          savings_reason: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          case_id: string
          created_at?: string
          id?: string
          method?: string
          organization_id?: string | null
          original_amount?: number | null
          paid_amount?: number | null
          savings_amount?: number | null
          savings_reason?: string | null
        }
        Update: {
          amount?: number
          case_id?: string
          created_at?: string
          id?: string
          method?: string
          organization_id?: string | null
          original_amount?: number | null
          paid_amount?: number | null
          savings_amount?: number | null
          savings_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          auth_provider: string
          avatar_storage_path: string | null
          avatar_url: string | null
          created_at: string
          display_name: string
          email: string
          id: string
          onboarded: boolean
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_provider?: string
          avatar_storage_path?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          email: string
          id: string
          onboarded?: boolean
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          auth_provider?: string
          avatar_storage_path?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          email?: string
          id?: string
          onboarded?: boolean
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      resolution_methods: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      responsible_party_methods: {
        Row: {
          method_id: string
          responsible_party: string
        }
        ComputedFields: never
        Insert: {
          method_id: string
          responsible_party: string
        }
        Update: {
          method_id?: string
          responsible_party?: string
        }
        Relationships: [
          {
            foreignKeyName: "responsible_party_methods_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "resolution_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      service_stops: {
        Row: {
          address: string
          case_id: string
          created_at: string
          id: string
          note: string | null
          organization_id: string | null
          phone: string | null
          shop_name: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          case_id: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string | null
          phone?: string | null
          shop_name?: string
        }
        Update: {
          address?: string
          case_id?: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string | null
          phone?: string | null
          shop_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_stops_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_stops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          agent_id: string
          created_at: string
          day: string
          end_time: string
          id: string
          organization_id: string | null
          start_time: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          day: string
          end_time: string
          id?: string
          organization_id?: string | null
          start_time: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          day?: string
          end_time?: string
          id?: string
          organization_id?: string | null
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          address: string | null
          attachments: NonNullable<Json>
          city: string | null
          created_at: string
          created_by: Json | null
          deleted_at: string | null
          deleted_by: Json | null
          discount_notes: string | null
          email: string | null
          hourly_rate: number | null
          id: string
          internal_notes: string | null
          is_pinned: boolean
          logo_url: string | null
          name: string
          organization_id: string | null
          phone: string | null
          services: NonNullable<Json>
          state: string | null
          status: string
          updated_at: string
          updated_by: Json | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          attachments?: NonNullable<Json>
          city?: string | null
          created_at?: string
          created_by?: Json | null
          deleted_at?: string | null
          deleted_by?: Json | null
          discount_notes?: string | null
          email?: string | null
          hourly_rate?: number | null
          id?: string
          internal_notes?: string | null
          is_pinned?: boolean
          logo_url?: string | null
          name: string
          organization_id?: string | null
          phone?: string | null
          services?: NonNullable<Json>
          state?: string | null
          status?: string
          updated_at?: string
          updated_by?: Json | null
        }
        Update: {
          address?: string | null
          attachments?: NonNullable<Json>
          city?: string | null
          created_at?: string
          created_by?: Json | null
          deleted_at?: string | null
          deleted_by?: Json | null
          discount_notes?: string | null
          email?: string | null
          hourly_rate?: number | null
          id?: string
          internal_notes?: string | null
          is_pinned?: boolean
          logo_url?: string | null
          name?: string
          organization_id?: string | null
          phone?: string | null
          services?: NonNullable<Json>
          state?: string | null
          status?: string
          updated_at?: string
          updated_by?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "shops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity_logs: {
        Row: {
          activity_type: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          message: string | null
          metadata: NonNullable<Json>
          user_id: string | null
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          activity_type: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          activity_type?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: []
      }
      user_last_seen: {
        Row: {
          id: string
          last_seen_at: string
          online_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_seen_at?: string
          online_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          last_seen_at?: string
          online_status?: string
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
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicle_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_snapshot: Json | null
          created_at: string
          field: string | null
          id: string
          metadata: Json | null
          new_value: string | null
          organization_id: string | null
          previous_value: string | null
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_snapshot?: Json | null
          created_at?: string
          field?: string | null
          id?: string
          metadata?: Json | null
          new_value?: string | null
          organization_id?: string | null
          previous_value?: string | null
          vehicle_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_snapshot?: Json | null
          created_at?: string
          field?: string | null
          id?: string
          metadata?: Json | null
          new_value?: string | null
          organization_id?: string | null
          previous_value?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_events_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          assigned_driver: string | null
          attachments: NonNullable<Json>
          company_id: string
          compliance_inspections: NonNullable<Json>
          created_at: string
          created_by: Json | null
          current_mileage: number | null
          current_mileage_date: string | null
          current_mileage_updated_by: Json | null
          deleted_at: string | null
          deleted_by: Json | null
          domicile_address: string | null
          id: string
          last_oil_change_date: string | null
          last_oil_change_mileage: number | null
          last_oil_change_performed_by: Json | null
          lease_provider: string | null
          linked_truck_id: string | null
          maintenance_enabled: boolean | null
          model: string | null
          notes: string | null
          oil_change_interval: number | null
          oil_type: string | null
          organization_id: string | null
          owner_name: string | null
          ownership_type: string | null
          state_registered: string | null
          status: string | null
          type: string
          unit_number: string
          updated_at: string | null
          vin: string | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          assigned_driver?: string | null
          attachments?: NonNullable<Json>
          company_id: string
          compliance_inspections?: NonNullable<Json>
          created_at?: string
          created_by?: Json | null
          current_mileage?: number | null
          current_mileage_date?: string | null
          current_mileage_updated_by?: Json | null
          deleted_at?: string | null
          deleted_by?: Json | null
          domicile_address?: string | null
          id?: string
          last_oil_change_date?: string | null
          last_oil_change_mileage?: number | null
          last_oil_change_performed_by?: Json | null
          lease_provider?: string | null
          linked_truck_id?: string | null
          maintenance_enabled?: boolean | null
          model?: string | null
          notes?: string | null
          oil_change_interval?: number | null
          oil_type?: string | null
          organization_id?: string | null
          owner_name?: string | null
          ownership_type?: string | null
          state_registered?: string | null
          status?: string | null
          type: string
          unit_number?: string
          updated_at?: string | null
          vin?: string | null
          year?: number | null
        }
        Update: {
          assigned_driver?: string | null
          attachments?: NonNullable<Json>
          company_id?: string
          compliance_inspections?: NonNullable<Json>
          created_at?: string
          created_by?: Json | null
          current_mileage?: number | null
          current_mileage_date?: string | null
          current_mileage_updated_by?: Json | null
          deleted_at?: string | null
          deleted_by?: Json | null
          domicile_address?: string | null
          id?: string
          last_oil_change_date?: string | null
          last_oil_change_mileage?: number | null
          last_oil_change_performed_by?: Json | null
          lease_provider?: string | null
          linked_truck_id?: string | null
          maintenance_enabled?: boolean | null
          model?: string | null
          notes?: string | null
          oil_change_interval?: number | null
          oil_type?: string | null
          organization_id?: string | null
          owner_name?: string | null
          ownership_type?: string | null
          state_registered?: string | null
          status?: string | null
          type?: string
          unit_number?: string
          updated_at?: string | null
          vin?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_inspections: {
        Row: {
          attachments: NonNullable<Json>
          completed_at: string | null
          created_at: string
          created_by: Json | null
          id: string
          notes: string | null
          organization_id: string | null
          status_id: string
          updated_at: string
          vehicle_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: Json | null
          id?: string
          notes?: string | null
          organization_id?: string | null
          status_id: string
          updated_at?: string
          vehicle_id: string
          week_start: string
        }
        Update: {
          attachments?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: Json | null
          id?: string
          notes?: string | null
          organization_id?: string | null
          status_id?: string
          updated_at?: string
          vehicle_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_inspections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_inspections_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_statuses: {
        Row: {
          color: string
          created_at: string
          id: string
          is_final: boolean
          name: string
          order: number
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id: string
          is_final?: boolean
          name: string
          order?: number
          organization_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_final?: boolean
          name?: string
          order?: number
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_statuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_organization_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_cases_count: number
          companies_count: number
          created_at: string
          id: string
          name: string
          owner_health: string
          owner_id: string
          owner_username: string
          pending_requests_count: number
          slug: string
          staff_count: number
          status: string
          total_cases_count: number
          trailers_count: number
          trucks_count: number
        }[]
      }
      admin_owner_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_sessions: number
          created_at: string
          failed_attempts: number
          health: string
          id: string
          last_seen_at: string
          must_change_password: boolean
          organization_id: string
          organization_name: string
          organization_slug: string
          security_word_required: boolean
          security_word_set: boolean
          updated_at: string
          username: string
        }[]
      }
      admin_provision_organization: {
        Args: {
          p_name: string
          p_security_word: string
          p_slug: string
          p_temp_password: string
          p_username: string
        }
        Returns: {
          organization_id: string
          organization_slug: string
          owner_id: string
        }[]
      }
      admin_reset_security_word: {
        Args: { p_owner_id: string }
        Returns: undefined
      }
      admin_set_organization_status: {
        Args: { p_organization_id: string; p_status: string }
        Returns: {
          id: string
          status: string
        }[]
      }
      admin_set_owner_password: {
        Args: {
          p_force_change?: boolean
          p_new_password: string
          p_owner_id: string
        }
        Returns: undefined
      }
      admin_unlock_owner: { Args: { p_owner_id: string }; Returns: undefined }
      claim_company_access: {
        Args: { p_company_slug?: string }
        Returns: {
          company_id: string
          company_name: string
          company_slug: string
          status: string
        }[]
      }
      claim_organization_access: {
        Args: { p_org_slug?: string }
        Returns: {
          organization_id: string
          organization_name: string
          organization_slug: string
          status: string
        }[]
      }
      current_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_weekly_fleet_summary: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      list_staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          display_name: string
          id: string
          last_seen_at: string
          online_status: string
        }[]
      }
      organization_for_company: {
        Args: { p_company_id: string }
        Returns: string
      }
      owner_change_password: {
        Args: { p_new_password: string; p_token: string }
        Returns: undefined
      }
      owner_company_id: { Args: { p_token: string }; Returns: string }
      owner_complete_security_word: {
        Args: { p_token: string; p_word: string }
        Returns: boolean
      }
      owner_create_announcement: {
        Args: {
          p_excluded_ids: string[]
          p_message: string
          p_recipient_ids: string[]
          p_send_to_all: boolean
          p_title: string
          p_token: string
        }
        Returns: string
      }
      owner_login: {
        Args: { p_password: string; p_username: string }
        Returns: {
          expires_at: string
          must_change_password: boolean
          owner_id: string
          token: string
        }[]
      }
      owner_logout: { Args: { p_token: string }; Returns: undefined }
      owner_must_change_password: {
        Args: { p_token: string }
        Returns: boolean
      }
      owner_organization_id: { Args: { p_token: string }; Returns: string }
      owner_organization_metrics: {
        Args: { p_token: string }
        Returns: {
          active_cases_count: number
          companies_count: number
          organization_id: string
          organization_name: string
          organization_slug: string
          staff_count: number
          vehicles_count: number
        }[]
      }
      owner_security_word_status: { Args: { p_token: string }; Returns: string }
      owner_verify_session: { Args: { p_token: string }; Returns: string }
      primary_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      seed_organization_defaults: {
        Args: { p_org_id: string }
        Returns: undefined
      }
      slugify_company_name: { Args: { p_name: string }; Returns: string }
      strict_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "worker"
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
      app_role: ["admin", "worker"],
    },
  },
} as const
