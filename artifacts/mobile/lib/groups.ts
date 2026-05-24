import { supabase } from "./supabase";
import type { Group, GroupMember, GroupMessage, GroupRole, Profile } from "./types";

// ─── Create group ─────────────────────────────────────────
export async function createGroup(
  creatorId: string,
  name: string,
  description: string,
  memberIds: string[],
): Promise<Group> {
  const { data: group, error } = await supabase
    .from("groups")
    .insert({ name, description, created_by: creatorId })
    .select()
    .single();
  if (error) throw error;

  const members = [
    { group_id: group.id, user_id: creatorId, role: "owner" },
    ...memberIds.map((id) => ({ group_id: group.id, user_id: id, role: "member" })),
  ];
  await supabase.from("group_members").insert(members);

  await supabase.from("group_messages").insert({
    group_id: group.id,
    sender_id: null,
    content: "Group created",
    is_system: true,
  });

  return group as Group;
}

// ─── Fetch groups for a user ──────────────────────────────
export async function fetchUserGroups(userId: string) {
  const { data, error } = await supabase
    .from("group_members")
    .select(`role, group_id, groups(*)`)
    .eq("user_id", userId)
    .eq("is_banned", false);
  if (error) throw error;
  return data ?? [];
}

// ─── Fetch group members ──────────────────────────────────
export async function fetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase
    .from("group_members")
    .select(`*, profile:profiles(*)`)
    .eq("group_id", groupId)
    .order("joined_at");
  if (error) throw error;
  return (data ?? []).map((m) => ({ ...m, profile: m.profile as Profile })) as GroupMember[];
}

// ─── Send group message ───────────────────────────────────
export async function sendGroupMessage(
  groupId: string,
  senderId: string,
  content: string,
  mentions: string[] = [],
  replyToId?: string,
) {
  const { data, error } = await supabase
    .from("group_messages")
    .insert({
      group_id: groupId,
      sender_id: senderId,
      content,
      mentions,
      reply_to_id: replyToId ?? null,
    })
    .select(`*, sender:profiles(*)`)
    .single();
  if (error) throw error;
  return data as GroupMessage;
}

// ─── Unsend group message ─────────────────────────────────
export async function unsendGroupMessage(messageId: string) {
  const { error } = await supabase
    .from("group_messages")
    .update({ unsent_at: new Date().toISOString(), content: null, media_url: null })
    .eq("id", messageId);
  if (error) throw error;
}

// ─── Delete group message for me ─────────────────────────
export async function deleteGroupMessageForMe(messageId: string, userId: string, currentDeletedFor: string[]) {
  const updated = Array.from(new Set([...currentDeletedFor, userId]));
  const { error } = await supabase
    .from("group_messages")
    .update({ deleted_for_ids: updated })
    .eq("id", messageId);
  if (error) throw error;
}

// ─── Admin actions ────────────────────────────────────────
export async function setMemberRole(groupId: string, userId: string, role: GroupRole) {
  const { error } = await supabase
    .from("group_members")
    .update({ role })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function kickMember(groupId: string, userId: string) {
  const { error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) throw error;
  await supabase.from("group_messages").insert({
    group_id: groupId,
    sender_id: null,
    content: "A member was removed from the group",
    is_system: true,
  });
}

export async function banMember(groupId: string, userId: string) {
  const { error } = await supabase
    .from("group_members")
    .update({ is_banned: true })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function muteMember(groupId: string, userId: string, minutes: number) {
  const until = new Date(Date.now() + minutes * 60000).toISOString();
  const { error } = await supabase
    .from("group_members")
    .update({ is_muted: true, muted_until: until })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function unmuteExpired(groupId: string, userId: string) {
  const { error } = await supabase
    .from("group_members")
    .update({ is_muted: false, muted_until: null })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function updateGroupSettings(
  groupId: string,
  updates: Partial<Pick<Group, "name" | "description" | "icon_url">>,
) {
  const { error } = await supabase.from("groups").update(updates).eq("id", groupId);
  if (error) throw error;
}

export async function leaveGroup(groupId: string, userId: string, isOwner: boolean, newOwnerId?: string) {
  if (isOwner && newOwnerId) {
    await setMemberRole(groupId, newOwnerId, "owner");
  } else if (isOwner) {
    // Delete the whole group if last member
    await supabase.from("groups").delete().eq("id", groupId);
    return;
  }
  await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  await supabase.from("group_messages").insert({
    group_id: groupId,
    sender_id: null,
    content: "A member left the group",
    is_system: true,
  });
}

export async function addMembersToGroup(groupId: string, userIds: string[]) {
  const rows = userIds.map((id) => ({ group_id: groupId, user_id: id, role: "member" }));
  const { error } = await supabase.from("group_members").insert(rows);
  if (error) throw error;
  for (const id of userIds) {
    await supabase.from("group_messages").insert({
      group_id: groupId,
      sender_id: null,
      content: "A new member joined the group",
      is_system: true,
    });
  }
}
