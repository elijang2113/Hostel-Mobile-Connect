import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import type { GroupMessage, Message } from "@/lib/types";

interface Props {
  message: Message | GroupMessage;
  senderName?: string;
  onCancel?: () => void;
  compact?: boolean;
}

export function ReplyPreview({ message, senderName, onCancel, compact = false }: Props) {
  const colors = useColors();

  const preview =
    message.unsent_at
      ? "Message was unsent"
      : message.media_type === "image"
      ? "📷 Photo"
      : message.media_type === "audio"
      ? "🎙 Voice note"
      : message.content
      ? message.content.slice(0, 80)
      : "";

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.muted,
          borderLeftColor: colors.primary,
          borderRadius: compact ? 8 : 0,
        },
      ]}
    >
      <View style={styles.body}>
        {senderName && (
          <Text style={[styles.sender, { color: colors.primary }]} numberOfLines={1}>
            {senderName}
          </Text>
        )}
        <Text style={[styles.preview, { color: colors.mutedForeground }]} numberOfLines={2}>
          {preview}
        </Text>
      </View>
      {onCancel && (
        <TouchableOpacity onPress={onCancel} style={styles.closeBtn}>
          <Feather name="x" size={16} color={colors.mutedForeground} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderLeftWidth: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  body: { flex: 1, gap: 2 },
  sender: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  preview: { fontSize: 13, fontFamily: "Inter_400Regular" },
  closeBtn: { padding: 6 },
});
