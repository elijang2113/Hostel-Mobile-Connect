import React from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { Avatar } from "@/components/Avatar";
import { useColors } from "@/hooks/useColors";
import type { GroupMember } from "@/lib/types";

interface Props {
  members: GroupMember[];
  query: string;
  onSelect: (member: GroupMember) => void;
}

export function MentionSuggestions({ members, query, onSelect }: Props) {
  const colors = useColors();

  const filtered = members.filter((m) => {
    const name = m.profile?.display_name?.toLowerCase() ?? "";
    const uname = m.profile?.username?.toLowerCase() ?? "";
    const q = query.toLowerCase();
    return name.includes(q) || uname.includes(q);
  });

  if (filtered.length === 0) return null;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.user_id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => onSelect(item)}
            style={[styles.row, { borderBottomColor: colors.border }]}
          >
            <Avatar
              name={item.profile?.display_name ?? "?"}
              avatarUrl={item.profile?.avatar_url ?? null}
              size={32}
            />
            <View style={styles.info}>
              <Text style={[styles.name, { color: colors.foreground }]}>
                {item.profile?.display_name}
                {item.role !== "member" && (
                  <Text style={{ color: colors.primary }}>
                    {" "}
                    {item.role === "owner" ? "👑" : "🛡"}
                  </Text>
                )}
              </Text>
              <Text style={[styles.username, { color: colors.mutedForeground }]}>
                @{item.profile?.username}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    right: 0,
    maxHeight: 200,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
    zIndex: 100,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 0.5,
  },
  info: { flex: 1 },
  name: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  username: { fontSize: 12, fontFamily: "Inter_400Regular" },
});
