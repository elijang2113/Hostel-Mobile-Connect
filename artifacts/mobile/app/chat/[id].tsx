import { Feather } from "@expo/vector-icons";
import { AudioRecorder, RecordingPresets } from "expo-audio";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AudioMessage } from "@/components/AudioMessage";
import { Avatar } from "@/components/Avatar";
import { ImageMessage } from "@/components/ImageMessage";
import { MessageBubble } from "@/components/MessageBubble";
import { ReplyPreview } from "@/components/ReplyPreview";
import { StickerPicker } from "@/components/StickerPicker";
import { ViewOnceImage } from "@/components/ViewOnceImage";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import { useCalls } from "@/lib/calls";
import { uploadMedia } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import type { Message, Profile } from "@/lib/types";

const TYPING_THROTTLE = 1500;
const TYPING_EXPIRE = 3000;
const QUICK_EMOJIS = ["😀","😂","😍","🥰","😎","🤔","😴","🥳","😭","🔥","❤️","👍","🙏","🎉","💜","✨","💯","🚀"];

export default function ChatScreen() {
  const { id: friendId } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { startCall } = useCalls();

  const [friend, setFriend] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [friendTyping, setFriendTyping] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [isViewOnce, setIsViewOnce] = useState(false);

  // Voice recording
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const recorderRef = useRef<AudioRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recPulse = useRef(new Animated.Value(1)).current;

  // Typing
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const stopTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const channelKey = [user?.id ?? "", friendId ?? ""].sort().join("_");

  // Load friend & messages
  const loadFriend = useCallback(async () => {
    if (!friendId) return;
    const { data } = await supabase.from("profiles").select("*").eq("id", friendId).single();
    setFriend(data as Profile);
  }, [friendId]);

  const loadMessages = useCallback(async () => {
    if (!user || !friendId) return;
    const { data } = await supabase
      .from("messages")
      .select(`*, reply_to:messages(*)`)
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${user.id})`
      )
      .order("created_at", { ascending: false })
      .limit(80);
    setMessages((data as Message[]) ?? []);
    setLoadingMsgs(false);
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
    const ch = supabase
      .channel(`msgs_${channelKey}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `receiver_id=eq.${user.id}` },
        (payload) => {
          const msg = payload.new as Message;
          if (msg.sender_id !== friendId) return;
          setMessages((prev) => [msg, ...prev]);
          supabase.from("messages").update({ read: true }).eq("id", msg.id);
        }
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `sender_id=eq.${user.id}` },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, friendId, channelKey]);

  // Typing channel
  useEffect(() => {
    if (!user || !friendId) return;
    const ch = supabase
      .channel(`typing_${channelKey}`)
      .on("broadcast", { event: "typing" }, (payload) => {
        if (payload.payload?.from !== friendId) return;
        setFriendTyping(true);
        if (typingExpireRef.current) clearTimeout(typingExpireRef.current);
        typingExpireRef.current = setTimeout(() => setFriendTyping(false), TYPING_EXPIRE);
      })
      .on("broadcast", { event: "stop_typing" }, (payload) => {
        if (payload.payload?.from !== friendId) return;
        setFriendTyping(false);
      })
      .subscribe();
    typingChannelRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [user, friendId, channelKey]);

  // Recording pulse animation
  useEffect(() => {
    if (!recording) { recPulse.setValue(1); return; }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(recPulse, { toValue: 1.3, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(recPulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [recording, recPulse]);

  // ─── Send text / sticker ───────────────────────────────────────────────────
  const sendText = async (content: string, replyToId?: string) => {
    if (!content.trim() || !user || !friendId) return;
    const tempId = `tmp_${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      sender_id: user.id,
      receiver_id: friendId,
      content,
      created_at: new Date().toISOString(),
      read: false,
      reply_to_id: replyToId ?? null,
    };
    setMessages((prev) => [optimistic, ...prev]);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const { data, error } = await supabase
      .from("messages")
      .insert({ sender_id: user.id, receiver_id: friendId, content, reply_to_id: replyToId ?? null })
      .select(`*, reply_to:messages(*)`)
      .single();
    if (!error && data) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? (data as Message) : m)));
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
    }
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text) return;
    const rId = replyTo?.id;
    setDraft("");
    setReplyTo(null);
    setShowStickers(false);
    await sendText(text, rId);
  };

  const handleStickerSelect = async (sticker: string) => {
    setShowStickers(false);
    const rId = replyTo?.id;
    setReplyTo(null);
    await sendText(sticker, rId);
  };

  // ─── Unsend / Delete ───────────────────────────────────────────────────────
  const handleUnsend = async (msg: Message) => {
    await supabase.from("messages").update({ unsent_at: new Date().toISOString(), content: null, media_url: null }).eq("id", msg.id);
    setMessages((prev) => prev.map((m) => m.id === msg.id ? { ...m, unsent_at: new Date().toISOString(), content: null } : m));
  };

  const handleDeleteForMe = async (msg: Message) => {
    if (!user) return;
    const updated = Array.from(new Set([...(msg.deleted_for_ids ?? []), user.id]));
    await supabase.from("messages").update({ deleted_for_ids: updated }).eq("id", msg.id);
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
  };

  const handleDeleteForEveryone = async (msg: Message) => {
    await supabase.from("messages").update({ unsent_at: new Date().toISOString(), content: null, media_url: null }).eq("id", msg.id);
    setMessages((prev) => prev.map((m) => m.id === msg.id ? { ...m, unsent_at: new Date().toISOString(), content: null } : m));
  };

  // ─── Handle typing broadcast ───────────────────────────────────────────────
  const handleDraftChange = (text: string) => {
    setDraft(text);
    if (!user || !typingChannelRef.current) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > TYPING_THROTTLE) {
      lastTypingSentRef.current = now;
      typingChannelRef.current.send({ type: "broadcast", event: "typing", payload: { from: user.id } });
    }
    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current);
    stopTypingTimerRef.current = setTimeout(() => {
      typingChannelRef.current?.send({ type: "broadcast", event: "stop_typing", payload: { from: user.id } });
    }, 1500);
  };

  // ─── Image picker ──────────────────────────────────────────────────────────
  const pickImage = async (source: "gallery" | "camera") => {
    if (!user || !friendId) return;
    let result;
    if (source === "camera") {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") { Alert.alert("Camera access needed"); return; }
      result = await ImagePicker.launchCameraAsync({ quality: 0.8, mediaTypes: ["images"] });
    } else {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") { Alert.alert("Photo access needed"); return; }
      result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"], allowsMultipleSelection: false });
    }
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];

    const doUpload = async (viewOnce: boolean) => {
      setUploading(true);
      setShowStickers(false);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        const mime = asset.mimeType ?? "image/jpeg";
        const url = await uploadMedia(user.id, asset.uri, "image", mime);
        const rId = replyTo?.id ?? null;
        setReplyTo(null);
        const { data, error } = await supabase
          .from("messages")
          .insert({ sender_id: user.id, receiver_id: friendId, content: null, media_url: url, media_type: "image", is_view_once: viewOnce, reply_to_id: rId })
          .select(`*, reply_to:messages(*)`).single();
        if (!error && data) setMessages((prev) => [data as Message, ...prev]);
      } catch (e) {
        Alert.alert("Upload failed", e instanceof Error ? e.message : "Try again");
      } finally {
        setUploading(false);
        setIsViewOnce(false);
      }
    };

    if (isViewOnce) {
      Alert.alert("Send as View Once?", "The recipient can only open this photo once.", [
        { text: "Cancel", style: "cancel" },
        { text: "Send Once", onPress: () => doUpload(true) },
      ]);
    } else {
      await doUpload(false);
    }
  };

  const showImageOptions = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Cancel", "Take Photo", "Choose from Library"], cancelButtonIndex: 0 },
        (idx) => { if (idx === 1) pickImage("camera"); else if (idx === 2) pickImage("gallery"); }
      );
    } else {
      Alert.alert("Send Image", undefined, [
        { text: "Take Photo", onPress: () => pickImage("camera") },
        { text: "Choose from Library", onPress: () => pickImage("gallery") },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  // ─── Voice recording ───────────────────────────────────────────────────────
  const startRecording = async () => {
    if (!user) return;
    try {
      const { granted } = await AudioRecorder.requestPermissionsAsync();
      if (!granted) { Alert.alert("Microphone access needed"); return; }
      const rec = new AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await rec.prepareToRecordAsync();
      recorderRef.current = rec;
      rec.record();
      setRecording(true);
      setRecordSecs(0);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch (e) {
      Alert.alert("Could not start recording", e instanceof Error ? e.message : "");
    }
  };

  const stopRecording = async (cancel = false) => {
    if (!recorderRef.current) return;
    if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null; }
    const rec = recorderRef.current;
    recorderRef.current = null;
    try {
      const durationSecs = rec.currentTime;
      await rec.stop();
      setRecording(false);
      setRecordSecs(0);
      if (cancel || durationSecs < 0.5 || !user || !friendId) return;
      const uri = rec.uri;
      if (!uri) return;
      setUploading(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const url = await uploadMedia(user.id, uri, "audio", "audio/m4a");
      const { data, error } = await supabase
        .from("messages")
        .insert({ sender_id: user.id, receiver_id: friendId, content: null, media_url: url, media_type: "audio", media_duration_seconds: Math.round(durationSecs) })
        .select().single();
      if (!error && data) setMessages((prev) => [data as Message, ...prev]);
    } catch (e) {
      setRecording(false);
      Alert.alert("Voice note failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setUploading(false);
    }
  };

  function fmtRec(s: number) {
    return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
  }

  // ─── Render ────────────────────────────────────────────────────────────────
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const isOnline = friend?.status === "online";

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    if (!user) return null;
    // Hide messages deleted for me
    if (item.deleted_for_ids?.includes(user.id)) return null;

    const isMine = item.sender_id === user?.id;
    const older = messages[index + 1];
    const showSeparator =
      !older ||
      new Date(item.created_at).getTime() - new Date(older.created_at).getTime() > 5 * 60 * 1000;

    let bubble: React.ReactNode;
    if (item.media_type === "image" && item.media_url) {
      if (item.is_view_once) {
        bubble = (
          <ViewOnceImage
            uri={item.media_url}
            messageId={item.id}
            isMine={isMine}
            timestamp={item.created_at}
            isViewed={!!item.view_once_viewed_at}
          />
        );
      } else {
        bubble = <ImageMessage uri={item.media_url} isMine={isMine} timestamp={item.created_at} />;
      }
    } else if (item.media_type === "audio" && item.media_url) {
      bubble = (
        <AudioMessage
          uri={item.media_url}
          duration={item.media_duration_seconds}
          isMine={isMine}
          timestamp={item.created_at}
        />
      );
    } else {
      bubble = (
        <MessageBubble
          message={item}
          isMine={isMine}
          senderName={friend?.display_name}
          onReply={setReplyTo}
          onUnsend={handleUnsend}
          onDeleteForMe={handleDeleteForMe}
          onDeleteForEveryone={handleDeleteForEveryone}
        />
      );
    }

    return (
      <>
        {bubble}
        {showSeparator && (
          <View style={styles.timeSepRow}>
            <Text style={[styles.timeSepText, { color: colors.mutedForeground, backgroundColor: colors.background }]}>
              {new Date(item.created_at).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </Text>
          </View>
        )}
      </>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      {/* Header */}
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={[
          styles.header,
          {
            paddingTop: Platform.OS === "web" ? 67 : insets.top,
            backgroundColor: colors.background,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        {friend && (
          <TouchableOpacity style={styles.headerCenter} activeOpacity={0.7}>
            <Avatar name={friend.display_name} avatarUrl={friend.avatar_url} size={36} online={isOnline} />
            <View>
              <Text style={[styles.headerName, { color: colors.foreground }]} numberOfLines={1}>
                {friend.display_name}
              </Text>
              <Text style={[styles.headerStatus, { color: isOnline ? colors.online : colors.mutedForeground }]}>
                {isOnline ? "online" : "offline"}
              </Text>
            </View>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => friend && startCall(friend)}
          style={[styles.callBtn, { backgroundColor: colors.muted }]}
        >
          <Feather name="phone" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Messages */}
      <View style={{ flex: 1 }}>
        {loadingMsgs ? (
          <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
        ) : (
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            inverted
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
            ListHeaderComponent={
              friendTyping ? (
                <View style={styles.typingRow}>
                  <View style={[styles.typingBubble, { backgroundColor: colors.muted }]}>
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

      {/* Sticker picker */}
      {showStickers && <StickerPicker onSelect={handleStickerSelect} />}

      {/* Reply preview bar */}
      {replyTo && (
        <ReplyPreview
          message={replyTo}
          senderName={replyTo.sender_id === user?.id ? "You" : friend?.display_name}
          onCancel={() => setReplyTo(null)}
        />
      )}

      {/* Emoji quick-insert row */}
      {showEmoji && !showStickers && (
        <View style={[styles.emojiRow, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          {QUICK_EMOJIS.map((e) => (
            <TouchableOpacity
              key={e}
              onPress={() => setDraft((d) => d + e)}
              style={styles.emojiBtn}
            >
              <Text style={styles.emojiChar}>{e}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Input bar */}
      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingBottom: showStickers || showEmoji ? 8 : bottomPad + 10,
          },
        ]}
      >
        {recording ? (
          // Recording UI
          <View style={styles.recordingRow}>
            <TouchableOpacity
              onPress={() => stopRecording(true)}
              style={[styles.recCancelBtn, { backgroundColor: colors.muted }]}
            >
              <Feather name="trash-2" size={16} color={colors.destructive} />
            </TouchableOpacity>
            <Animated.View style={[styles.recDot, { backgroundColor: "#ef4444", transform: [{ scale: recPulse }] }]} />
            <Text style={[styles.recTimer, { color: colors.foreground }]}>{fmtRec(recordSecs)}</Text>
            <Text style={[styles.recHint, { color: colors.mutedForeground }]}>Recording...</Text>
            <TouchableOpacity
              onPress={() => stopRecording(false)}
              style={[styles.recSendBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="send" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.inputRow}>
            {/* Attach — long press to toggle view-once */}
            <TouchableOpacity
              onPress={showImageOptions}
              onLongPress={() => { setIsViewOnce((v) => !v); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={[styles.iconBtn, { backgroundColor: isViewOnce ? colors.primary + "40" : colors.muted }]}
              disabled={uploading}
            >
              {uploading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Feather name={isViewOnce ? "eye" : "image"} size={18} color={isViewOnce ? colors.primary : colors.mutedForeground} />
              )}
            </TouchableOpacity>

            {/* Text input */}
            <TextInput
              value={draft}
              onChangeText={handleDraftChange}
              placeholder="Message..."
              placeholderTextColor={colors.mutedForeground}
              multiline
              style={[
                styles.textInput,
                { backgroundColor: colors.input, borderColor: colors.border, color: colors.foreground },
              ]}
              onSubmitEditing={Platform.OS === "web" ? handleSend : undefined}
              blurOnSubmit={false}
              onFocus={() => { setShowStickers(false); setShowEmoji(false); }}
            />

            {/* Emoji toggle */}
            <TouchableOpacity
              onPress={() => { setShowEmoji((s) => !s); setShowStickers(false); }}
              style={[styles.iconBtn, { backgroundColor: showEmoji ? colors.primary : colors.muted }]}
            >
              <Text style={{ fontSize: 18 }}>😊</Text>
            </TouchableOpacity>

            {/* Sticker toggle */}
            <TouchableOpacity
              onPress={() => { setShowStickers((s) => !s); setShowEmoji(false); }}
              style={[styles.iconBtn, { backgroundColor: showStickers ? colors.primary : colors.muted }]}
            >
              <Text style={{ fontSize: 18 }}>🎭</Text>
            </TouchableOpacity>

            {/* Send or Mic */}
            {draft.trim() ? (
              <TouchableOpacity onPress={handleSend} style={[styles.sendBtn, { backgroundColor: colors.primary }]}>
                <Feather name="send" size={18} color="#fff" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={startRecording}
                disabled={uploading}
                style={[styles.sendBtn, { backgroundColor: colors.muted }]}
              >
                <Feather name="mic" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { padding: 4 },
  headerCenter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  headerStatus: { fontSize: 12, fontFamily: "Inter_400Regular" },
  callBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  typingRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginBottom: 8,
    marginTop: 4,
  },
  typingBubble: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
  },
  typingText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  inputBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  textInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  recordingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 48,
    paddingHorizontal: 4,
  },
  recCancelBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  recTimer: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    minWidth: 44,
  },
  recHint: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  recSendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  timeSepRow: {
    alignItems: "center",
    marginVertical: 10,
  },
  timeSepText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: "hidden",
  },
  emojiRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  emojiChar: {
    fontSize: 22,
  },
});
