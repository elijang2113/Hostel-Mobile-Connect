import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import type { Message } from "@/lib/types";

interface Props {
  message: Message;
  isMine: boolean;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function MessageBubble({ message, isMine }: Props) {
  const colors = useColors();

  return (
    <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: isMine
              ? colors.messageBubbleSent
              : colors.messageBubbleReceived,
            borderBottomRightRadius: isMine ? 4 : colors.radius,
            borderBottomLeftRadius: isMine ? colors.radius : 4,
          },
        ]}
      >
        {message.content ? (
          <Text
            style={[
              styles.text,
              {
                color: isMine
                  ? colors.messageBubbleSentText
                  : colors.messageBubbleReceivedText,
              },
            ]}
          >
            {message.content}
          </Text>
        ) : null}
        <View style={styles.meta}>
          <Text
            style={[
              styles.time,
              {
                color: isMine
                  ? "rgba(255,255,255,0.6)"
                  : colors.mutedForeground,
              },
            ]}
          >
            {formatTime(message.created_at)}
          </Text>
          {isMine && (
            <Text
              style={[
                styles.check,
                {
                  color: message.read
                    ? "rgba(255,255,255,0.9)"
                    : "rgba(255,255,255,0.5)",
                },
              ]}
            >
              {message.read ? "✓✓" : "✓"}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    marginVertical: 2,
    paddingHorizontal: 12,
  },
  rowMine: {
    justifyContent: "flex-end",
  },
  rowTheirs: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "78%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Inter_400Regular",
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    justifyContent: "flex-end",
    marginTop: 2,
  },
  time: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  check: {
    fontSize: 11,
  },
});
