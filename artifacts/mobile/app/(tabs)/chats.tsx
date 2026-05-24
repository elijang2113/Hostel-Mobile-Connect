import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { ChatItem } from "@/components/ChatItem";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import { fetchUserGroups } from "@/lib/groups";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import type { ChatPreview, Friendship, Group, GroupPreview, GroupRole, Message, Profile } from "@/lib/types";

type Tab = "chats" | "groups";

export default function ChatsScreen() {
  const colors = useColors();
  const { resolved: themeResolved, toggle: toggleTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  // DM state
  const [chats, setChats] = useState<ChatPreview[]>([]);
  const [pendingRequests, setPendingRequests] = useState<Friendship[]>([]);
  const [loadingDMs, setLoadingDMs] = useState(true);

  // Group state
  const [groups, setGroups] = useState<GroupPreview[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);

  // UI state
  const [activeTab, setActiveTab] = useState<Tab>("chats");
  const [search, setSearch] = useState("");
  const [addFriendModal, setAddFriendModal] = useState(false);
  const [searchUsername, setSearchUsername] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [sendingRequest, setSendingRequest] = useState<string | null>(null);

  const onlineIdsRef = useRef<Set<string>>(new Set());
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());

  // ─── Load DMs ─────────────────────────────────────────────
  const loadChats = useCallback(async () => {
    if (!user) return;
    try {
      const { data: friendships } = await supabase
        .from("friendships")
        .select(`*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)`)
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
      if (!friendships) return;
      const accepted = friendships.filter((f) => f.status === "accepted");
      const pending = friendships.filter((f) => f.status === "pending" && f.addressee_id === user.id);
      setPendingRequests(pending as Friendship[]);
      const chatPreviews: ChatPreview[] = [];
      for (const f of accepted) {
        const friend = (f.requester_id === user.id ? f.addressee : f.requester) as Profile;
        const { data: msgs } = await supabase
          .from("messages")
          .select("*")
          .or(`and(sender_id.eq.${user.id},receiver_id.eq.${friend.id}),and(sender_id.eq.${friend.id},receiver_id.eq.${user.id})`)
          .order("created_at", { ascending: false })
          .limit(1);
        const { count } = await supabase
          .from("messages")
          .select("*", { count: "exact", head: true })
          .eq("receiver_id", user.id)
          .eq("sender_id", friend.id)
          .eq("read", false);
        chatPreviews.push({ friend, lastMessage: (msgs?.[0] as Message) ?? null, unreadCount: count ?? 0, friendshipId: f.id });
      }
      chatPreviews.sort((a, b) => {
        const aT = a.lastMessage?.created_at ?? "0";
        const bT = b.lastMessage?.created_at ?? "0";
        return bT.localeCompare(aT);
      });
      setChats(chatPreviews);
    } finally {
      setLoadingDMs(false);
    }
  }, [user]);

  // ─── Load Groups ──────────────────────────────────────────
  const loadGroups = useCallback(async () => {
    if (!user) return;
    try {
      const raw = await fetchUserGroups(user.id);
      const previews: GroupPreview[] = await Promise.all(
        raw.map(async (row: any) => {
          const group = row.groups as Group;
          const { data: msgs } = await supabase
            .from("group_messages")
            .select("*")
            .eq("group_id", group.id)
            .order("created_at", { ascending: false })
            .limit(1);
          const { count: memberCount } = await supabase
            .from("group_members")
            .select("*", { count: "exact", head: true })
            .eq("group_id", group.id)
            .eq("is_banned", false);
          return {
            group,
            lastMessage: msgs?.[0] ?? null,
            unreadCount: 0,
            memberCount: memberCount ?? 0,
            myRole: row.role as GroupRole,
          };
        }),
      );
      previews.sort((a, b) => {
        const aT = a.lastMessage?.created_at ?? "0";
        const bT = b.lastMessage?.created_at ?? "0";
        return bT.localeCompare(aT);
      });
      setGroups(previews);
    } finally {
      setLoadingGroups(false);
    }
  }, [user]);

  useEffect(() => { loadChats(); loadGroups(); }, [loadChats, loadGroups]);

  // ─── Presence ─────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel("presence:online", { config: { presence: { key: user.id } } });
    ch.on("presence", { event: "sync" }, () => {
      const ids = new Set(Object.keys(ch.presenceState()));
      onlineIdsRef.current = ids;
      setOnlineIds(new Set(ids));
    }).subscribe(async (s) => { if (s === "SUBSCRIBED") await ch.track({ online_at: new Date().toISOString() }); });
    return () => { supabase.removeChannel(ch); };
  }, [user]);

  // ─── Add friend ───────────────────────────────────────────
  const handleSearch = async () => {
    if (!searchUsername.trim() || !user) return;
    setSearching(true);
    const { data } = await supabase.from("profiles").select("*").ilike("username", `%${searchUsername.trim()}%`).neq("id", user.id).limit(10);
    setSearchResults((data as Profile[]) ?? []);
    setSearching(false);
  };

  const sendRequest = async (target: Profile) => {
    if (!user) return;
    setSendingRequest(target.id);
    try {
      const { error } = await supabase.from("friendships").insert({ requester_id: user.id, addressee_id: target.id, status: "pending" });
      if (error && error.code !== "23505") throw error;
    } catch {}
    setSendingRequest(null);
  };

  const acceptRequest = async (req: Friendship) => {
    await supabase.from("friendships").update({ status: "accepted" }).eq("id", req.id);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    loadChats();
  };

  const declineRequest = async (req: Friendship) => {
    await supabase.from("friendships").delete().eq("id", req.id);
    loadChats();
  };

  // ─── Filtering ────────────────────────────────────────────
  const filteredChats = search
    ? chats.filter((c) =>
        c.friend.display_name.toLowerCase().includes(search.toLowerCase()) ||
        c.friend.username.toLowerCase().includes(search.toLowerCase()),
      )
    : chats;

  const filteredGroups = search
    ? groups.filter((g) => g.group.name.toLowerCase().includes(search.toLowerCase()))
    : groups;

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const formatLastMsg = (msg: any) => {
    if (!msg) return "No messages yet";
    if (msg.unsent_at) return "Message was unsent";
    if (msg.media_type === "image") return "📷 Photo";
    if (msg.media_type === "audio") return "🎙 Voice note";
    return msg.content ?? "";
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 12, borderBottomColor: colors.border, backgroundColor: colors.background }]}>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>NexTalk</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity onPress={toggleTheme} style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
            <Feather name={themeResolved === "dark" ? "sun" : "moon"} size={18} color={colors.mutedForeground} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setAddFriendModal(true)} style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
            <Feather name="user-plus" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/group/create")} style={[styles.iconBtn, { backgroundColor: colors.primary }]}>
            <Feather name="users" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Tabs */}
      <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
        {(["chats", "groups"] as Tab[]).map((tab) => (
          <TouchableOpacity key={tab} onPress={() => setActiveTab(tab)} style={styles.tab}>
            <Text style={[styles.tabText, { color: activeTab === tab ? colors.primary : colors.mutedForeground, fontFamily: activeTab === tab ? "Inter_600SemiBold" : "Inter_400Regular" }]}>
              {tab === "chats" ? `Chats${chats.length > 0 ? ` (${chats.length})` : ""}` : `Groups${groups.length > 0 ? ` (${groups.length})` : ""}`}
            </Text>
            {activeTab === tab && <View style={[styles.tabIndicator, { backgroundColor: colors.primary }]} />}
          </TouchableOpacity>
        ))}
      </View>

      {/* Search */}
      <View style={[styles.searchBar, { backgroundColor: colors.muted }]}>
        <Feather name="search" size={16} color={colors.mutedForeground} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={activeTab === "chats" ? "Search conversations..." : "Search groups..."}
          placeholderTextColor={colors.mutedForeground}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
      </View>

      {/* Pending requests */}
      {activeTab === "chats" && pendingRequests.length > 0 && (
        <View style={[styles.requestsSection, { borderBottomColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>FRIEND REQUESTS</Text>
          {pendingRequests.map((req) => {
            const requester = req.requester as Profile | undefined;
            if (!requester) return null;
            return (
              <View key={req.id} style={[styles.requestItem, { borderColor: colors.border }]}>
                <Avatar name={requester.display_name} size={40} />
                <View style={styles.requestInfo}>
                  <Text style={[styles.requestName, { color: colors.foreground }]}>{requester.display_name}</Text>
                  <Text style={[styles.requestUser, { color: colors.mutedForeground }]}>@{requester.username}</Text>
                </View>
                <TouchableOpacity onPress={() => acceptRequest(req)} style={[styles.acceptBtn, { backgroundColor: colors.primary }]}>
                  <Feather name="check" size={16} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => declineRequest(req)} style={[styles.declineBtn, { borderColor: colors.border }]}>
                  <Feather name="x" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {/* DM List */}
      {activeTab === "chats" && (
        loadingDMs ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : (
          <FlatList
            data={filteredChats}
            keyExtractor={(item) => item.friendshipId}
            renderItem={({ item }) => (
              <ChatItem
                chat={{ ...item, friend: { ...item.friend, status: onlineIds.has(item.friend.id) ? "online" : "offline" } }}
                onPress={() => router.push(`/chat/${item.friend.id}`)}
              />
            )}
            contentContainerStyle={{ paddingBottom: bottomPad + 80 }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Feather name="message-circle" size={48} color={colors.muted} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No chats yet</Text>
                <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>Add friends to start chatting</Text>
              </View>
            }
          />
        )
      )}

      {/* Group List */}
      {activeTab === "groups" && (
        loadingGroups ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : (
          <FlatList
            data={filteredGroups}
            keyExtractor={(item) => item.group.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => router.push(`/group/${item.group.id}`)}
                style={[styles.groupItem, { borderBottomColor: colors.border }]}
              >
                <Avatar name={item.group.name} avatarUrl={item.group.icon_url} size={50} />
                <View style={styles.groupInfo}>
                  <View style={styles.groupTop}>
                    <Text style={[styles.groupName, { color: colors.foreground }]} numberOfLines={1}>{item.group.name}</Text>
                    {item.lastMessage && (
                      <Text style={[styles.groupTime, { color: colors.mutedForeground }]}>
                        {new Date(item.lastMessage.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                    )}
                  </View>
                  <View style={styles.groupBottom}>
                    <Text style={[styles.groupLastMsg, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {formatLastMsg(item.lastMessage)}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                      {item.myRole !== "member" && (
                        <Text style={{ fontSize: 14 }}>{item.myRole === "owner" ? "👑" : "🛡"}</Text>
                      )}
                      <Text style={[styles.memberCount, { color: colors.mutedForeground }]}>{item.memberCount} members</Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            )}
            contentContainerStyle={{ paddingBottom: bottomPad + 80 }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Feather name="users" size={48} color={colors.muted} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No groups yet</Text>
                <TouchableOpacity onPress={() => router.push("/group/create")} style={[styles.createGroupBtn, { backgroundColor: colors.primary }]}>
                  <Feather name="plus" size={16} color="#fff" />
                  <Text style={styles.createGroupBtnText}>Create a Group</Text>
                </TouchableOpacity>
              </View>
            }
          />
        )
      )}

      {/* Add Friend Modal */}
      <Modal visible={addFriendModal} animationType="slide" transparent onRequestClose={() => setAddFriendModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setAddFriendModal(false)} />
        <View style={[styles.modalSheet, { backgroundColor: colors.card, paddingBottom: bottomPad + 16 }]}>
          <View style={styles.modalHandle} />
          <Text style={[styles.modalTitle, { color: colors.foreground }]}>Add Friend</Text>
          <View style={[styles.modalSearch, { backgroundColor: colors.input, borderColor: colors.border }]}>
            <Feather name="search" size={16} color={colors.mutedForeground} />
            <TextInput
              value={searchUsername}
              onChangeText={setSearchUsername}
              placeholder="Search by username..."
              placeholderTextColor={colors.mutedForeground}
              style={[styles.modalSearchInput, { color: colors.foreground }]}
              autoCapitalize="none"
              returnKeyType="search"
              onSubmitEditing={handleSearch}
            />
            <TouchableOpacity onPress={handleSearch} disabled={searching}>
              {searching ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name="arrow-right" size={16} color={colors.primary} />}
            </TouchableOpacity>
          </View>
          <FlatList
            data={searchResults}
            keyExtractor={(item) => item.id}
            style={{ maxHeight: 320 }}
            renderItem={({ item }) => (
              <View style={[styles.resultItem, { borderBottomColor: colors.border }]}>
                <Avatar name={item.display_name} avatarUrl={item.avatar_url} size={44} />
                <View style={styles.resultInfo}>
                  <Text style={[styles.resultName, { color: colors.foreground }]}>{item.display_name}</Text>
                  <Text style={[styles.resultUser, { color: colors.mutedForeground }]}>@{item.username}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => sendRequest(item)}
                  disabled={sendingRequest === item.id}
                  style={[styles.addBtn2, { backgroundColor: colors.primary }]}
                >
                  {sendingRequest === item.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Feather name="user-plus" size={16} color="#fff" />
                  )}
                </TouchableOpacity>
              </View>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTitle: { fontSize: 24, fontFamily: "Inter_700Bold" },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: "center", paddingVertical: 12, position: "relative" },
  tabText: { fontSize: 14 },
  tabIndicator: { position: "absolute", bottom: 0, left: "10%", right: "10%", height: 2, borderRadius: 1 },
  searchBar: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 12, marginVertical: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  requestsSection: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8, paddingHorizontal: 16, paddingVertical: 8 },
  requestItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  requestInfo: { flex: 1 },
  requestName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  requestUser: { fontSize: 12, fontFamily: "Inter_400Regular" },
  acceptBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  declineBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
  groupItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  groupInfo: { flex: 1 },
  groupTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  groupName: { fontSize: 15, fontFamily: "Inter_600SemiBold", flex: 1 },
  groupTime: { fontSize: 12, fontFamily: "Inter_400Regular" },
  groupBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  groupLastMsg: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1 },
  memberCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyDesc: { fontSize: 14, fontFamily: "Inter_400Regular" },
  createGroupBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, marginTop: 8 },
  createGroupBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 12 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#ccc", alignSelf: "center", marginBottom: 16 },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold", marginBottom: 14 },
  modalSearch: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12 },
  modalSearchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  resultItem: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  resultUser: { fontSize: 13, fontFamily: "Inter_400Regular" },
  addBtn2: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
