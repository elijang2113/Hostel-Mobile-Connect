import { Stack } from "expo-router";
import { useColorScheme } from "react-native";

import colors from "@/constants/colors";

export default function AuthLayout() {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const bg = isDark ? colors.dark.background : colors.light.background;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: bg },
        animation: "fade",
      }}
    />
  );
}
