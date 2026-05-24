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
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import type { ChatPreview, Friendship, Message, Profile } from "@/lib/types";

export default function ChatsScreen() {
  const colors = useColors();
  const { resolved: themeResolved, toggle: toggleTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [chats, setChats] = useState<ChatPreview[]>([]);
  const [pendingRequests, setPendingRequests] = useState<Friendship[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [addFriendModal, setAddFriendModal] = useState(false);
  const [searchUsername, setSearchUsername] = useState("");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [sendingRequest, setSendingRequest] = useState<string | null>(null);

  const loadChats = useCallback(async () => {
    if (!user) return;
    try {
      const { data: friendships } = await supabase
        .from("friendships")
        .select(
          `*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)`
        )
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);

      if (!friendships) return;

      const accepted = friendships.filter((f) => f.status === "accepted");
      const pending = friendships.filter(
        (f) => f.status === "pending" && f.addressee_id === user.id
      );
      setPendingRequests(pending as Friendship[]);

      const chatPreviews: ChatPreview[] = [];
      for (const f of accepted) {
        const friend =
          f.requester_id === user.id
            ? (f.addressee as Profile)
            : (f.requester as Profile);

        const { data: msgs } = await supabase
          .from("messages")
          .select("*")
          .or(
            `and(sender_id.eq.${user.id},receiver_id.eq.${friend.id}),and(sender_id.eq.${friend.id},receiver_id.eq.${user.id})`
          )
          .order("created_at", { ascending: false })
          .limit(1);

        const { count } = await supabase
          .from("messages")
          .select("*", { count: "exact", head: true })
          .eq("receiver_id", user.id)
          .eq("sender_id", friend.id)
          .eq("read", false);

        chatPreviews.push({
          friend,
          lastMessage: (msgs?.[0] as Message) ?? null,
          unreadCount: count ?? 0,
          friendshipId: f.id,
        });
      }

      chatPreviews.sort((a, b) => {
        const ta = a.lastMessage?.created_at ?? "0";
        const tb = b.lastMessage?.created_at ?? "0";
        return tb.localeCompare(ta);
      });

      setChats(chatPreviews);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel("chats_list_messages")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `receiver_id=eq.${user.id}`,
        },
        () => {
          loadChats();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadChats]);

  const handleSearchUsername = async (q: string) => {
    setSearchUsername(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .ilike("username", `%${q.trim()}%`)
      .neq("id", user?.id ?? "")
      .limit(10);
    setSearchResults((data as Profile[]) ?? []);
    setSearching(false);
  };

  const sendFriendRequest = async (toUser: Profile) => {
    if (!user) return;
    setSendingRequest(toUser.id);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const { error } = await supabase.from("friendships").insert({
      requester_id: user.id,
      addressee_id: toUser.id,
      status: "pending",
    });
    if (!error) {
      setSearchResults((prev) => prev.filter((p) => p.id !== toUser.id));
    }
    setSendingRequest(null);
  };

  const acceptRequest = async (friendship: Friendship) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", friendship.id);
    loadChats();
  };

  const filteredChats = search
    ? chats.filter((c) =>
        c.friend.display_name.toLowerCase().includes(search.toLowerCase()) ||
        c.friend.username.toLowerCase().includes(search.toLowerCase())
      )
    : chats;

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: topPad + 12,
            borderBottomColor: colors.border,
            backgroundColor: colors.background,
          },
        ]}
      >
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>Messages</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity
            onPress={toggleTheme}
            style={[styles.addBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name={themeResolved === "dark" ? "sun" : "moon"} size={18} color={colors.mutedForeground} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setAddFriendModal(true)}
            style={[styles.addBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="user-plus" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.searchBar, { backgroundColor: colors.muted }]}>
        <Feather name="search" size={16} color={colors.mutedForeground} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search conversations..."
          placeholderTextColor={colors.mutedForeground}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
      </View>

      {pendingRequests.length > 0 && (
        <View style={[styles.requestsSection, { borderBottomColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            FRIEND REQUESTS
          </Text>
          {pendingRequests.map((req) => {
            const requester = req.requester as Profile | undefined;
            if (!requester) return null;
            return (
              <View
                key={req.id}
                style={[styles.requestItem, { borderColor: colors.border }]}
              >
                <Avatar name={requester.display_name} size={40} />
                <View style={styles.requestInfo}>
                  <Text style={[styles.requestName, { color: colors.foreground }]}>
                    {requester.display_name}
                  </Text>
                  <Text style={[styles.requestUser, { color: colors.mutedForeground }]}>
                    @{requester.username}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => acceptRequest(req)}
                  style={[styles.acceptBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.acceptBtnText}>Accept</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : filteredChats.length === 0 ? (
        <View style={styles.center}>
          <Feather name="message-circle" size={48} color={colors.border} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            No conversations yet
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
            Add friends to start chatting
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredChats}
          keyExtractor={(item) => item.friend.id}
          renderItem={({ item }) => (
            <ChatItem
              chat={item}
              onPress={() => router.push(`/chat/${item.friend.id}`)}
            />
          )}
          contentContainerStyle={{ paddingBottom: bottomPad + 80 }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <Modal
        visible={addFriendModal}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => setAddFriendModal(false)}
      >
        <View style={[styles.modal, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Add Friend
            </Text>
            <TouchableOpacity onPress={() => setAddFriendModal(false)}>
              <Feather name="x" size={22} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <View style={[styles.searchBarModal, { backgroundColor: colors.muted }]}>
            <Feather name="search" size={16} color={colors.mutedForeground} />
            <TextInput
              value={searchUsername}
              onChangeText={handleSearchUsername}
              placeholder="Search by username..."
              placeholderTextColor={colors.mutedForeground}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
            {searching && <ActivityIndicator size="small" color={colors.mutedForeground} />}
          </View>

          <FlatList
            data={searchResults}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View
                style={[styles.resultItem, { borderBottomColor: colors.border }]}
              >
                <Avatar name={item.display_name} size={44} online={item.status === "online"} />
                <View style={styles.resultInfo}>
                  <Text style={[styles.resultName, { color: colors.foreground }]}>
                    {item.display_name}
                  </Text>
                  <Text style={[styles.resultUser, { color: colors.mutedForeground }]}>
                    @{item.username}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => sendFriendRequest(item)}
                  disabled={sendingRequest === item.id}
                  style={[
                    styles.addFriendBtn,
                    { borderColor: colors.primary },
                  ]}
                >
                  {sendingRequest === item.id ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Feather name="user-plus" size={16} color={colors.primary} />
                  )}
                </TouchableOpacity>
              </View>
            )}
            ListEmptyComponent={
              searchUsername.length >= 2 && !searching ? (
                <View style={styles.center}>
                  <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
                    No users found
                  </Text>
                </View>
              ) : null
            }
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.5,
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 4,
  },
  requestsSection: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  requestItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  requestInfo: { flex: 1 },
  requestName: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  requestUser: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  acceptBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  acceptBtnText: {
    color: "#fff",
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  emptySubtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  modal: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: "Inter_600SemiBold",
  },
  searchBarModal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultInfo: { flex: 1 },
  resultName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  resultUser: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  addFriendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
