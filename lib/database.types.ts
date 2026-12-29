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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      match_events: {
        Row: {
          assist: string | null
          detail: string | null
          extra: number | null
          id: number
          match_id: number
          minute: number | null
          player: string | null
          team_id: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          assist?: string | null
          detail?: string | null
          extra?: number | null
          id?: number
          match_id: number
          minute?: number | null
          player?: string | null
          team_id?: number | null
          type?: string | null
        }
        Update: {
          assist?: string | null
          detail?: string | null
          extra?: number | null
          id?: number
          match_id?: number
          minute?: number | null
          player?: string | null
          team_id?: number | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_stats: {
        Row: {
          match_id: number
          stats: NonNullable<Json>
          team_id: number
        }
        ComputedFields: never
        Insert: {
          match_id: number
          stats?: NonNullable<Json>
          team_id: number
        }
        Update: {
          match_id?: number
          stats?: NonNullable<Json>
          team_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_stats_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          away_goals: number | null
          away_red: number | null
          away_team_id: number | null
          away_yellow: number | null
          espn_event_id: number | null
          home_goals: number | null
          home_red: number | null
          home_team_id: number | null
          home_yellow: number | null
          id: number
          kickoff: string | null
          round: string | null
          stats_fetched: boolean | null
          status: string | null
          updated_at: string | null
          winner_team_id: number | null
        }
        ComputedFields: never
        Insert: {
          away_goals?: number | null
          away_red?: number | null
          away_team_id?: number | null
          away_yellow?: number | null
          espn_event_id?: number | null
          home_goals?: number | null
          home_red?: number | null
          home_team_id?: number | null
          home_yellow?: number | null
          id: number
          kickoff?: string | null
          round?: string | null
          stats_fetched?: boolean | null
          status?: string | null
          updated_at?: string | null
          winner_team_id?: number | null
        }
        Update: {
          away_goals?: number | null
          away_red?: number | null
          away_team_id?: number | null
          away_yellow?: number | null
          espn_event_id?: number | null
          home_goals?: number | null
          home_red?: number | null
          home_team_id?: number | null
          home_yellow?: number | null
          id?: number
          kickoff?: string | null
          round?: string | null
          stats_fetched?: boolean | null
          status?: string | null
          updated_at?: string | null
          winner_team_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      picks: {
        Row: {
          id: number
          player_id: number
          pot: number
          team_id: number
        }
        ComputedFields: never
        Insert: {
          id?: number
          player_id: number
          pot: number
          team_id: number
        }
        Update: {
          id?: number
          player_id?: number
          pot?: number
          team_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "picks_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "picks_team_id_fkey"
            columns: ["team_id", "pot"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id", "pot"]
          },
        ]
      }
      players: {
        Row: {
          combo_signature: string | null
          created_at: string | null
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          combo_signature?: string | null
          created_at?: string | null
          id?: number
          name: string
        }
        Update: {
          combo_signature?: string | null
          created_at?: string | null
          id?: number
          name?: string
        }
        Relationships: []
      }
      standings: {
        Row: {
          breakdown: Json | null
          player_id: number
          total_points: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          breakdown?: Json | null
          player_id: number
          total_points?: number | null
          updated_at?: string | null
        }
        Update: {
          breakdown?: Json | null
          player_id?: number
          total_points?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "standings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      team_stats: {
        Row: {
          clean_sheets: number | null
          draws: number | null
          furthest_stage: string | null
          goals_against: number | null
          goals_for: number | null
          is_winner: boolean | null
          losses: number | null
          played: number | null
          points: number | null
          red_cards: number | null
          team_id: number
          updated_at: string | null
          wins: number | null
          yellow_cards: number | null
        }
        ComputedFields: never
        Insert: {
          clean_sheets?: number | null
          draws?: number | null
          furthest_stage?: string | null
          goals_against?: number | null
          goals_for?: number | null
          is_winner?: boolean | null
          losses?: number | null
          played?: number | null
          points?: number | null
          red_cards?: number | null
          team_id: number
          updated_at?: string | null
          wins?: number | null
          yellow_cards?: number | null
        }
        Update: {
          clean_sheets?: number | null
          draws?: number | null
          furthest_stage?: string | null
          goals_against?: number | null
          goals_for?: number | null
          is_winner?: boolean | null
          losses?: number | null
          played?: number | null
          points?: number | null
          red_cards?: number | null
          team_id?: number
          updated_at?: string | null
          wins?: number | null
          yellow_cards?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "team_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          code: string | null
          espn_id: number | null
          flag: string | null
          grp: string | null
          id: number
          name: string
          pot: number | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          espn_id?: number | null
          flag?: string | null
          grp?: string | null
          id: number
          name: string
          pot?: number | null
        }
        Update: {
          code?: string | null
          espn_id?: number | null
          flag?: string | null
          grp?: string | null
          id?: number
          name?: string
          pot?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
