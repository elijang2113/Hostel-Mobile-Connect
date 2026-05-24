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
