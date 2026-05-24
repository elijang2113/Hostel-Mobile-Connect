import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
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

export function IncomingCallModal() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { call, acceptCall, declineCall } = useCalls();
  const pulse = React.useRef(new Animated.Value(1)).current;

  const visible = call.status === "incoming";

  useEffect(() => {
    if (!visible) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [visible, pulse]);

  if (!call.friend) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="overFullScreen" transparent>
      <View style={[styles.overlay, { backgroundColor: "rgba(0,0,0,0.85)" }]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              paddingBottom: insets.bottom + 40,
              paddingTop: 48,
            },
          ]}
        >
          <Text style={[styles.label, { color: colors.mutedForeground }]}>
            Incoming voice call
          </Text>

          <Animated.View style={[styles.avatarWrap, { transform: [{ scale: pulse }] }]}>
            <View
              style={[
                styles.avatarRing,
                { borderColor: colors.primary + "44", width: 112, height: 112, borderRadius: 56 },
              ]}
            />
            <Avatar
              name={call.friend.display_name}
              avatarUrl={call.friend.avatar_url}
              size={88}
            />
          </Animated.View>

          <Text style={[styles.name, { color: colors.foreground }]}>
            {call.friend.display_name}
          </Text>
          <Text style={[styles.username, { color: colors.mutedForeground }]}>
            @{call.friend.username}
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                declineCall();
              }}
              style={[styles.btn, styles.declineBtn]}
            >
              <Feather name="phone-off" size={26} color="#fff" />
              <Text style={styles.btnLabel}>Decline</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                acceptCall();
              }}
              style={[styles.btn, styles.acceptBtn, { backgroundColor: colors.online }]}
            >
              <Feather name="phone" size={26} color="#fff" />
              <Text style={styles.btnLabel}>Accept</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  card: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    alignItems: "center",
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  avatarWrap: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 12,
  },
  avatarRing: {
    position: "absolute",
    borderWidth: 8,
  },
  name: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
    marginTop: 4,
  },
  username: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    marginBottom: 32,
  },
  actions: {
    flexDirection: "row",
    gap: 40,
    marginTop: 8,
  },
  btn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  declineBtn: {
    backgroundColor: "#ef4444",
  },
  acceptBtn: {},
  btnLabel: {
    color: "#fff",
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
});
