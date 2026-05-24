-- ============================================================
-- NexTalk — New Features Migration
-- Run this in your Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- 1. ALTER messages table (add reply, unsend, delete, view-once)
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS unsent_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_for_ids uuid[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_view_once boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS view_once_viewed_at timestamptz;

-- 2. GROUPS table
CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text DEFAULT '',
  icon_url text,
  created_by uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  max_members int DEFAULT 256
);

-- 3. GROUP_MEMBERS table
CREATE TABLE IF NOT EXISTS group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  joined_at timestamptz DEFAULT now(),
  is_banned boolean DEFAULT false,
  is_muted boolean DEFAULT false,
  muted_until timestamptz,
  restricted_media boolean DEFAULT false,
  UNIQUE(group_id, user_id)
);

-- 4. GROUP_MESSAGES table
CREATE TABLE IF NOT EXISTS group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  content text,
  media_url text,
  media_type text CHECK (media_type IN ('image','audio','video')),
  media_duration_seconds numeric,
  reply_to_id uuid REFERENCES group_messages(id) ON DELETE SET NULL,
  is_system boolean DEFAULT false,
  mentions uuid[] DEFAULT '{}',
  unsent_at timestamptz,
  deleted_for_ids uuid[] DEFAULT '{}',
  is_view_once boolean DEFAULT false,
  view_once_viewed_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- 5. CALL_HISTORY table
CREATE TABLE IF NOT EXISTS call_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  callee_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  group_id uuid REFERENCES groups(id) ON DELETE SET NULL,
  call_type text NOT NULL DEFAULT 'voice' CHECK (call_type IN ('voice','video')),
  status text NOT NULL DEFAULT 'missed' CHECK (status IN ('missed','completed','declined','busy')),
  started_at timestamptz DEFAULT now(),
  ended_at timestamptz,
  duration_seconds int DEFAULT 0
);

-- 6. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_group ON group_messages(group_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_created ON group_messages(group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_history_caller ON call_history(caller_id);
CREATE INDEX IF NOT EXISTS idx_call_history_callee ON call_history(callee_id);

-- 7. Row Level Security
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_history ENABLE ROW LEVEL SECURITY;

-- Groups: members can read, owner can update/delete
CREATE POLICY "group_members_can_read_groups" ON groups
  FOR SELECT USING (
    id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND NOT is_banned)
  );
CREATE POLICY "anyone_can_create_group" ON groups
  FOR INSERT WITH CHECK (created_by = auth.uid());
CREATE POLICY "owner_admin_can_update_group" ON groups
  FOR UPDATE USING (
    id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))
  );
CREATE POLICY "owner_can_delete_group" ON groups
  FOR DELETE USING (created_by = auth.uid());

-- Group members: members can read, owner/admin can insert/delete
CREATE POLICY "members_can_read_group_members" ON group_members
  FOR SELECT USING (
    group_id IN (SELECT group_id FROM group_members gm2 WHERE gm2.user_id = auth.uid())
  );
CREATE POLICY "owner_admin_can_insert_members" ON group_members
  FOR INSERT WITH CHECK (
    group_id IN (
      SELECT group_id FROM group_members WHERE user_id = auth.uid() AND role IN ('owner','admin')
    ) OR user_id = auth.uid()
  );
CREATE POLICY "owner_admin_can_update_members" ON group_members
  FOR UPDATE USING (
    group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))
    OR user_id = auth.uid()
  );
CREATE POLICY "owner_admin_or_self_can_delete_member" ON group_members
  FOR DELETE USING (
    user_id = auth.uid() OR
    group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))
  );

-- Group messages: members can read/insert, sender can update own
CREATE POLICY "members_can_read_group_messages" ON group_messages
  FOR SELECT USING (
    group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND NOT is_banned)
  );
CREATE POLICY "members_can_send_group_messages" ON group_messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid() AND
    group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND NOT is_banned AND NOT is_muted)
  );
CREATE POLICY "sender_or_admin_can_update_message" ON group_messages
  FOR UPDATE USING (
    sender_id = auth.uid() OR
    group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))
  );

-- Call history
CREATE POLICY "user_can_read_own_calls" ON call_history
  FOR SELECT USING (caller_id = auth.uid() OR callee_id = auth.uid());
CREATE POLICY "user_can_insert_call" ON call_history
  FOR INSERT WITH CHECK (caller_id = auth.uid());
CREATE POLICY "user_can_update_own_call" ON call_history
  FOR UPDATE USING (caller_id = auth.uid() OR callee_id = auth.uid());
