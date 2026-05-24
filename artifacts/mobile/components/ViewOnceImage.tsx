import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import React, { useState } from "react";
import {
  Alert,
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { supabase } from "@/lib/supabase";

interface Props {
  uri: string;
  messageId: string;
  isMine: boolean;
  timestamp: string;
  isViewed: boolean;
  isGroupMessage?: boolean;
  onViewed?: () => void;
}

const W = Dimensions.get("window").width;
const BUBBLE_W = Math.min(W * 0.65, 260);

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ViewOnceImage({
  uri,
  messageId,
  isMine,
  timestamp,
  isViewed,
  isGroupMessage = false,
  onViewed,
}: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [hasBeenOpened, setHasBeenOpened] = useState(isViewed);

  const handleOpen = () => {
    if (isMine) {
      Alert.alert("View Once", "This was sent as a view-once photo. The recipient can only view it once.");
      return;
    }
    if (hasBeenOpened) return;
    Alert.alert(
      "View Once Photo",
      "This photo will disappear after you view it. Are you ready?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "View Now",
          onPress: async () => {
            setOpen(true);
            setHasBeenOpened(true);
            onViewed?.();
            const table = isGroupMessage ? "group_messages" : "messages";
            await supabase
              .from(table)
              .update({ view_once_viewed_at: new Date().toISOString() })
              .eq("id", messageId);
          },
        },
      ],
    );
  };

  if (hasBeenOpened && !isMine) {
    return (
      <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
        <View style={[styles.expiredBubble, { backgroundColor: colors.muted, borderColor: colors.border }]}>
          <Feather name="eye-off" size={16} color={colors.mutedForeground} />
          <Text style={[styles.expiredText, { color: colors.mutedForeground }]}>Photo expired</Text>
          <Text style={[styles.time, { color: colors.mutedForeground }]}>{formatTime(timestamp)}</Text>
        </View>
      </View>
    );
  }

  return (
    <>
      <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
        <TouchableOpacity
          onPress={handleOpen}
          activeOpacity={0.9}
          style={[
            styles.bubble,
            { borderBottomRightRadius: isMine ? 4 : 18, borderBottomLeftRadius: isMine ? 18 : 4 },
          ]}
        >
          <Image source={{ uri }} style={styles.image} contentFit="cover" cachePolicy="none" />
          <BlurView intensity={isMine ? 0 : 50} style={StyleSheet.absoluteFill}>
            <View style={styles.overlay}>
              <View style={[styles.viewOnceBadge, { backgroundColor: colors.primary }]}>
                <Feather name="eye" size={14} color="#fff" />
                <Text style={styles.badgeText}>View once</Text>
              </View>
              <Text style={[styles.tapText, { color: "#fff" }]}>
                {isMine ? "Sent as view once" : "Tap to view"}
              </Text>
            </View>
          </BlurView>
          <View style={styles.timestampOverlay}>
            <Text style={styles.timeOverlay}>{formatTime(timestamp)}</Text>
          </View>
        </TouchableOpacity>
      </View>

      {open && (
        <Modal visible animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
          <View style={[styles.viewer, { backgroundColor: "#000" }]}>
            <TouchableOpacity
              onPress={() => setOpen(false)}
              style={[styles.closeBtn, { top: insets.top + 12 }]}
            >
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
            <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="none" />
            <View style={[styles.viewOnceWarning, { bottom: insets.bottom + 32 }]}>
              <Feather name="eye-off" size={14} color="rgba(255,255,255,0.7)" />
              <Text style={styles.warningText}>This photo disappears after closing</Text>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", marginVertical: 2, paddingHorizontal: 12 },
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  bubble: { borderRadius: 18, overflow: "hidden", width: BUBBLE_W, height: BUBBLE_W * 0.75 },
  image: { width: "100%", height: "100%" },
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  viewOnceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  badgeText: { color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  tapText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  timestampOverlay: {
    position: "absolute",
    bottom: 6,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  timeOverlay: { color: "#fff", fontSize: 11, fontFamily: "Inter_400Regular" },
  expiredBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  expiredText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  time: { fontSize: 11, fontFamily: "Inter_400Regular", marginLeft: 4 },
  viewer: { flex: 1, alignItems: "center", justifyContent: "center" },
  closeBtn: {
    position: "absolute",
    right: 20,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  viewOnceWarning: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "center",
  },
  warningText: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontFamily: "Inter_400Regular" },
});
