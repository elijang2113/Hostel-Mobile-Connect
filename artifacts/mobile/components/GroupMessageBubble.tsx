import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef } from "react";
import {
  Alert,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";

import { Avatar } from "@/components/Avatar";
import { ReplyPreview } from "@/components/ReplyPreview";
import { useColors } from "@/hooks/useColors";
import type { GroupMessage, GroupRole } from "@/lib/types";

interface Props {
  message: GroupMessage;
  isMine: boolean;
  myRole: GroupRole;
  onReply?: (message: GroupMessage) => void;
  onUnsend?: (message: GroupMessage) => void;
  onDeleteForMe?: (message: GroupMessage) => void;
  onHighlight?: (id: string) => void;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function canUnsend(createdAt: string) {
  return Date.now() - new Date(createdAt).getTime() < 60 * 60 * 1000;
}

function roleBadge(role: GroupRole) {
  if (role === "owner") return " 👑";
  if (role === "admin") return " 🛡";
  return "";
}

function renderMentioned(text: string, colors: ReturnType<typeof useColors>) {
  const parts = text.split(/(@\w+)/g);
  return parts.map((part, i) =>
    part.startsWith("@") ? (
      <Text key={i} style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>
        {part}
      </Text>
    ) : (
      <Text key={i}>{part}</Text>
    ),
  );
}

export function GroupMessageBubble({
  message,
  isMine,
  myRole,
  onReply,
  onUnsend,
  onDeleteForMe,
  onHighlight,
}: Props) {
  const colors = useColors();
  const swipeRef = useRef<Swipeable>(null);

  const isUnsent = !!message.unsent_at;
  const isSystem = message.is_system;
  const sender = message.sender;
  const senderRole: GroupRole = (sender as any)?.role ?? "member";

  if (isSystem) {
    return (
      <View style={styles.systemRow}>
        <Text style={[styles.systemText, { color: colors.mutedForeground, backgroundColor: colors.muted }]}>
          {message.content}
        </Text>
      </View>
    );
  }

  const renderSwipeAction = (_: Animated.AnimatedInterpolation<number>, drag: Animated.AnimatedInterpolation<number>) => {
    const scale = drag.interpolate({ inputRange: isMine ? [-80, 0] : [0, 80], outputRange: [1, 0], extrapolate: "clamp" });
    return (
      <Animated.View style={[styles.swipeAction, { transform: [{ scale }] }]}>
        <Feather name="corner-up-left" size={20} color={colors.primary} />
      </Animated.View>
    );
  };

  const handleSwipeOpen = () => {
    swipeRef.current?.close();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onReply?.(message);
  };

  const handleLongPress = () => {
    if (isUnsent) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const options: Array<{ text: string; onPress?: () => void; style?: "destructive" | "cancel" }> = [
      { text: "Reply", onPress: () => onReply?.(message) },
    ];
    const canAdmin = myRole === "owner" || myRole === "admin";
    if ((isMine && canUnsend(message.created_at)) || canAdmin) {
      options.push({ text: "Unsend", style: "destructive", onPress: () => onUnsend?.(message) });
    }
    options.push({ text: "Delete for Me", style: "destructive", onPress: () => onDeleteForMe?.(message) });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Message", undefined, options);
  };

  const replyTo = message.reply_to as GroupMessage | null | undefined;

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={isMine ? renderSwipeAction : undefined}
      renderLeftActions={!isMine ? renderSwipeAction : undefined}
      onSwipeableOpen={handleSwipeOpen}
      friction={2}
      rightThreshold={40}
      leftThreshold={40}
    >
      <TouchableOpacity
        onLongPress={handleLongPress}
        activeOpacity={0.9}
        style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}
      >
        {!isMine && (
          <Avatar
            name={sender?.display_name ?? "?"}
            avatarUrl={sender?.avatar_url ?? null}
            size={30}
            style={styles.avatar}
          />
        )}
        <View style={{ maxWidth: "75%" }}>
          {!isMine && sender && (
            <Text style={[styles.senderName, { color: colors.primary }]}>
              {sender.display_name}
              {roleBadge(senderRole)}
            </Text>
          )}
          <View
            style={[
              styles.bubble,
              {
                backgroundColor: isUnsent ? colors.muted : isMine ? colors.messageBubbleSent : colors.messageBubbleReceived,
                borderBottomRightRadius: isMine ? 4 : colors.radius,
                borderBottomLeftRadius: isMine ? colors.radius : 4,
                opacity: isUnsent ? 0.7 : 1,
              },
            ]}
          >
            {isUnsent ? (
              <Text style={[styles.unsent, { color: colors.mutedForeground }]}>🚫 Message was unsent</Text>
            ) : (
              <>
                {replyTo && (
                  <TouchableOpacity
                    onPress={() => replyTo && onHighlight?.(replyTo.id)}
                    style={[styles.replyInBubble, { backgroundColor: isMine ? "rgba(0,0,0,0.15)" : colors.border }]}
                  >
                    <ReplyPreview message={replyTo} senderName={replyTo.sender?.display_name} compact />
                  </TouchableOpacity>
                )}
                {message.content ? (
                  <Text
                    style={[
                      styles.text,
                      { color: isMine ? colors.messageBubbleSentText : colors.messageBubbleReceivedText },
                    ]}
                  >
                    {renderMentioned(message.content, colors)}
                  </Text>
                ) : null}
                <View style={styles.meta}>
                  <Text style={[styles.time, { color: isMine ? "rgba(255,255,255,0.6)" : colors.mutedForeground }]}>
                    {formatTime(message.created_at)}
                  </Text>
                </View>
              </>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", marginVertical: 2, paddingHorizontal: 12, alignItems: "flex-end", gap: 6 },
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  avatar: { marginBottom: 4 },
  senderName: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginBottom: 2, marginLeft: 4 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, overflow: "hidden" },
  replyInBubble: { borderRadius: 8, marginBottom: 6, overflow: "hidden" },
  text: { fontSize: 15, lineHeight: 21, fontFamily: "Inter_400Regular" },
  unsent: { fontSize: 14, fontFamily: "Inter_400Regular", fontStyle: "italic" },
  meta: { flexDirection: "row", justifyContent: "flex-end", marginTop: 2 },
  time: { fontSize: 11, fontFamily: "Inter_400Regular" },
  systemRow: { alignItems: "center", marginVertical: 8 },
  systemText: { fontSize: 12, fontFamily: "Inter_400Regular", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10, overflow: "hidden" },
  swipeAction: { width: 60, alignItems: "center", justifyContent: "center" },
});
