export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      access_logs: {
        Row: {
          checked_in_at: string | null
          checked_in_by: string | null
          checked_out_at: string | null
          checked_out_by: string | null
          created_at: string
          gate_name: string | null
          id: string
          residential_id: string
          visitor_id: string
        }
        Insert: {
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_out_at?: string | null
          checked_out_by?: string | null
          created_at?: string
          gate_name?: string | null
          id?: string
          residential_id: string
          visitor_id: string
        }
        Update: {
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_out_at?: string | null
          checked_out_by?: string | null
          created_at?: string
          gate_name?: string | null
          id?: string
          residential_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_logs_checked_in_by_fkey"
            columns: ["checked_in_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "access_logs_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "access_logs_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_logs_visitor_id_fkey"
            columns: ["visitor_id"]
            isOneToOne: false
            referencedRelation: "visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      addon_items: {
        Row: {
          addon_id: string
          created_at: string
          id: string
          is_active: boolean
          location_id: string | null
          name: string
          price: number | null
          residential_id: string
          updated_at: string
        }
        Insert: {
          addon_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          name: string
          price?: number | null
          residential_id: string
          updated_at?: string
        }
        Update: {
          addon_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          name?: string
          price?: number | null
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "addon_items_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "addon_items_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "addon_items_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      addon_types: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "addon_types_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      addons: {
        Row: {
          addon_type_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          addon_type_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          addon_type_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "addons_addon_type_id_fkey"
            columns: ["addon_type_id"]
            isOneToOne: false
            referencedRelation: "addon_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "addons_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      amenities: {
        Row: {
          available_days: string[]
          booking_duration_minutes: number | null
          capacity: number | null
          cleanup_minutes: number | null
          closing_time: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_featured: boolean
          location: string | null
          name: string
          opening_time: string | null
          payment_methods: string[]
          price: number | null
          requires_booking: boolean
          requires_cleaning: boolean
          requires_payment: boolean
          residential_id: string
          schedule: Json
          terms: string | null
        }
        Insert: {
          available_days?: string[]
          booking_duration_minutes?: number | null
          capacity?: number | null
          cleanup_minutes?: number | null
          closing_time?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          location?: string | null
          name: string
          opening_time?: string | null
          payment_methods?: string[]
          price?: number | null
          requires_booking?: boolean
          requires_cleaning?: boolean
          requires_payment?: boolean
          residential_id: string
          schedule?: Json
          terms?: string | null
        }
        Update: {
          available_days?: string[]
          booking_duration_minutes?: number | null
          capacity?: number | null
          cleanup_minutes?: number | null
          closing_time?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          location?: string | null
          name?: string
          opening_time?: string | null
          payment_methods?: string[]
          price?: number | null
          requires_booking?: boolean
          requires_cleaning?: boolean
          requires_payment?: boolean
          residential_id?: string
          schedule?: Json
          terms?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "amenities_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      amenity_blackouts: {
        Row: {
          amenity_id: string
          created_at: string
          end_date: string
          id: string
          reason: string | null
          residential_id: string
          start_date: string
        }
        Insert: {
          amenity_id: string
          created_at?: string
          end_date: string
          id?: string
          reason?: string | null
          residential_id: string
          start_date: string
        }
        Update: {
          amenity_id?: string
          created_at?: string
          end_date?: string
          id?: string
          reason?: string | null
          residential_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "amenity_blackouts_amenity_id_fkey"
            columns: ["amenity_id"]
            isOneToOne: false
            referencedRelation: "amenities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_blackouts_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      amenity_booking_limits: {
        Row: {
          amenity_id: string
          created_at: string
          id: string
          max_count: number
          period: string
        }
        Insert: {
          amenity_id: string
          created_at?: string
          id?: string
          max_count: number
          period: string
        }
        Update: {
          amenity_id?: string
          created_at?: string
          id?: string
          max_count?: number
          period?: string
        }
        Relationships: [
          {
            foreignKeyName: "amenity_booking_limits_amenity_id_fkey"
            columns: ["amenity_id"]
            isOneToOne: false
            referencedRelation: "amenities"
            referencedColumns: ["id"]
          },
        ]
      }
      amenity_bookings: {
        Row: {
          amenity_id: string
          created_at: string
          end_time: string
          id: string
          notes: string | null
          rejection_reason: string | null
          residential_id: string
          start_time: string
          status: string
          unit_id: string | null
          user_id: string
        }
        Insert: {
          amenity_id: string
          created_at?: string
          end_time: string
          id?: string
          notes?: string | null
          rejection_reason?: string | null
          residential_id: string
          start_time: string
          status?: string
          unit_id?: string | null
          user_id: string
        }
        Update: {
          amenity_id?: string
          created_at?: string
          end_time?: string
          id?: string
          notes?: string | null
          rejection_reason?: string | null
          residential_id?: string
          start_time?: string
          status?: string
          unit_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "amenity_bookings_amenity_id_fkey"
            columns: ["amenity_id"]
            isOneToOne: false
            referencedRelation: "amenities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_bookings_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_bookings_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_bookings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      amenity_images: {
        Row: {
          amenity_id: string
          created_at: string
          id: string
          is_primary: boolean
          residential_id: string
          sort_order: number
          storage_path: string
        }
        Insert: {
          amenity_id: string
          created_at?: string
          id?: string
          is_primary?: boolean
          residential_id: string
          sort_order?: number
          storage_path: string
        }
        Update: {
          amenity_id?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          residential_id?: string
          sort_order?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "amenity_images_amenity_id_fkey"
            columns: ["amenity_id"]
            isOneToOne: false
            referencedRelation: "amenities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_images_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      amenity_services: {
        Row: {
          amenity_id: string
          is_featured: boolean
          service_id: string
        }
        Insert: {
          amenity_id: string
          is_featured?: boolean
          service_id: string
        }
        Update: {
          amenity_id?: string
          is_featured?: boolean
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "amenity_services_amenity_id_fkey"
            columns: ["amenity_id"]
            isOneToOne: false
            referencedRelation: "amenities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amenity_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_reads: {
        Row: {
          announcement_id: string
          read_at: string
          user_id: string
        }
        Insert: {
          announcement_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          category: string | null
          content: string | null
          created_at: string
          created_by: string | null
          id: string
          publish_at: string | null
          residential_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          audience?: string
          category?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          publish_at?: string | null
          residential_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          category?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          publish_at?: string | null
          residential_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "announcements_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          id: string
          maintenance_enabled: boolean
          maintenance_message: string | null
          maintenance_title: string | null
          singleton: boolean
          updated_at: string
        }
        Insert: {
          id?: string
          maintenance_enabled?: boolean
          maintenance_message?: string | null
          maintenance_title?: string | null
          singleton?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          maintenance_enabled?: boolean
          maintenance_message?: string | null
          maintenance_title?: string | null
          singleton?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      app_versions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_forced: boolean
          message: string | null
          platform: string
          store_url: string
          title: string | null
          updated_at: string
          version: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_forced?: boolean
          message?: string | null
          platform: string
          store_url: string
          title?: string | null
          updated_at?: string
          version: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_forced?: boolean
          message?: string | null
          platform?: string
          store_url?: string
          title?: string | null
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          id: string
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          residential_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          residential_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          residential_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "audit_logs_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      bulletin_attachments: {
        Row: {
          bulletin_id: string
          created_at: string
          file_name: string
          file_size: number | null
          id: string
          kind: string
          residential_id: string
          sort_order: number
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          bulletin_id: string
          created_at?: string
          file_name: string
          file_size?: number | null
          id?: string
          kind: string
          residential_id: string
          sort_order?: number
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          bulletin_id?: string
          created_at?: string
          file_name?: string
          file_size?: number | null
          id?: string
          kind?: string
          residential_id?: string
          sort_order?: number
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bulletin_attachments_bulletin_id_fkey"
            columns: ["bulletin_id"]
            isOneToOne: false
            referencedRelation: "bulletins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bulletin_attachments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bulletin_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bulletins: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          notified_at: string | null
          published_at: string | null
          residential_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          notified_at?: string | null
          published_at?: string | null
          residential_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          notified_at?: string | null
          published_at?: string | null
          residential_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bulletins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bulletins_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_assignments: {
        Row: {
          amount_override: number | null
          charge_id: string
          created_at: string
          id: string
          is_active: boolean
          location_id: string | null
          residential_id: string
          scope: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          amount_override?: number | null
          charge_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          residential_id: string
          scope: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_override?: number | null
          charge_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          residential_id?: string
          scope?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_assignments_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_assignments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_assignments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_installments: {
        Row: {
          base_amount: number
          charge_id: string
          created_at: string
          due_date: string
          id: string
          late_fee_type: string
          late_fee_value: number
          notes: string | null
          paid_amount: number
          paid_at: string | null
          period: string
          residential_id: string
          status: string
          unit_id: string
          updated_at: string
        }
        Insert: {
          base_amount: number
          charge_id: string
          created_at?: string
          due_date: string
          id?: string
          late_fee_type?: string
          late_fee_value?: number
          notes?: string | null
          paid_amount?: number
          paid_at?: string | null
          period: string
          residential_id: string
          status?: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          base_amount?: number
          charge_id?: string
          created_at?: string
          due_date?: string
          id?: string
          late_fee_type?: string
          late_fee_value?: number
          notes?: string | null
          paid_amount?: number
          paid_at?: string | null
          period?: string
          residential_id?: string
          status?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_installments_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_installments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_installments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          installment_id: string
          method: string | null
          notes: string | null
          paid_on: string
          reference: string | null
          residential_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          installment_id: string
          method?: string | null
          notes?: string | null
          paid_on?: string
          reference?: string | null
          residential_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          installment_id?: string
          method?: string | null
          notes?: string | null
          paid_on?: string
          reference?: string | null
          residential_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "charge_payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "charge_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "v_charge_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_payments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      charges: {
        Row: {
          amount: number
          created_at: string
          description: string | null
          due_day: number
          ends_on: string | null
          generation_day: number
          id: string
          is_active: boolean
          late_fee_type: string
          late_fee_value: number
          name: string
          residential_id: string
          starts_on: string
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          description?: string | null
          due_day?: number
          ends_on?: string | null
          generation_day?: number
          id?: string
          is_active?: boolean
          late_fee_type?: string
          late_fee_value?: number
          name: string
          residential_id: string
          starts_on?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string | null
          due_day?: number
          ends_on?: string | null
          generation_day?: number
          id?: string
          is_active?: boolean
          late_fee_type?: string
          late_fee_value?: number
          name?: string
          residential_id?: string
          starts_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      device_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      incident_attachments: {
        Row: {
          created_at: string
          id: string
          incident_id: string
          residential_id: string
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          incident_id: string
          residential_id: string
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          incident_id?: string
          residential_id?: string
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incident_attachments_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incident_attachments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incident_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      incident_type_roles: {
        Row: {
          incident_type_id: string
          role: string
        }
        Insert: {
          incident_type_id: string
          role: string
        }
        Update: {
          incident_type_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "incident_type_roles_incident_type_id_fkey"
            columns: ["incident_type_id"]
            isOneToOne: false
            referencedRelation: "incident_types"
            referencedColumns: ["id"]
          },
        ]
      }
      incident_types: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incident_types_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          assigned_to: string | null
          created_at: string
          description: string | null
          id: string
          incident_type_id: string | null
          location: string | null
          priority: string
          reported_by: string | null
          residential_id: string
          resolved_at: string | null
          status: string
          title: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          description?: string | null
          id?: string
          incident_type_id?: string | null
          location?: string | null
          priority?: string
          reported_by?: string | null
          residential_id: string
          resolved_at?: string | null
          status?: string
          title: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          description?: string | null
          id?: string
          incident_type_id?: string | null
          location?: string | null
          priority?: string
          reported_by?: string | null
          residential_id?: string
          resolved_at?: string | null
          status?: string
          title?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incidents_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "incidents_incident_type_id_fkey"
            columns: ["incident_type_id"]
            isOneToOne: false
            referencedRelation: "incident_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "incidents_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      location_types: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          level: number
          name: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          level?: number
          name: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          level?: number
          name?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_types_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          residential_id: string
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          residential_id: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          residential_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locations_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      locations_backup: {
        Row: {
          block_or_building: string | null
          created_at: string | null
          id: string | null
          is_active: boolean | null
          residential_id: string | null
          street_or_floor: string | null
          updated_at: string | null
        }
        Insert: {
          block_or_building?: string | null
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          residential_id?: string | null
          street_or_floor?: string | null
          updated_at?: string | null
        }
        Update: {
          block_or_building?: string | null
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          residential_id?: string | null
          street_or_floor?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_plans: {
        Row: {
          base_price: number
          created_at: string
          id: string
          is_active: boolean
          min_monthly_price: number
          name: string
          price: number | null
          price_anchor_plan_id: string | null
          price_per_unit: number
          price_per_unit_offset: number | null
        }
        Insert: {
          base_price?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_monthly_price?: number
          name: string
          price?: number | null
          price_anchor_plan_id?: string | null
          price_per_unit?: number
          price_per_unit_offset?: number | null
        }
        Update: {
          base_price?: number
          created_at?: string
          id?: string
          is_active?: boolean
          min_monthly_price?: number
          name?: string
          price?: number | null
          price_anchor_plan_id?: string | null
          price_per_unit?: number
          price_per_unit_offset?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_plans_price_anchor_plan_id_fkey"
            columns: ["price_anchor_plan_id"]
            isOneToOne: false
            referencedRelation: "platform_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          deletion_scheduled_for: string | null
          email: string | null
          first_name: string | null
          guard_residential_id: string | null
          last_name: string | null
          phone: string | null
          user_id: string
          username: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deletion_scheduled_for?: string | null
          email?: string | null
          first_name?: string | null
          guard_residential_id?: string | null
          last_name?: string | null
          phone?: string | null
          user_id: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deletion_scheduled_for?: string | null
          email?: string | null
          first_name?: string | null
          guard_residential_id?: string | null
          last_name?: string | null
          phone?: string | null
          user_id?: string
          username?: string | null
        }
        Relationships: []
      }
      providers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          kind: string
          logo_url: string | null
          name: string
          residential_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          logo_url?: string | null
          name: string
          residential_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          logo_url?: string | null
          name?: string
          residential_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "providers_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      push_campaigns: {
        Row: {
          audience: string
          body: string
          created_at: string
          created_by: string | null
          failed: number
          id: string
          recipients: number
          residential_ids: string[]
          sent: number
          title: string
        }
        Insert: {
          audience: string
          body: string
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          recipients?: number
          residential_ids?: string[]
          sent?: number
          title: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          recipients?: number
          residential_ids?: string[]
          sent?: number
          title?: string
        }
        Relationships: []
      }
      residential_billing_settings: {
        Row: {
          late_fee_recurrence: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          late_fee_recurrence?: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          late_fee_recurrence?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "residential_billing_settings_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: true
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      residential_users: {
        Row: {
          is_active: boolean
          created_at: string
          residential_id: string
          role: string
          user_id: string
        }
        Insert: {
          is_active?: boolean
          created_at?: string
          residential_id: string
          role: string
          user_id: string
        }
        Update: {
          is_active?: boolean
          created_at?: string
          residential_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "residential_users_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "residential_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      residential_price_history: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          price_note: string | null
          price_per_unit_override: number | null
          residential_id: string
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          price_note?: string | null
          price_per_unit_override?: number | null
          residential_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          price_note?: string | null
          price_per_unit_override?: number | null
          residential_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "residential_price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "residential_price_history_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      residentials: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          location_lat: number | null
          location_lng: number | null
          name: string
          owner_user_id: string | null
          plan_id: string | null
          plan_type: string | null
          price_note: string | null
          price_per_unit_override: number | null
          deactivation_reason: string | null
          country_code: string
          billing_interval_months: number
          is_billable: boolean
          timezone: string
          trial_ends_at: string
          unit_limit: number | null
        }
        Insert: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          location_lat?: number | null
          location_lng?: number | null
          name: string
          owner_user_id?: string | null
          plan_id?: string | null
          plan_type?: string | null
          price_note?: string | null
          price_per_unit_override?: number | null
          deactivation_reason?: string | null
          country_code?: string
          billing_interval_months?: number
          is_billable?: boolean
          timezone?: string
          trial_ends_at?: string
          unit_limit?: number | null
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          location_lat?: number | null
          location_lng?: number | null
          name?: string
          owner_user_id?: string | null
          plan_id?: string | null
          plan_type?: string | null
          price_note?: string | null
          price_per_unit_override?: number | null
          deactivation_reason?: string | null
          country_code?: string
          billing_interval_months?: number
          is_billable?: boolean
          timezone?: string
          trial_ends_at?: string
          unit_limit?: number | null
          code?: string
        }
        Relationships: [
          {
            foreignKeyName: "residentials_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "residentials_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "platform_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          name: string
          residential_id: string | null
        }
        Insert: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          residential_id?: string | null
        }
        Update: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          residential_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "services_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_addons: {
        Row: {
          addon_item_id: string
          created_at: string
          id: string
          unit_id: string
        }
        Insert: {
          addon_item_id: string
          created_at?: string
          id?: string
          unit_id: string
        }
        Update: {
          addon_item_id?: string
          created_at?: string
          id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_addons_addon_item_id_fkey"
            columns: ["addon_item_id"]
            isOneToOne: false
            referencedRelation: "addon_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_addons_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          code: string
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          id: string
          phone: string | null
          residential_id: string
          status: string
          unit_id: string
          unit_resident_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          email: string
          expires_at?: string
          id?: string
          phone?: string | null
          residential_id: string
          status?: string
          unit_id: string
          unit_resident_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          id?: string
          phone?: string | null
          residential_id?: string
          status?: string
          unit_id?: string
          unit_resident_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unit_invitations_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "unit_invitations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "unit_invitations_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_invitations_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_invitations_unit_resident_id_fkey"
            columns: ["unit_resident_id"]
            isOneToOne: false
            referencedRelation: "unit_residents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_invitations_unit_resident_id_fkey"
            columns: ["unit_resident_id"]
            isOneToOne: false
            referencedRelation: "unit_residents_with_status"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_members: {
        Row: {
          created_at: string
          residential_id: string
          unit_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          residential_id: string
          unit_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          residential_id?: string
          unit_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_members_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_members_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      unit_rental_payments: {
        Row: {
          amount: number
          created_at: string
          due_date: string
          id: string
          notes: string | null
          paid_at: string | null
          proof_url: string | null
          rental_id: string
          residential_id: string
          status: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          due_date: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          proof_url?: string | null
          rental_id: string
          residential_id: string
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          due_date?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          proof_url?: string | null
          rental_id?: string
          residential_id?: string
          status?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unit_rental_payments_rental_id_fkey"
            columns: ["rental_id"]
            isOneToOne: false
            referencedRelation: "unit_rentals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_rental_payments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_rental_payments_validated_by_fkey"
            columns: ["validated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      unit_rentals: {
        Row: {
          created_at: string
          end_date: string | null
          id: string
          notes: string | null
          price: number | null
          rental_type: string
          residential_id: string
          start_date: string
          status: string
          tenant_email: string | null
          tenant_name: string
          tenant_phone: string | null
          unit_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          end_date?: string | null
          id?: string
          notes?: string | null
          price?: number | null
          rental_type?: string
          residential_id: string
          start_date: string
          status?: string
          tenant_email?: string | null
          tenant_name: string
          tenant_phone?: string | null
          unit_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          id?: string
          notes?: string | null
          price?: number | null
          rental_type?: string
          residential_id?: string
          start_date?: string
          status?: string
          tenant_email?: string | null
          tenant_name?: string
          tenant_phone?: string | null
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_rentals_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_rentals_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_residents: {
        Row: {
          created_at: string
          email: string
          first_name: string
          full_name: string | null
          id: string
          is_active: boolean
          last_name: string | null
          phone: string | null
          residential_id: string
          unit_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          first_name: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          phone?: string | null
          residential_id: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          first_name?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          phone?: string | null
          residential_id?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_residents_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_residents_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_types: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          residential_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          residential_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          residential_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_types_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          location_id: string | null
          name: string
          owner_user_id: string | null
          price: number | null
          residential_id: string
          unit_type_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          name: string
          owner_user_id?: string | null
          price?: number | null
          residential_id: string
          unit_type_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          name?: string
          owner_user_id?: string | null
          price?: number | null
          residential_id?: string
          unit_type_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "units_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "units_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "units_unit_type_id_fkey"
            columns: ["unit_type_id"]
            isOneToOne: false
            referencedRelation: "unit_types"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          brand: string | null
          color: string | null
          created_at: string
          id: string
          is_active: boolean
          model: string | null
          plate: string
          resident_id: string | null
          residential_id: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          brand?: string | null
          color?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          model?: string | null
          plate: string
          resident_id?: string | null
          residential_id: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          brand?: string | null
          color?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          model?: string | null
          plate?: string
          resident_id?: string | null
          residential_id?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_resident_id_fkey"
            columns: ["resident_id"]
            isOneToOne: false
            referencedRelation: "unit_residents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_resident_id_fkey"
            columns: ["resident_id"]
            isOneToOne: false
            referencedRelation: "unit_residents_with_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      visitors: {
        Row: {
          access_code: string | null
          created_at: string
          has_vehicle: boolean
          id: string
          id_photo_path: string | null
          invited_by: string | null
          name: string | null
          notes: string | null
          notify_on_arrival: boolean
          phone: string | null
          plate: string | null
          provider_kind: string | null
          recurrence: string | null
          recurrence_days: string[] | null
          registered_at: string | null
          registration_channel: string | null
          residential_id: string
          schedule_blocks: Json | null
          schedule_end: string | null
          schedule_start: string | null
          schedule_type: string
          status: string
          unit_id: string | null
          updated_at: string
          valid_from: string
          valid_until: string
          visit_type: string
          visitor_role: string | null
        }
        Insert: {
          access_code?: string | null
          created_at?: string
          has_vehicle?: boolean
          id?: string
          id_photo_path?: string | null
          invited_by?: string | null
          name?: string | null
          notes?: string | null
          notify_on_arrival?: boolean
          phone?: string | null
          plate?: string | null
          provider_kind?: string | null
          recurrence?: string | null
          recurrence_days?: string[] | null
          registered_at?: string | null
          registration_channel?: string | null
          residential_id: string
          schedule_blocks?: Json | null
          schedule_end?: string | null
          schedule_start?: string | null
          schedule_type?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
          valid_from?: string
          valid_until: string
          visit_type?: string
          visitor_role?: string | null
        }
        Update: {
          access_code?: string | null
          created_at?: string
          has_vehicle?: boolean
          id?: string
          id_photo_path?: string | null
          invited_by?: string | null
          name?: string | null
          notes?: string | null
          notify_on_arrival?: boolean
          phone?: string | null
          plate?: string | null
          provider_kind?: string | null
          recurrence?: string | null
          recurrence_days?: string[] | null
          registered_at?: string | null
          registration_channel?: string | null
          residential_id?: string
          schedule_blocks?: Json | null
          schedule_end?: string | null
          schedule_start?: string | null
          schedule_type?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
          valid_from?: string
          valid_until?: string
          visit_type?: string
          visitor_role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visitors_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "visitors_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visitors_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      location_hierarchy: {
        Row: {
          id: string | null
          is_active: boolean | null
          level: number | null
          name: string | null
          parent_id: string | null
          path: string | null
          residential_id: string | null
          type: string | null
        }
        Relationships: []
      }
      unit_residents_with_status: {
        Row: {
          created_at: string | null
          email: string | null
          first_name: string | null
          full_name: string | null
          id: string | null
          is_active: boolean | null
          last_name: string | null
          phone: string | null
          residential_id: string | null
          status: string | null
          unit_id: string | null
          units: Json | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unit_residents_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_residents_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      v_charge_installments: {
        Row: {
          balance: number | null
          base_amount: number | null
          charge_id: string | null
          charge_name: string | null
          created_at: string | null
          days_overdue: number | null
          due_date: string | null
          id: string | null
          is_overdue: boolean | null
          late_fee: number | null
          late_fee_type: string | null
          late_fee_value: number | null
          notes: string | null
          paid_amount: number | null
          paid_at: string | null
          period: string | null
          residential_id: string | null
          status: string | null
          total_due: number | null
          unit_id: string | null
          unit_location_id: string | null
          unit_name: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "charge_installments_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_installments_residential_id_fkey"
            columns: ["residential_id"]
            isOneToOne: false
            referencedRelation: "residentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_installments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "units_location_id_fkey"
            columns: ["unit_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _generate_installments: {
        Args: {
          _charge_id: string
          _only_due_today: boolean
          _period: string
          _residential_id: string
        }
        Returns: number
      }
      accept_unit_invitation: {
        Args: { _code: string }
        Returns: {
          created_at: string
          residential_id: string
          unit_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "unit_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      billing_delinquent_units: {
        Args: { _residential_id: string }
        Returns: {
          charge_names: string[]
          late_fees: number
          max_days_overdue: number
          oldest_due_date: string
          overdue_balance: number
          overdue_count: number
          unit_id: string
          unit_location_id: string
          unit_name: string
        }[]
      }
      billing_summary: {
        Args: { _period?: string; _residential_id: string }
        Returns: Json
      }
      cancel_account_deletion: { Args: never; Returns: undefined }
      charge_late_fee: {
        Args: {
          _as_of: string
          _base: number
          _due_date: string
          _fee_type: string
          _fee_value: number
          _recurrence: string
        }
        Returns: number
      }
      charge_unit_counts: {
        Args: { _residential_id: string }
        Returns: {
          charge_id: string
          unit_count: number
        }[]
      }
      check_email_login_status: { Args: { _email: string }; Returns: string }
      create_fastlane_visit: {
        Args: {
          _arrival_time?: string
          _name?: string
          _notes?: string
          _phone?: string
          _residential_id: string
          _tz_offset_minutes?: number
          _unit_id: string
          _visit_date: string
        }
        Returns: {
          access_code: string | null
          created_at: string
          has_vehicle: boolean
          id: string
          id_photo_path: string | null
          invited_by: string | null
          name: string | null
          notes: string | null
          notify_on_arrival: boolean
          phone: string | null
          plate: string | null
          provider_kind: string | null
          recurrence: string | null
          recurrence_days: string[] | null
          registered_at: string | null
          registration_channel: string | null
          residential_id: string
          schedule_blocks: Json | null
          schedule_end: string | null
          schedule_start: string | null
          schedule_type: string
          status: string
          unit_id: string | null
          updated_at: string
          valid_from: string
          valid_until: string
          visit_type: string
          visitor_role: string | null
        }
        SetofOptions: {
          from: "*"
          to: "visitors"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_unit_invitation: {
        Args: {
          _email: string
          _phone?: string
          _unit_id: string
          _unit_resident_id?: string
        }
        Returns: {
          accepted_at: string | null
          accepted_by: string | null
          code: string
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          id: string
          phone: string | null
          residential_id: string
          status: string
          unit_id: string
          unit_resident_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "unit_invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expire_stale_visits_and_bookings: { Args: never; Returns: undefined }
      find_profile_id_by_email: { Args: { _email: string }; Returns: string }
      set_member_active: {
        Args: { _active: boolean; _residential_id: string; _user_id: string }
        Returns: undefined
      }
      update_member_profile: {
        Args: {
          _first_name: string
          _last_name: string
          _phone: string
          _residential_id: string
          _user_id: string
        }
        Returns: undefined
      }
      revoke_user_sessions: { Args: { _user_id: string }; Returns: undefined }
      set_platform_admin_name: {
        Args: { _first_name: string; _last_name: string; _user_id: string }
        Returns: undefined
      }
      set_member_name: {
        Args: { _first_name: string; _last_name: string; _residential_id: string; _user_id: string }
        Returns: undefined
      }
      generate_charge_installments: {
        Args: { _charge_id?: string; _period?: string; _residential_id: string }
        Returns: number
      }
      get_app_status: {
        Args: { p_platform: string; p_version: string }
        Returns: Json
      }
      invoke_process_account_deletions: { Args: never; Returns: undefined }
      is_platform_admin: { Args: never; Returns: boolean }
      is_residential_admin: {
        Args: { _residential_id: string }
        Returns: boolean
      }
      is_residential_member: {
        Args: { _residential_id: string }
        Returns: boolean
      }
      is_residential_owner: {
        Args: { _residential_id: string }
        Returns: boolean
      }
      is_residential_security: {
        Args: { _residential_id: string }
        Returns: boolean
      }
      is_residential_true_owner: {
        Args: { _residential_id: string }
        Returns: boolean
      }
      recompute_installment: {
        Args: { _installment_id: string }
        Returns: undefined
      }
      remove_unit_resident: { Args: { _id: string }; Returns: boolean }
      request_account_deletion: { Args: never; Returns: string }
      set_unit_owner: { Args: { _id: string; _is_owner: boolean }; Returns: undefined }
      set_unit_resident_active: { Args: { _id: string; _active: boolean }; Returns: boolean }
      update_unit_resident: {
        Args: {
          _id: string
          _first_name: string
          _last_name: string
          _email: string
          _phone: string
          _unit_id: string
        }
        Returns: Database["public"]["Tables"]["unit_residents"]["Row"]
      }
      resolve_charge_units: {
        Args: { _charge_id: string }
        Returns: {
          amount: number
          assignment_id: string
          unit_id: string
        }[]
      }
      revoke_unit_invitation: { Args: { _id: string }; Returns: undefined }
      run_scheduled_charge_generation: { Args: never; Returns: undefined }
      set_installment_cancelled: {
        Args: { _cancelled: boolean; _installment_id: string }
        Returns: undefined
      }
      unit_applicable_charges: {
        Args: { _unit_id: string }
        Returns: {
          amount: number
          charge_id: string
          charge_name: string
          is_active: boolean
        }[]
      }
      unit_resident_status: {
        Args: { _email: string; _unit_id: string; _unit_resident_id: string }
        Returns: string
      }
      validate_unit_invitation: {
        Args: { _code: string }
        Returns: {
          email: string
          full_name: string
          phone: string
          residential_name: string
          unit_name: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

