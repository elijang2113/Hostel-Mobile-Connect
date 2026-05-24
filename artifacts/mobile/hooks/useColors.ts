import { useTheme } from "@/lib/theme";
import colors from "@/constants/colors";

export function useColors() {
  const { resolved } = useTheme();
  const palette =
    resolved === "dark" && "dark" in colors
      ? (colors as Record<string, typeof colors.light>).dark
      : colors.light;
  return { ...palette, radius: colors.radius };
}
