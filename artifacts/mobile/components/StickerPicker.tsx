import React, { useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { useColors } from "@/hooks/useColors";

const CATEGORIES = [
  {
    label: "😀",
    name: "Smileys",
    stickers: [
      "😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","😉","😊","😇","🥰","😍","🤩","😘","😗","😚","😙",
      "🥲","😋","😛","😜","🤪","😝","🤑","🤗","🤭","🤫","🤔","🤐","🤨","😐","😑","😶","😏","😒","🙄","😬",
    ],
  },
  {
    label: "🥺",
    name: "Feelings",
    stickers: [
      "😢","😭","😤","😠","😡","🤬","😈","👿","💀","☠️","💩","🤡","👹","👺","👻","👽","🤖","😺","😸","😹",
      "😻","😼","😽","🙀","😿","😾","🥹","🥺","😳","🤯","😱","😨","😰","😥","😓","🫠","🤥","😶‍🌫️","😑","🫡",
    ],
  },
  {
    label: "👋",
    name: "Gestures",
    stickers: [
      "👋","🤚","🖐","✋","🖖","👌","🤌","🤏","✌️","🤞","🤟","🤘","🤙","👈","👉","👆","🖕","👇","☝️","👍",
      "👎","✊","👊","🤛","🤜","👏","🙌","👐","🤲","🤝","🙏","✍️","💪","🦾","🖕","🦵","🦶","👄","🫦","👅",
    ],
  },
  {
    label: "❤️",
    name: "Hearts",
    stickers: [
      "❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖","💘","💝","💟","☮️",
      "✝️","☪️","🕉","☯️","✡️","🔯","🕎","☦️","⛎","♈","♉","♊","♋","♌","♍","♎","♏","♐","♑","♒",
    ],
  },
  {
    label: "🎉",
    name: "Party",
    stickers: [
      "🎉","🎊","🎈","🎁","🎀","🎗","🎟","🎫","🏆","🥇","🥈","🥉","⭐","🌟","✨","💫","🔥","🌈","🎆","🎇",
      "🧨","🎋","🎍","🎎","🎏","🎐","🎑","🧧","🎃","🎄","🎆","🎇","🎑","🎋","🎍","🎎","🎏","🎐","🎀","🎁",
    ],
  },
  {
    label: "🐶",
    name: "Animals",
    stickers: [
      "🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🐔","🐧","🐦","🐤","🦆",
      "🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝","🐛","🦋","🐌","🐞","🐜","🦟","🦗","🕷","🦂","🐢","🐍","🦎",
    ],
  },
  {
    label: "🍕",
    name: "Food",
    stickers: [
      "🍕","🍔","🌮","🌯","🥗","🥘","🍣","🍱","🍛","🍜","🍝","🍞","🥐","🧀","🍳","🥞","🧇","🥓","🌭","🍟",
      "🍿","🍦","🍧","🍨","🍩","🍪","🎂","🍰","🧁","🥧","🍫","🍬","🍭","🍮","🍯","🍷","🍸","🍹","🍺","🥂",
    ],
  },
  {
    label: "⚽",
    name: "Sports",
    stickers: [
      "⚽","🏀","🏈","⚾","🥎","🏐","🏉","🎾","🥏","🎱","🪀","🏓","🏸","🥊","🥋","🎯","⛳","🎣","🤿","🎽",
      "🛹","🛼","🛷","🏋️","🤸","🤼","🤺","⛹️","🏊","🚴","🤾","🧘","🧗","🤻","🏇","🤼","🤸","🥇","🥈","🥉",
    ],
  },
];

interface Props {
  onSelect: (sticker: string) => void;
}

export function StickerPicker({ onSelect }: Props) {
  const colors = useColors();
  const [activeCategory, setActiveCategory] = useState(0);

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
      <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
        {CATEGORIES.map((cat, i) => (
          <TouchableOpacity
            key={cat.name}
            onPress={() => setActiveCategory(i)}
            style={[
              styles.tab,
              activeCategory === i && [styles.tabActive, { borderBottomColor: colors.primary }],
            ]}
          >
            <Text style={styles.tabEmoji}>{cat.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={CATEGORIES[activeCategory].stickers}
        keyExtractor={(item, idx) => `${item}_${idx}`}
        numColumns={8}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => onSelect(item)}
            style={styles.stickerBtn}
            activeOpacity={0.6}
          >
            <Text style={styles.sticker}>{item}</Text>
          </TouchableOpacity>
        )}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={styles.grid}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 280,
    borderTopWidth: 1,
  },
  tabs: {
    flexDirection: "row",
    borderBottomWidth: 1,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabActive: {
    borderBottomWidth: 2,
  },
  tabEmoji: {
    fontSize: 18,
  },
  grid: {
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  stickerBtn: {
    flex: 1,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sticker: {
    fontSize: 26,
  },
});
