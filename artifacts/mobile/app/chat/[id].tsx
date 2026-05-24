import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { MessageBubble } from "@/components/MessageBubble";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import type { Message, Profile } from "@/lib/types";

const TYPING_THROTTLE = 1500;
const TYPING_EXPIRE = 3000;

export default function ChatScreen() {
  const { id: friendId } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [friend, setFriend] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [sending, setSending] = useState(false);
  const [friendTyping, setFriendTyping] = useState(false);

  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const stopTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const channelKey = [user?.id ?? "", friendId ?? ""].sort().join("_");

  const loadFriend = useCallback(async () => {
    if (!friendId) return;
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", friendId)
      .single();
    setFriend(data as Profile);
  }, [friendId]);

  const loadMessages = useCallback(async () => {
    if (!user || !friendId) return;
    const { data } = await supabase
      .from("messages")
      .select("*")
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${user.id})`
      )
      .order("created_at", { ascending: false })
      .limit(60);
    setMessages((data as Message[]) ?? []);
    setLoadingMsgs(false);

    // Mark received messages as read
    await supabase
      .from("messages")
      .update({ read: true })
      .eq("receiver_id", user.id)
      .eq("sender_id", friendId)
      .eq("read", false);
  }, [user, friendId]);

  useEffect(() => {
    loadFriend();
    loadMessages();
  }, [loadFriend, loadMessages]);

  // Realtime messages
  useEffect(() => {
    if (!user || !friendId) return;
    const channel = supabase
      .channel(`messages_${channelKey}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `receiver_id=eq.${user.id}`,
        },
        (payload) => {
          const msg = payload.new as Message;
          if (msg.sender_id !== friendId) return;
          setMessages((prev) => [msg, ...prev]);
          supabase
            .from("messages")
            .update({ read: true })
            .eq("id", msg.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `sender_id=eq.${user.id}`,
        },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m))
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, friendId, channelKey]);

  // Typing indicator via broadcast
  useEffect(() => {
    if (!user || !friendId) return;
    const channel = supabase
      .channel(`typing_${channelKey}`)
      .on("broadcast", { event: "typing" }, (payload) => {
        if (payload.payload?.from === friendId) {
          setFriendTyping(true);
          if (typingExpireRef.current) clearTimeout(typingExpireRef.current);
          typingExpireRef.current = setTimeout(
            () => setFriendTyping(false),
            TYPING_EXPIRE
          );
        }
      })
      .on("broadcast", { event: "stop_typing" }, (payload) => {
        if (payload.payload?.from === friendId) {
          setFriendTyping(false);
        }
      })
      .subscribe();
    typingChannelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, friendId, channelKey]);

  const handleDraftChange = (text: string) => {
    setDraft(text);
    if (!user || !typingChannelRef.current) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > TYPING_THROTTLE) {
      lastTypingSentRef.current = now;
      typingChannelRef.current.send({
        type: "broadcast",
        event: "typing",
        payload: { from: user.id },
      });
    }
    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current);
    stopTypingTimerRef.current = setTimeout(() => {
      typingChannelRef.current?.send({
        type: "broadcast",
        event: "stop_typing",
        payload: { from: user.id },
      });
    }, 1500);
  };

  const sendMessage = async () => {
    const content = draft.trim();
    if (!content || !user || !friendId || sending) return;
    setDraft("");
    setSending(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const tempId = `${Date.now()}${Math.random().toString(36).slice(2, 9)}`;
    const optimistic: Message = {
      id: tempId,
      sender_id: user.id,
      receiver_id: friendId,
      content,
      created_at: new Date().toISOString(),
      read: false,
    };
    setMessages((prev) => [optimistic, ...prev]);

    const { data, error } = await supabase.from("messages").insert({
      sender_id: user.id,
      receiver_id: friendId,
      content,
    }).select().single();

    setSending(false);
    if (!error && data) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? (data as Message) : m))
      );
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
    }
  };

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const topPad = Platform.OS === "web" ? 67 : 0;

  const isOnline = friend?.status === "online";

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: () =>
            friend ? (
              <View style={styles.headerTitle}>
                <Text
                  style={[styles.headerName, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {friend.display_name}
                </Text>
                <Text
                  style={[
                    styles.headerStatus,
                    { color: isOnline ? colors.online : colors.mutedForeground },
                  ]}
                >
                  {isOnline ? "online" : "offline"}
                </Text>
              </View>
            ) : null,
          headerLeft: () => (
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
              <Feather name="arrow-left" size={22} color={colors.foreground} />
            </TouchableOpacity>
          ),
          headerRight: () =>
            friend ? (
              <Avatar name={friend.display_name} size={34} online={isOnline} />
            ) : null,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerBackVisible: false,
        }}
      />

      <View style={{ flex: 1, paddingTop: topPad + 56 }}>
        {loadingMsgs ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <MessageBubble message={item} isMine={item.sender_id === user?.id} />
            )}
            inverted
            scrollEnabled={!!messages.length}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
            ListHeaderComponent={
              friendTyping ? (
                <View style={[styles.typingRow, { paddingHorizontal: 16 }]}>
                  <View
                    style={[styles.typingBubble, { backgroundColor: colors.muted }]}
                  >
                    <Text style={[styles.typingText, { color: colors.mutedForeground }]}>
                      {friend?.display_name ?? "Friend"} is typing...
                    </Text>
                  </View>
                </View>
              ) : null
            }
          />
        )}
      </View>

      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingBottom: bottomPad + 10,
          },
        ]}
      >
        <TextInput
          value={draft}
          onChangeText={handleDraftChange}
          placeholder="Message..."
          placeholderTextColor={colors.mutedForeground}
          multiline
          style={[
            styles.textInput,
            {
              backgroundColor: colors.input,
              borderColor: colors.border,
              color: colors.foreground,
            },
          ]}
          onSubmitEditing={Platform.OS === "web" ? sendMessage : undefined}
          blurOnSubmit={false}
        />
        <TouchableOpacity
          onPress={sendMessage}
          disabled={!draft.trim() || sending}
          activeOpacity={0.8}
          style={[
            styles.sendBtn,
            {
              backgroundColor:
                draft.trim() && !sending ? colors.primary : colors.muted,
            },
          ]}
        >
          <Feather
            name="send"
            size={18}
            color={draft.trim() && !sending ? "#fff" : colors.mutedForeground}
          />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerTitle: { alignItems: "center" },
  headerName: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  headerStatus: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  backBtn: {
    paddingHorizontal: 4,
  },
  typingRow: {
    flexDirection: "row",
    marginBottom: 8,
    marginTop: 4,
  },
  typingBubble: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
  },
  typingText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  textInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
