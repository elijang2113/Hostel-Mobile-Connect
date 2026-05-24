import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import {
  banMember,
  fetchGroupMembers,
  kickMember,
  leaveGroup,
  muteMember,
  setMemberRole,
  updateGroupSettings,
} from "@/lib/groups";
import { uploadMedia } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import type { Group, GroupMember, GroupRole } from "@/lib/types";

export default function GroupInfoScreen() {
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [myRole, setMyRole] = useState<GroupRole>("member");
  const [loading, setLoading] = useState(true);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [saving, setSaving] = useState(false);

  const isAdmin = myRole === "owner" || myRole === "admin";

  useEffect(() => {
    if (!groupId || !user) return;
    (async () => {
      const [{ data: g }, mems] = await Promise.all([
        supabase.from("groups").select("*").eq("id", groupId).single(),
        fetchGroupMembers(groupId),
      ]);
      if (g) {
        setGroup(g as Group);
        setEditName(g.name);
        setEditDesc(g.description ?? "");
      }
      setMembers(mems);
      const me = mems.find((m) => m.user_id === user.id);
      setMyRole(me?.role ?? "member");
      setLoading(false);
    })();
  }, [groupId, user]);

  const handleSave = async () => {
    if (!groupId) return;
    setSaving(true);
    await updateGroupSettings(groupId, { name: editName, description: editDesc });
    setGroup((g) => g ? { ...g, name: editName, description: editDesc } : g);
    setSaving(false);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const pickIcon = async () => {
    if (!user || !groupId) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    const url = await uploadMedia(user.id, result.assets[0].uri, "avatar", "image/jpeg");
    await updateGroupSettings(groupId, { icon_url: url });
    setGroup((g) => g ? { ...g, icon_url: url } : g);
  };

  const handleMemberAction = (member: GroupMember) => {
    if (!isAdmin || member.user_id === user?.id) return;
    const options: any[] = [];
    if (member.role === "member") {
      options.push({ text: "Promote to Admin", onPress: () => doPromote(member) });
    } else if (member.role === "admin" && myRole === "owner") {
      options.push({ text: "Demote to Member", onPress: () => doDemote(member) });
    }
    if (myRole === "owner" && member.role !== "owner") {
      options.push({ text: "Transfer Ownership", style: "destructive", onPress: () => doTransfer(member) });
    }
    options.push({ text: "Mute 1 hour", onPress: () => doMute(member, 60) });
    options.push({ text: "Kick", style: "destructive", onPress: () => doKick(member) });
    options.push({ text: "Ban", style: "destructive", onPress: () => doBan(member) });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert(member.profile?.display_name ?? "Member", "Admin action", options);
  };

  const doPromote = async (m: GroupMember) => { await setMemberRole(m.group_id, m.user_id, "admin"); reload(); };
  const doDemote = async (m: GroupMember) => { await setMemberRole(m.group_id, m.user_id, "member"); reload(); };
  const doTransfer = async (m: GroupMember) => {
    if (!user) return;
    await setMemberRole(m.group_id, user.id, "admin");
    await setMemberRole(m.group_id, m.user_id, "owner");
    setMyRole("admin");
    reload();
  };
  const doMute = async (m: GroupMember, mins: number) => { await muteMember(m.group_id, m.user_id, mins); reload(); };
  const doKick = async (m: GroupMember) => { await kickMember(m.group_id, m.user_id); reload(); };
  const doBan = async (m: GroupMember) => { await banMember(m.group_id, m.user_id); reload(); };
  const reload = async () => {
    if (!groupId) return;
    const mems = await fetchGroupMembers(groupId);
    setMembers(mems);
  };

  const handleLeave = () => {
    Alert.alert("Leave Group?", "You will no longer receive messages from this group.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          if (!user || !groupId) return;
          const others = members.filter((m) => m.user_id !== user.id && m.role !== "banned");
          await leaveGroup(groupId, user.id, myRole === "owner", others[0]?.user_id);
          router.replace("/(tabs)/chats");
        },
      },
    ]);
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <View style={[styles.header, { paddingTop: topPad + 10, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>Group Info</Text>
      </View>

      <View style={styles.iconSection}>
        <TouchableOpacity onPress={isAdmin ? pickIcon : undefined} style={styles.iconWrapper}>
          <Avatar name={group?.name ?? "G"} avatarUrl={group?.icon_url ?? null} size={80} />
          {isAdmin && (
            <View style={[styles.editBadge, { backgroundColor: colors.primary }]}>
              <Feather name="camera" size={12} color="#fff" />
            </View>
          )}
        </TouchableOpacity>
        <Text style={[styles.groupName, { color: colors.foreground }]}>{group?.name}</Text>
        <Text style={[styles.memberCount, { color: colors.mutedForeground }]}>{members.length} members</Text>
      </View>

      {isAdmin && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>EDIT GROUP</Text>
          <TextInput
            value={editName}
            onChangeText={setEditName}
            placeholder="Group name"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground, backgroundColor: colors.input, borderColor: colors.border }]}
          />
          <TextInput
            value={editDesc}
            onChangeText={setEditDesc}
            placeholder="Description"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground, backgroundColor: colors.input, borderColor: colors.border }]}
          />
          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: colors.primary }]}
          >
            {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.saveBtnText}>Save Changes</Text>}
          </TouchableOpacity>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>MEMBERS</Text>
        {members.map((member) => (
          <TouchableOpacity
            key={member.id}
            onPress={() => handleMemberAction(member)}
            style={[styles.memberRow, { borderBottomColor: colors.border }]}
          >
            <Avatar name={member.profile?.display_name ?? "?"} avatarUrl={member.profile?.avatar_url ?? null} size={40} />
            <View style={styles.memberInfo}>
              <Text style={[styles.memberName, { color: colors.foreground }]}>
                {member.profile?.display_name}
                {member.user_id === user?.id && " (You)"}
              </Text>
              <Text style={[styles.memberUser, { color: colors.mutedForeground }]}>@{member.profile?.username}</Text>
            </View>
            <View style={[styles.roleBadge, {
              backgroundColor: member.role === "owner" ? "#f59e0b20" : member.role === "admin" ? colors.primary + "20" : colors.muted,
            }]}>
              <Text style={[styles.roleText, { color: member.role === "owner" ? "#f59e0b" : member.role === "admin" ? colors.primary : colors.mutedForeground }]}>
                {member.role === "owner" ? "👑 Owner" : member.role === "admin" ? "🛡 Admin" : "Member"}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        onPress={handleLeave}
        style={[styles.leaveBtn, { borderColor: colors.destructive }]}
      >
        <Feather name="log-out" size={16} color={colors.destructive} />
        <Text style={[styles.leaveBtnText, { color: colors.destructive }]}>Leave Group</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1, fontSize: 18, fontFamily: "Inter_700Bold" },
  iconSection: { alignItems: "center", paddingVertical: 24, gap: 8 },
  iconWrapper: { position: "relative" },
  editBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  groupName: { fontSize: 22, fontFamily: "Inter_700Bold" },
  memberCount: { fontSize: 14, fontFamily: "Inter_400Regular" },
  card: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    paddingTop: 12,
  },
  sectionLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8, paddingHorizontal: 14, paddingBottom: 8 },
  input: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginHorizontal: 14,
    marginBottom: 10,
  },
  saveBtn: {
    margin: 14,
    marginTop: 2,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  memberUser: { fontSize: 12, fontFamily: "Inter_400Regular" },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  leaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    margin: 16,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  leaveBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
});
