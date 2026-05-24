import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/lib/auth";
import { createGroup } from "@/lib/groups";
import { uploadMedia } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

export default function CreateGroupScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [iconUri, setIconUri] = useState<string | null>(null);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const { data: fships } = await supabase
        .from("friendships")
        .select(`*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)`)
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
        .eq("status", "accepted");

      const profiles: Profile[] = (fships ?? []).map((f) =>
        f.requester_id === user.id ? (f.addressee as Profile) : (f.requester as Profile),
      );
      setFriends(profiles);
      setLoading(false);
    })();
  }, [user]);

  const pickIcon = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setIconUri(result.assets[0].uri);
    }
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 255) next.add(id);
      else Alert.alert("Limit reached", "Groups can have up to 256 members.");
      return next;
    });
  };

  const handleCreate = async () => {
    if (!user) return;
    if (!name.trim()) { Alert.alert("Enter a group name"); return; }
    setCreating(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      let uploadedIcon: string | undefined;
      if (iconUri) {
        uploadedIcon = await uploadMedia(user.id, iconUri, "avatar", "image/jpeg");
      }
      const group = await createGroup(user.id, name.trim(), description.trim(), Array.from(selected));
      if (uploadedIcon) {
        await supabase.from("groups").update({ icon_url: uploadedIcon }).eq("id", group.id);
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace(`/group/${group.id}`);
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to create group");
    } finally {
      setCreating(false);
    }
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 10, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.foreground }]}>New Group</Text>
        <TouchableOpacity
          onPress={handleCreate}
          disabled={creating || !name.trim()}
          style={[styles.createBtn, { backgroundColor: name.trim() ? colors.primary : colors.muted }]}
        >
          {creating ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.createBtnText}>Create</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        {/* Group icon + name/desc */}
        <View style={styles.metaRow}>
          <TouchableOpacity onPress={pickIcon} style={[styles.iconPicker, { backgroundColor: colors.muted }]}>
            {iconUri ? (
              <Avatar name={name || "G"} avatarUrl={iconUri} size={64} />
            ) : (
              <>
                <Feather name="camera" size={22} color={colors.mutedForeground} />
                <Text style={[styles.iconHint, { color: colors.mutedForeground }]}>Photo</Text>
              </>
            )}
          </TouchableOpacity>
          <View style={styles.metaInputs}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Group name (required)"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.nameInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
              maxLength={50}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description (optional)"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.descInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
              maxLength={120}
            />
          </View>
        </View>

        <View style={[styles.sectionRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            ADD MEMBERS ({selected.size}/255)
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : (
          <FlatList
            data={friends}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => {
              const sel = selected.has(item.id);
              return (
                <TouchableOpacity
                  onPress={() => toggle(item.id)}
                  style={[styles.memberRow, { borderBottomColor: colors.border }]}
                >
                  <Avatar name={item.display_name} avatarUrl={item.avatar_url} size={42} />
                  <View style={styles.memberInfo}>
                    <Text style={[styles.memberName, { color: colors.foreground }]}>{item.display_name}</Text>
                    <Text style={[styles.memberUsername, { color: colors.mutedForeground }]}>@{item.username}</Text>
                  </View>
                  <View style={[styles.checkbox, { borderColor: sel ? colors.primary : colors.border, backgroundColor: sel ? colors.primary : "transparent" }]}>
                    {sel && <Feather name="check" size={14} color="#fff" />}
                  </View>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                  Add friends first to create a group with them.
                </Text>
              </View>
            }
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  backBtn: { padding: 4 },
  title: { flex: 1, fontSize: 18, fontFamily: "Inter_700Bold" },
  createBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  createBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  body: { flex: 1 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
  },
  iconPicker: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  iconHint: { fontSize: 11, fontFamily: "Inter_400Regular" },
  metaInputs: { flex: 1, gap: 8 },
  nameInput: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  descInput: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sectionRow: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8 },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  memberUsername: { fontSize: 13, fontFamily: "Inter_400Regular" },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { padding: 32, alignItems: "center" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
});
