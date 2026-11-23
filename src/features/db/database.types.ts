
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "classes": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"name": string,"subject": string,"term": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"name": string,"subject"?: string,"term"?: string | null,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"subject"?: string,"term"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "classes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"detection_events": {
                  Row: {
                    "confidence": number | null,"created_at": string,"end_ms": number,"id": string,"model_version": string | null,"session_id": string,"start_ms": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confidence"?: number | null,"created_at"?: string,"end_ms": number,"id"?: string,"model_version"?: string | null,"session_id": string,"start_ms": number,"user_id": string
                  }
                  Update: {
                    "confidence"?: number | null,"created_at"?: string,"end_ms"?: number,"id"?: string,"model_version"?: string | null,"session_id"?: string,"start_ms"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "detection_events_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "lecture_sessions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "detection_events_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lecture_notes": {
                  Row: {
                    "content": string,"created_at": string,"model_version": string | null,"session_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content"?: string,"created_at"?: string,"model_version"?: string | null,"session_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"model_version"?: string | null,"session_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lecture_notes_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "lecture_sessions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "lecture_notes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lecture_sessions": {
                  Row: {
                    "class_id": string,"consent_ack_at": string,"created_at": string,"duration_ms": number | null,"ended_at": string | null,"id": string,"started_at": string,"status": string,"title": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "class_id": string,"consent_ack_at": string,"created_at"?: string,"duration_ms"?: number | null,"ended_at"?: string | null,"id"?: string,"started_at"?: string,"status"?: string,"title"?: string | null,"user_id": string
                  }
                  Update: {
                    "class_id"?: string,"consent_ack_at"?: string,"created_at"?: string,"duration_ms"?: number | null,"ended_at"?: string | null,"id"?: string,"started_at"?: string,"status"?: string,"title"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lecture_sessions_class_id_user_id_fkey"
      columns: ["class_id","user_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "lecture_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"templates": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"json_schema": NonNullable<Json>,"key": string,"kind": string,"subject": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"json_schema": NonNullable<Json>,"key": string,"kind": string,"subject": string,"version": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"json_schema"?: NonNullable<Json>,"key"?: string,"kind"?: string,"subject"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"usage_ledger": {
                  Row: {
                    "audio_seconds": number | null,"cost_usd": number,"created_at": string,"id": number,"input_tokens": number | null,"model_version": string | null,"output_tokens": number | null,"session_id": string | null,"stage": string,"usage_month": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_seconds"?: number | null,"cost_usd"?: number,"created_at"?: string,"id"?: never,"input_tokens"?: number | null,"model_version"?: string | null,"output_tokens"?: number | null,"session_id"?: string | null,"stage": string,"usage_month": string,"user_id": string
                  }
                  Update: {
                    "audio_seconds"?: number | null,"cost_usd"?: number,"created_at"?: string,"id"?: never,"input_tokens"?: number | null,"model_version"?: string | null,"output_tokens"?: number | null,"session_id"?: string | null,"stage"?: string,"usage_month"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "usage_ledger_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "lecture_sessions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "usage_ledger_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"visuals": {
                  Row: {
                    "confidence": number,"created_at": string,"current_rev": number,"detection_event_id": string | null,"id": string,"is_favorite": boolean,"mode": string,"model_version": string | null,"payload": NonNullable<Json>,"session_id": string,"source_end_ms": number,"source_start_ms": number,"template_id": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confidence": number,"created_at"?: string,"current_rev"?: number,"detection_event_id"?: string | null,"id"?: string,"is_favorite"?: boolean,"mode": string,"model_version"?: string | null,"payload": NonNullable<Json>,"session_id": string,"source_end_ms": number,"source_start_ms": number,"template_id": string,"title": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "confidence"?: number,"created_at"?: string,"current_rev"?: number,"detection_event_id"?: string | null,"id"?: string,"is_favorite"?: boolean,"mode"?: string,"model_version"?: string | null,"payload"?: NonNullable<Json>,"session_id"?: string,"source_end_ms"?: number,"source_start_ms"?: number,"template_id"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "visuals_detection_event_id_session_id_fkey"
      columns: ["detection_event_id","session_id"]
isOneToOne: false
      referencedRelation: "detection_events"
      referencedColumns: ["id","session_id"]
    },{
      foreignKeyName: "visuals_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "lecture_sessions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "visuals_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visuals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "monthly_usage": {
                  Row: {
                    "audio_seconds": number | null,"cost_usd": number | null,"usage_month": string,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "usage_ledger_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "can_start_session":
{ Args: { "uid": string }; Returns: boolean
                           },
"my_free_tier_usage":
{ Args: Record<PropertyKey, never>; Returns: {
              "limit_seconds": number,"used_seconds": number
            }[]
                           },
"usage_month_of":
{ Args: { "ts": string }; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
