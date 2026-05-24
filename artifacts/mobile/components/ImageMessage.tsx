import { Image } from "expo-image";
import React, { useState } from "react";
import {
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";

interface Props {
  uri: string;
  isMine: boolean;
  timestamp: string;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const W = Dimensions.get("window").width;
const BUBBLE_W = Math.min(W * 0.65, 260);

export function ImageMessage({ uri, isMine, timestamp }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  return (
    <>
      <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
        <TouchableOpacity
          onPress={() => setOpen(true)}
          activeOpacity={0.9}
          style={[
            styles.bubble,
            {
              borderBottomRightRadius: isMine ? 4 : 18,
              borderBottomLeftRadius: isMine ? 18 : 4,
            },
          ]}
        >
          <Image
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
          <View style={styles.timestampOverlay}>
            <Text style={styles.time}>{formatTime(timestamp)}</Text>
          </View>
        </TouchableOpacity>
      </View>

      <Modal
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <View style={[styles.viewer, { backgroundColor: "#000" }]}>
          <TouchableOpacity
            onPress={() => setOpen(false)}
            style={[styles.closeBtn, { top: insets.top + 12 }]}
          >
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    marginVertical: 2,
    paddingHorizontal: 12,
  },
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  bubble: {
    borderRadius: 18,
    overflow: "hidden",
    width: BUBBLE_W,
    height: BUBBLE_W * 0.75,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  timestampOverlay: {
    position: "absolute",
    bottom: 6,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  time: {
    color: "#fff",
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  viewer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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
  closeText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
});
