import { Feather } from "@expo/vector-icons";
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
import { GroupMessageBubble } from "@/components/GroupMessageBubble";
import { ImageMessage } from "@/components/ImageMessage";
import { MentionSuggestions } from "@/components/MentionSuggestions";
import { ReplyPreview } from "@/components/ReplyPreview";
import { StickerPicker } from "@/components/StickerPicker";
import { ViewOnceImage } from "@/components/ViewOnceImage";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import {
  deleteGroupMessageForMe,
  fetchGroupMembers,
  unsendGroupMessage,
} from "@/lib/groups";
import { uploadMedia } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import type { Group, GroupMember, GroupMessage, GroupRole } from "@/lib/types";
import { AudioRecorder, RecordingPresets } from "expo-audio";

const QUICK_EMOJIS = ["😀","😂","😍","🥰","😎","🤔","😴","🥳","😭","🔥","❤️","👍","🙏","🎉","💜","✨","💯","🚀"];

export default function GroupChatScreen() {
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [myRole, setMyRole] = useState<GroupRole>("member");
  const [myMember, setMyMember] = useState<GroupMember | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [typingMembers, setTypingMembers] = useState<string[]>([]);
  const [isViewOnce, setIsViewOnce] = useState(false);

  // Recording
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const recorderRef = useRef<AudioRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef(0);
  const flatListRef = useRef<FlatList>(null);

  // ─── Load data ────────────────────────────────────────────
  const loadGroup = useCallback(async () => {
    if (!groupId) return;
    const { data } = await supabase.from("groups").select("*").eq("id", groupId).single();
    if (data) setGroup(data as Group);
  }, [groupId]);

  const loadMessages = useCallback(async () => {
    if (!user || !groupId) return;
    const { data } = await supabase
      .from("group_messages")
      .select(`*, sender:profiles(*), reply_to:group_messages(*, sender:profiles(*))`)
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .limit(100);
    setMessages((data ?? []) as GroupMessage[]);
    setLoading(false);
  }, [groupId, user]);

  const loadMembers = useCallback(async () => {
    if (!user || !groupId) return;
    const mems = await fetchGroupMembers(groupId);
    setMembers(mems);
    const me = mems.find((m) => m.user_id === user.id);
    setMyRole(me?.role ?? "member");
    setMyMember(me ?? null);
  }, [groupId, user]);

  useEffect(() => {
    loadGroup();
    loadMessages();
    loadMembers();
  }, [loadGroup, loadMessages, loadMembers]);

  // ─── Realtime subscription ────────────────────────────────
  useEffect(() => {
    if (!groupId || !user) return;
    const ch = supabase
      .channel(`group:${groupId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` }, async (payload) => {
        const { data } = await supabase
          .from("group_messages")
          .select(`*, sender:profiles(*), reply_to:group_messages(*, sender:profiles(*))`)
          .eq("id", payload.new.id)
          .single();
        if (data) setMessages((prev) => [data as GroupMessage, ...prev]);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` }, (payload) => {
        setMessages((prev) => prev.map((m) => m.id === payload.new.id ? { ...m, ...(payload.new as GroupMessage) } : m));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [groupId, user]);

  // ─── Typing indicators ─────────────────────────────────────
  useEffect(() => {
    if (!groupId || !user) return;
    const ch = supabase
      .channel(`group-typing:${groupId}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload.from === user.id) return;
        const name = payload.name as string;
        setTypingMembers((prev) => prev.includes(name) ? prev : [...prev, name]);
        setTimeout(() => setTypingMembers((prev) => prev.filter((n) => n !== name)), 2500);
      })
      .subscribe();
    typingChannelRef.current = ch;
    return () => { typingChannelRef.current = null; supabase.removeChannel(ch); };
  }, [groupId, user]);

  // ─── Send text ────────────────────────────────────────────
  const handleSend = async () => {
    if (!user || !groupId || !draft.trim()) return;
    if (myMember?.is_muted) { Alert.alert("You are muted in this group"); return; }
    const content = draft.trim();
    const mentions = extractMentions(content, members);
    setDraft("");
    setReplyTo(null);
    setShowStickers(false);
    setShowEmoji(false);

    const { data, error } = await supabase
      .from("group_messages")
      .insert({
        group_id: groupId,
        sender_id: user.id,
        content,
        mentions,
        reply_to_id: replyTo?.id ?? null,
      })
      .select(`*, sender:profiles(*), reply_to:group_messages(*, sender:profiles(*))`)
      .single();
    if (!error && data) setMessages((prev) => [data as GroupMessage, ...prev]);
  };

  const handleDraftChange = (text: string) => {
    setDraft(text);
    // Detect @mention
    const match = text.match(/@(\w*)$/);
    setMentionQuery(match ? match[1] : null);
    // Typing broadcast
    const now = Date.now();
    if (now - lastTypingSentRef.current > 1200 && typingChannelRef.current) {
      lastTypingSentRef.current = now;
      typingChannelRef.current.send({ type: "broadcast", event: "typing", payload: { from: user?.id, name: user?.email?.split("@")[0] } });
    }
  };

  const handleMentionSelect = (member: GroupMember) => {
    const username = member.profile?.username ?? member.user_id;
    setDraft((d) => d.replace(/@\w*$/, `@${username} `));
    setMentionQuery(null);
  };

  const handleStickerSelect = async (sticker: string) => {
    setShowStickers(false);
    if (!user || !groupId) return;
    const { data } = await supabase
      .from("group_messages")
      .insert({ group_id: groupId, sender_id: user.id, content: sticker, reply_to_id: replyTo?.id ?? null })
      .select(`*, sender:profiles(*)`)
      .single();
    if (data) setMessages((prev) => [data as GroupMessage, ...prev]);
    setReplyTo(null);
  };

  // ─── Image picker ──────────────────────────────────────────
  const showImageOptions = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Cancel", "Take Photo", "Choose from Library"], cancelButtonIndex: 0 },
        (idx) => { if (idx === 1) pickImage("camera"); else if (idx === 2) pickImage("gallery"); },
      );
    } else {
      Alert.alert("Send Image", "", [
        { text: "Camera", onPress: () => pickImage("camera") },
        { text: "Library", onPress: () => pickImage("gallery") },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  const pickImage = async (source: "gallery" | "camera") => {
    if (!user || !groupId) return;
    let result;
    if (source === "camera") {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") { Alert.alert("Camera access needed"); return; }
      result = await ImagePicker.launchCameraAsync({ quality: 0.8, mediaTypes: ["images"] });
    } else {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") { Alert.alert("Photo access needed"); return; }
      result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"] });
    }
    if (result.canceled || !result.assets[0]) return;
    if (isViewOnce) {
      Alert.alert("Send as View Once?", "Recipient can only open this photo once.", [
        { text: "Cancel", style: "cancel" },
        { text: "Send", onPress: () => doUploadGroupMedia(result.assets[0].uri, "image", result.assets[0].mimeType ?? "image/jpeg", true) },
      ]);
    } else {
      await doUploadGroupMedia(result.assets[0].uri, "image", result.assets[0].mimeType ?? "image/jpeg", false);
    }
  };

  const doUploadGroupMedia = async (uri: string, type: "image" | "audio", mime: string, viewOnce: boolean) => {
    if (!user || !groupId) return;
    setUploading(true);
    try {
      const url = await uploadMedia(user.id, uri, type, mime);
      const { data } = await supabase
        .from("group_messages")
        .insert({ group_id: groupId, sender_id: user.id, media_url: url, media_type: type, is_view_once: viewOnce, reply_to_id: replyTo?.id ?? null })
        .select(`*, sender:profiles(*)`)
        .single();
      if (data) setMessages((prev) => [data as GroupMessage, ...prev]);
      setReplyTo(null);
    } catch (e) {
      Alert.alert("Upload failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setUploading(false);
    }
  };

  // ─── Voice recording ──────────────────────────────────────
  const startRecording = async () => {
    if (!user) return;
    const { granted } = await AudioRecorder.requestPermissionsAsync();
    if (!granted) { Alert.alert("Microphone access needed"); return; }
    const rec = new AudioRecorder(RecordingPresets.HIGH_QUALITY);
    await rec.prepareToRecordAsync();
    recorderRef.current = rec;
    rec.record();
    setRecording(true);
    setRecordSecs(0);
    recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
  };

  const stopRecording = async (cancel = false) => {
    if (!recorderRef.current) return;
    if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null; }
    const rec = recorderRef.current;
    recorderRef.current = null;
    const durationSecs = rec.currentTime;
    await rec.stop();
    setRecording(false);
    setRecordSecs(0);
    if (cancel || durationSecs < 0.5 || !user || !groupId) return;
    const uri = rec.uri;
    if (!uri) return;
    setUploading(true);
    try {
      const url = await uploadMedia(user.id, uri, "audio", "audio/m4a");
      const { data } = await supabase
        .from("group_messages")
        .insert({ group_id: groupId, sender_id: user.id, media_url: url, media_type: "audio", media_duration_seconds: Math.round(durationSecs) })
        .select(`*, sender:profiles(*)`)
        .single();
      if (data) setMessages((prev) => [data as GroupMessage, ...prev]);
    } catch (e) {
      Alert.alert("Voice note failed");
    } finally {
      setUploading(false);
    }
  };

  // ─── Unsend / Delete ──────────────────────────────────────
  const handleUnsend = async (msg: GroupMessage) => {
    await unsendGroupMessage(msg.id);
    setMessages((prev) => prev.map((m) => m.id === msg.id ? { ...m, unsent_at: new Date().toISOString() } : m));
  };

  const handleDeleteForMe = async (msg: GroupMessage) => {
    if (!user) return;
    await deleteGroupMessageForMe(msg.id, user.id, msg.deleted_for_ids ?? []);
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
  };

  // ─── Render message ───────────────────────────────────────
  const renderMessage = ({ item, index }: { item: GroupMessage; index: number }) => {
    if (!user) return null;
    // Hide if deleted for me
    if (item.deleted_for_ids?.includes(user.id)) return null;

    const isMine = item.sender_id === user.id;
    const older = messages[index + 1];
    const showSeparator = !older || new Date(item.created_at).getTime() - new Date(older.created_at).getTime() > 5 * 60 * 1000;

    let bubble: React.ReactNode;
    if (item.media_type === "image" && item.media_url) {
      if (item.is_view_once) {
        bubble = <ViewOnceImage uri={item.media_url} messageId={item.id} isMine={isMine} timestamp={item.created_at} isViewed={!!item.view_once_viewed_at} isGroupMessage />;
      } else {
        bubble = <ImageMessage uri={item.media_url} isMine={isMine} timestamp={item.created_at} />;
      }
    } else if (item.media_type === "audio" && item.media_url) {
      bubble = <AudioMessage uri={item.media_url} duration={item.media_duration_seconds} isMine={isMine} timestamp={item.created_at} />;
    } else {
      bubble = (
        <GroupMessageBubble
          message={item}
          isMine={isMine}
          myRole={myRole}
          onReply={setReplyTo}
          onUnsend={handleUnsend}
          onDeleteForMe={handleDeleteForMe}
        />
      );
    }

    return (
      <>
        {bubble}
        {showSeparator && (
          <View style={styles.timeSepRow}>
            <Text style={[styles.timeSepText, { color: colors.mutedForeground }]}>
              {new Date(item.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
            </Text>
          </View>
        )}
      </>
    );
  };

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const fmtRec = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: colors.background }]} behavior="padding">
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: Platform.OS === "web" ? 67 : insets.top, backgroundColor: colors.background, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerCenter} onPress={() => router.push(`/group/info/${groupId}`)} activeOpacity={0.7}>
          <Avatar name={group?.name ?? "G"} avatarUrl={group?.icon_url ?? null} size={36} />
          <View>
            <Text style={[styles.headerName, { color: colors.foreground }]} numberOfLines={1}>{group?.name ?? "Group"}</Text>
            <Text style={[styles.headerSub, { color: colors.mutedForeground }]} numberOfLines={1}>
              {members.length} members
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push(`/group/info/${groupId}`)} style={[styles.infoBtn, { backgroundColor: colors.muted }]}>
          <Feather name="info" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Messages */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            inverted
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
            ListHeaderComponent={
              typingMembers.length > 0 ? (
                <View style={styles.typingRow}>
                  <View style={[styles.typingBubble, { backgroundColor: colors.muted }]}>
                    <Text style={[styles.typingText, { color: colors.mutedForeground }]}>
                      {typingMembers.join(", ")} {typingMembers.length === 1 ? "is" : "are"} typing...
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

      {/* Emoji row */}
      {showEmoji && !showStickers && (
        <View style={[styles.emojiRow, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          {QUICK_EMOJIS.map((e) => (
            <TouchableOpacity key={e} onPress={() => setDraft((d) => d + e)} style={styles.emojiBtn}>
              <Text style={styles.emojiChar}>{e}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Reply preview */}
      {replyTo && (
        <ReplyPreview message={replyTo} senderName={replyTo.sender?.display_name} onCancel={() => setReplyTo(null)} />
      )}

      {/* Mention suggestions */}
      {mentionQuery !== null && (
        <MentionSuggestions members={members} query={mentionQuery} onSelect={handleMentionSelect} />
      )}

      {/* Input bar */}
      <View style={[styles.inputBar, { backgroundColor: colors.background, borderTopColor: colors.border, paddingBottom: showStickers || showEmoji ? 8 : bottomPad + 10 }]}>
        {recording ? (
          <View style={styles.recordingRow}>
            <TouchableOpacity onPress={() => stopRecording(true)} style={[styles.recBtn, { backgroundColor: colors.muted }]}>
              <Feather name="trash-2" size={16} color={colors.destructive} />
            </TouchableOpacity>
            <View style={[styles.recDot, { backgroundColor: "#ef4444" }]} />
            <Text style={[styles.recTimer, { color: colors.foreground }]}>{fmtRec(recordSecs)}</Text>
            <Text style={[styles.recHint, { color: colors.mutedForeground }]}>Recording...</Text>
            <TouchableOpacity onPress={() => stopRecording(false)} style={[styles.sendBtn, { backgroundColor: colors.primary }]}>
              <Feather name="send" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.inputRow}>
            {/* View once toggle */}
            <TouchableOpacity
              onPress={() => { showImageOptions(); }}
              onLongPress={() => { setIsViewOnce((v) => !v); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={[styles.iconBtn, { backgroundColor: isViewOnce ? colors.primary + "40" : colors.muted }]}
              disabled={uploading}
            >
              {uploading ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name={isViewOnce ? "eye" : "image"} size={18} color={isViewOnce ? colors.primary : colors.mutedForeground} />}
            </TouchableOpacity>

            <TextInput
              value={draft}
              onChangeText={handleDraftChange}
              placeholder="Message..."
              placeholderTextColor={colors.mutedForeground}
              multiline
              style={[styles.textInput, { backgroundColor: colors.input, borderColor: colors.border, color: colors.foreground }]}
              onFocus={() => { setShowStickers(false); setShowEmoji(false); }}
            />

            <TouchableOpacity onPress={() => { setShowEmoji((s) => !s); setShowStickers(false); }} style={[styles.iconBtn, { backgroundColor: showEmoji ? colors.primary : colors.muted }]}>
              <Text style={{ fontSize: 18 }}>😊</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setShowStickers((s) => !s); setShowEmoji(false); }} style={[styles.iconBtn, { backgroundColor: showStickers ? colors.primary : colors.muted }]}>
              <Text style={{ fontSize: 18 }}>🎭</Text>
            </TouchableOpacity>

            {draft.trim() ? (
              <TouchableOpacity onPress={handleSend} style={[styles.sendBtn, { backgroundColor: colors.primary }]}>
                <Feather name="send" size={18} color="#fff" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={startRecording} disabled={uploading} style={[styles.sendBtn, { backgroundColor: colors.muted }]}>
                <Feather name="mic" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function extractMentions(text: string, members: GroupMember[]): string[] {
  const matches = text.match(/@(\w+)/g) ?? [];
  const ids: string[] = [];
  for (const match of matches) {
    const uname = match.slice(1).toLowerCase();
    if (uname === "all" || uname === "everyone") {
      members.forEach((m) => ids.push(m.user_id));
      break;
    }
    const found = members.find((m) => m.profile?.username?.toLowerCase() === uname);
    if (found) ids.push(found.user_id);
  }
  return Array.from(new Set(ids));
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
  headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  headerSub: { fontSize: 12, fontFamily: "Inter_400Regular" },
  infoBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  typingRow: { flexDirection: "row", paddingHorizontal: 16, marginBottom: 8 },
  typingBubble: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderBottomLeftRadius: 4 },
  typingText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  inputBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingTop: 8 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  textInput: {
    flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, borderWidth: 1,
    paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10,
    fontSize: 15, fontFamily: "Inter_400Regular",
  },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  recordingRow: { flexDirection: "row", alignItems: "center", gap: 10, height: 48, paddingHorizontal: 4 },
  recBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  recDot: { width: 10, height: 10, borderRadius: 5 },
  recTimer: { fontSize: 17, fontFamily: "Inter_600SemiBold", minWidth: 44 },
  recHint: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular" },
  timeSepRow: { alignItems: "center", marginVertical: 10 },
  timeSepText: { fontSize: 11, fontFamily: "Inter_400Regular", paddingHorizontal: 10, paddingVertical: 2 },
  emojiRow: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, gap: 2 },
  emojiBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  emojiChar: { fontSize: 22 },
});
