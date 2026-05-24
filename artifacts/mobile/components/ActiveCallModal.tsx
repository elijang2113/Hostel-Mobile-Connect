import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { useColors } from "@/hooks/useColors";
import { useCalls } from "@/lib/calls";

function useDuration(started: Date | null) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!started) { setSecs(0); return; }
    const id = setInterval(() => {
      setSecs(Math.floor((Date.now() - started.getTime()) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [started]);
  return secs;
}

function fmt(s: number) {
  const m = Math.floor(s / 60).toString().padStart(2, "0");
  const sec = (s % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

export function ActiveCallModal() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { call, endCall } = useCalls();
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const duration = useDuration(call.startedAt);
  const pulse = useRef(new Animated.Value(1)).current;

  const visible = call.status === "calling" || call.status === "in_call";

  useEffect(() => {
    if (call.status !== "calling") return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => { anim.stop(); pulse.setValue(1); };
  }, [call.status, pulse]);

  if (!call.friend) return null;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent>
      <View style={[styles.container, { backgroundColor: "#0a0814", paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Text style={styles.callTypeLabel}>Voice call</Text>

        <View style={styles.avatarSection}>
          <Animated.View style={[styles.ringOuter, { borderColor: colors.primary + "22", transform: [{ scale: pulse }] }]} />
          <Animated.View style={[styles.ringInner, { borderColor: colors.primary + "44" }]} />
          <Avatar
            name={call.friend.display_name}
            avatarUrl={call.friend.avatar_url}
            size={100}
          />
        </View>

        <Text style={styles.friendName}>{call.friend.display_name}</Text>
        <Text style={[styles.statusText, { color: colors.primary }]}>
          {call.status === "calling" ? "Calling..." : fmt(duration)}
        </Text>

        <View style={styles.controls}>
          <View style={styles.controlRow}>
            <TouchableOpacity
              onPress={() => { setMuted((m) => !m); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={[styles.controlBtn, { backgroundColor: muted ? colors.primary : "rgba(255,255,255,0.12)" }]}
            >
              <Feather name={muted ? "mic-off" : "mic"} size={22} color="#fff" />
              <Text style={styles.controlLabel}>{muted ? "Unmute" : "Mute"}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => { setSpeaker((s) => !s); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={[styles.controlBtn, { backgroundColor: speaker ? colors.primary : "rgba(255,255,255,0.12)" }]}
            >
              <Feather name="volume-2" size={22} color="#fff" />
              <Text style={styles.controlLabel}>{speaker ? "Earpiece" : "Speaker"}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
              endCall();
            }}
            style={styles.endBtn}
          >
            <Feather name="phone-off" size={28} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.endLabel}>End call</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
  },
  callTypeLabel: {
    marginTop: 16,
    color: "rgba(255,255,255,0.4)",
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  avatarSection: {
    marginTop: 60,
    alignItems: "center",
    justifyContent: "center",
    width: 160,
    height: 160,
  },
  ringOuter: {
    position: "absolute",
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 12,
  },
  ringInner: {
    position: "absolute",
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 8,
  },
  friendName: {
    marginTop: 28,
    color: "#fff",
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.3,
  },
  statusText: {
    marginTop: 8,
    fontSize: 17,
    fontFamily: "Inter_500Medium",
  },
  controls: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 32,
    gap: 36,
    width: "100%",
  },
  controlRow: {
    flexDirection: "row",
    gap: 24,
  },
  controlBtn: {
    width: 70,
    height: 70,
    borderRadius: 35,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  controlLabel: {
    color: "#fff",
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  endBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
  },
  endLabel: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: -28,
  },
});
