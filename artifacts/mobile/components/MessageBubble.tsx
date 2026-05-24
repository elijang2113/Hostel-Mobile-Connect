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

import { ReplyPreview } from "@/components/ReplyPreview";
import { useColors } from "@/hooks/useColors";
import type { Message } from "@/lib/types";

interface Props {
  message: Message;
  isMine: boolean;
  senderName?: string;
  onReply?: (message: Message) => void;
  onUnsend?: (message: Message) => void;
  onDeleteForMe?: (message: Message) => void;
  onDeleteForEveryone?: (message: Message) => void;
  onHighlight?: (messageId: string) => void;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function canUnsend(createdAt: string) {
  return Date.now() - new Date(createdAt).getTime() < 60 * 60 * 1000;
}

export function MessageBubble({
  message,
  isMine,
  senderName,
  onReply,
  onUnsend,
  onDeleteForMe,
  onDeleteForEveryone,
  onHighlight,
}: Props) {
  const colors = useColors();
  const swipeRef = useRef<Swipeable>(null);

  const isUnsent = !!message.unsent_at;

  const renderRightAction = (_progress: Animated.AnimatedInterpolation<number>, drag: Animated.AnimatedInterpolation<number>) => {
    const scale = drag.interpolate({ inputRange: [-80, 0], outputRange: [1, 0], extrapolate: "clamp" });
    return (
      <Animated.View style={[styles.swipeAction, { transform: [{ scale }] }]}>
        <Feather name="corner-up-left" size={20} color={colors.primary} />
      </Animated.View>
    );
  };

  const renderLeftAction = (_progress: Animated.AnimatedInterpolation<number>, drag: Animated.AnimatedInterpolation<number>) => {
    const scale = drag.interpolate({ inputRange: [0, 80], outputRange: [0, 1], extrapolate: "clamp" });
    return (
      <Animated.View style={[styles.swipeAction, { transform: [{ scale }] }]}>
        <Feather name="corner-up-left" size={20} color={colors.primary} />
      </Animated.View>
    );
  };

  const handleSwipeOpen = (dir: "left" | "right") => {
    swipeRef.current?.close();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onReply?.(message);
  };

  const handleLongPress = () => {
    if (isUnsent) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const options: Array<{ text: string; onPress?: () => void; style?: "destructive" | "cancel" | "default" }> = [
      { text: "Reply", onPress: () => onReply?.(message) },
    ];
    if (isMine && canUnsend(message.created_at)) {
      options.push({ text: "Unsend", style: "destructive", onPress: () => confirmUnsend() });
    }
    options.push({ text: "Delete for Me", style: "destructive", onPress: () => onDeleteForMe?.(message) });
    if (isMine) {
      options.push({ text: "Delete for Everyone", style: "destructive", onPress: () => onDeleteForEveryone?.(message) });
    }
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Message", undefined, options);
  };

  const confirmUnsend = () => {
    Alert.alert("Unsend Message?", "This will remove the message for everyone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Unsend", style: "destructive", onPress: () => onUnsend?.(message) },
    ]);
  };

  const replyTo = message.reply_to as Message | null | undefined;

  const content = isUnsent ? (
    <Text style={[styles.unsent, { color: colors.mutedForeground }]}>
      🚫 This message was unsent
    </Text>
  ) : (
    <>
      {replyTo && (
        <TouchableOpacity
          onPress={() => replyTo && onHighlight?.(replyTo.id)}
          activeOpacity={0.7}
          style={[styles.replyInBubble, { backgroundColor: isMine ? "rgba(0,0,0,0.15)" : colors.border }]}
        >
          <ReplyPreview message={replyTo} senderName={isMine ? "You" : senderName} compact />
        </TouchableOpacity>
      )}
      {message.content ? (
        <Text style={[styles.text, { color: isMine ? colors.messageBubbleSentText : colors.messageBubbleReceivedText }]}>
          {message.content}
        </Text>
      ) : null}
    </>
  );

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={isMine ? undefined : renderRightAction}
      renderLeftActions={isMine ? renderLeftAction : undefined}
      onSwipeableOpen={handleSwipeOpen}
      friction={2}
      rightThreshold={40}
      leftThreshold={40}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onLongPress={handleLongPress}
        style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}
      >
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
          {content}
          {!isUnsent && (
            <View style={styles.meta}>
              <Text style={[styles.time, { color: isMine ? "rgba(255,255,255,0.6)" : colors.mutedForeground }]}>
                {formatTime(message.created_at)}
              </Text>
              {isMine && (
                <Text style={[styles.check, { color: message.read ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)" }]}>
                  {message.read ? "✓✓" : "✓"}
                </Text>
              )}
            </View>
          )}
        </View>
      </TouchableOpacity>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", marginVertical: 2, paddingHorizontal: 12 },
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  bubble: { maxWidth: "78%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, overflow: "hidden" },
  replyInBubble: { borderRadius: 8, marginBottom: 6, overflow: "hidden" },
  text: { fontSize: 15, lineHeight: 21, fontFamily: "Inter_400Regular" },
  unsent: { fontSize: 14, fontFamily: "Inter_400Regular", fontStyle: "italic" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, justifyContent: "flex-end", marginTop: 2 },
  time: { fontSize: 11, fontFamily: "Inter_400Regular" },
  check: { fontSize: 11 },
  swipeAction: {
    width: 60,
    alignItems: "center",
    justifyContent: "center",
  },
});
