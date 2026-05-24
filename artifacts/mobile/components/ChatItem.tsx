import React from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { Avatar } from "@/components/Avatar";
import { useColors } from "@/hooks/useColors";
import type { ChatPreview } from "@/lib/types";

interface Props {
  chat: ChatPreview;
  onPress: () => void;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function ChatItem({ chat, onPress }: Props) {
  const colors = useColors();
  const { friend, lastMessage, unreadCount } = chat;
  const isOnline = friend.status === "online";

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={[styles.container, { borderBottomColor: colors.border }]}
    >
      <Avatar name={friend.display_name} size={52} online={isOnline} />
      <View style={styles.content}>
        <View style={styles.top}>
          <Text
            style={[
              styles.name,
              {
                color: colors.foreground,
                fontFamily: unreadCount > 0 ? "Inter_600SemiBold" : "Inter_500Medium",
              },
            ]}
            numberOfLines={1}
          >
            {friend.display_name}
          </Text>
          {lastMessage && (
            <Text style={[styles.time, { color: colors.mutedForeground }]}>
              {timeAgo(lastMessage.created_at)}
            </Text>
          )}
        </View>
        <View style={styles.bottom}>
          <Text
            style={[
              styles.preview,
              {
                color: unreadCount > 0 ? colors.foreground : colors.mutedForeground,
                fontFamily: unreadCount > 0 ? "Inter_500Medium" : "Inter_400Regular",
                flex: 1,
              },
            ]}
            numberOfLines={1}
          >
            {lastMessage?.content ?? "No messages yet"}
          </Text>
          {unreadCount > 0 && (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={styles.badgeText}>
                {unreadCount > 99 ? "99+" : unreadCount}
              </Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: {
    flex: 1,
    gap: 3,
  },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  name: {
    fontSize: 15,
    flex: 1,
    marginRight: 8,
  },
  time: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  bottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  preview: {
    fontSize: 13,
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  badgeText: {
    color: "#fff",
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
});
