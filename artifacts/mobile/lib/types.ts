export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  status: string;
  last_seen: string;
}

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string | null;
  created_at: string;
  media_url?: string | null;
  media_type?: "image" | "audio" | null;
  media_duration_seconds?: number | null;
  read: boolean;
  reply_to_id?: string | null;
  reply_to?: Message | null;
  unsent_at?: string | null;
  deleted_for_ids?: string[];
  is_view_once?: boolean;
  view_once_viewed_at?: string | null;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: string;
  requester?: Profile;
  addressee?: Profile;
}

export interface ChatPreview {
  friend: Profile;
  lastMessage: Message | null;
  unreadCount: number;
  friendshipId: string;
}

// ─── Groups ──────────────────────────────────────────────
export interface Group {
  id: string;
  name: string;
  description: string;
  icon_url: string | null;
  created_by: string;
  created_at: string;
  max_members: number;
}

export type GroupRole = "owner" | "admin" | "member";

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
  is_banned: boolean;
  is_muted: boolean;
  muted_until: string | null;
  restricted_media: boolean;
  profile?: Profile;
}

export interface GroupMessage {
  id: string;
  group_id: string;
  sender_id: string | null;
  content: string | null;
  media_url?: string | null;
  media_type?: "image" | "audio" | "video" | null;
  media_duration_seconds?: number | null;
  reply_to_id?: string | null;
  reply_to?: GroupMessage | null;
  is_system: boolean;
  mentions?: string[];
  unsent_at?: string | null;
  deleted_for_ids?: string[];
  is_view_once?: boolean;
  view_once_viewed_at?: string | null;
  created_at: string;
  sender?: Profile;
}

export interface GroupPreview {
  group: Group;
  lastMessage: GroupMessage | null;
  unreadCount: number;
  memberCount: number;
  myRole: GroupRole;
}

// ─── Calls ───────────────────────────────────────────────
export interface CallHistoryEntry {
  id: string;
  caller_id: string;
  callee_id: string | null;
  group_id: string | null;
  call_type: "voice" | "video";
  status: "missed" | "completed" | "declined" | "busy";
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  caller?: Profile;
  callee?: Profile;
}
