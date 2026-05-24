import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Feather } from "@expo/vector-icons";
import React from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { useColors } from "@/hooks/useColors";

interface Props {
  uri: string;
  duration?: number | null;
  isMine: boolean;
  timestamp: string;
}

function fmtDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function AudioMessage({ uri, duration, isMine, timestamp }: Props) {
  const colors = useColors();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  const playing = status.playing;
  const position = status.currentTime ?? 0;
  const totalDuration = duration ?? status.duration ?? 0;
  const progress = totalDuration > 0 ? Math.min(position / totalDuration, 1) : 0;

  const toggle = async () => {
    if (playing) {
      player.pause();
    } else {
      if (status.didJustFinish || position >= totalDuration - 0.1) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  const bg = isMine ? colors.messageBubbleSent : colors.messageBubbleReceived;
  const fg = isMine ? "#fff" : colors.foreground;
  const trackBg = isMine ? "rgba(255,255,255,0.3)" : colors.border;
  const trackFill = isMine ? "rgba(255,255,255,0.9)" : colors.primary;

  return (
    <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: bg,
            borderBottomRightRadius: isMine ? 4 : 18,
            borderBottomLeftRadius: isMine ? 18 : 4,
          },
        ]}
      >
        <TouchableOpacity
          onPress={toggle}
          style={[
            styles.playBtn,
            { backgroundColor: isMine ? "rgba(255,255,255,0.25)" : colors.muted },
          ]}
        >
          <Feather name={playing ? "pause" : "play"} size={18} color={fg} />
        </TouchableOpacity>

        <View style={styles.waveArea}>
          <View style={[styles.track, { backgroundColor: trackBg }]}>
            <View
              style={[
                styles.fill,
                { backgroundColor: trackFill, width: `${progress * 100}%` },
              ]}
            />
          </View>
          <View style={styles.meta}>
            <Text style={[styles.durText, { color: fg }]}>
              {playing && position > 0
                ? fmtDuration(position)
                : fmtDuration(totalDuration)}
            </Text>
            <Text
              style={[
                styles.timeText,
                {
                  color: isMine
                    ? "rgba(255,255,255,0.6)"
                    : colors.mutedForeground,
                },
              ]}
            >
              {formatTime(timestamp)}
            </Text>
          </View>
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
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  bubble: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 10,
    maxWidth: 240,
    minWidth: 180,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  waveArea: { flex: 1, gap: 4 },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 2,
  },
  meta: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  durText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  timeText: { fontSize: 11, fontFamily: "Inter_400Regular" },
});
