import { Image, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

interface ProductArtworkProps {
  imageUrl?: string;
  name: string;
  category?: string;
  size?: number;
}

const SLUG_MAP: Record<
  string,
  { bg: string; accent: string; icon: keyof typeof MaterialCommunityIcons.glyphMap; tag: string }
> = {
  bananas: { bg: "#FEF9C3", accent: "#CA8A04", icon: "fruit-cherries", tag: "FRUIT" },
  tomatoes: { bg: "#FEE2E2", accent: "#DC2626", icon: "food-apple", tag: "FRESH" },
  onions: { bg: "#FCE7F3", accent: "#BE185D", icon: "sprout", tag: "VEG" },
  milk: { bg: "#DBEAFE", accent: "#1D4ED8", icon: "cup", tag: "DAIRY" },
  milk_pouch: { bg: "#E0F2FE", accent: "#0284C7", icon: "cup-water", tag: "MILK" },
  curd: { bg: "#F0FDF4", accent: "#15803D", icon: "bowl-mix", tag: "CURD" },
  paneer: { bg: "#ECFDF5", accent: "#047857", icon: "cheese", tag: "PANEER" },
  bread: { bg: "#FEF3C7", accent: "#B45309", icon: "baguette", tag: "BAKERY" },
  atta: { bg: "#FFEDD5", accent: "#C2410C", icon: "barley", tag: "ATTA" },
  rice: { bg: "#FEF9C3", accent: "#A16207", icon: "rice", tag: "RICE" },
  dal: { bg: "#FEF3C7", accent: "#D97706", icon: "seed", tag: "DAL" },
  bhujia: { bg: "#FFEDD5", accent: "#EA580C", icon: "bowl", tag: "SNACK" },
  chips: { bg: "#FEE2E2", accent: "#B91C1C", icon: "food-croissant", tag: "CHIPS" },
  makhana: { bg: "#F3E8FF", accent: "#7E22CE", icon: "popcorn", tag: "CRUNCH" },
  coconut: { bg: "#DCFCE7", accent: "#16A34A", icon: "cup-outline", tag: "DRINK" },
  juice: { bg: "#FFEDD5", accent: "#EA580C", icon: "bottle-soda", tag: "JUICE" },
  oats: { bg: "#FEF3C7", accent: "#92400E", icon: "food-variant", tag: "OATS" },
  eggs: { bg: "#FEF9C3", accent: "#B45309", icon: "egg", tag: "EGGS" },
  handwash: { bg: "#DCFCE7", accent: "#0F766E", icon: "hand-wash", tag: "CARE" },
  soap: { bg: "#F1F5F9", accent: "#334155", icon: "shower", tag: "SOAP" },
  detergent: { bg: "#DBEAFE", accent: "#1E40AF", icon: "washing-machine", tag: "WASH" },
  dishwash: { bg: "#FEF9C3", accent: "#65A30D", icon: "spray-bottle", tag: "CLEAN" },
  yogurt: { bg: "#FCE7F3", accent: "#9D174D", icon: "ice-cream", tag: "YOGURT" },
  coldbrew: { bg: "#E2E8F0", accent: "#1E293B", icon: "coffee", tag: "BREW" },
  ghee: { bg: "#FEF3C7", accent: "#B45309", icon: "pot", tag: "GHEE" },
  granola: { bg: "#ECFDF5", accent: "#065F46", icon: "leaf", tag: "GRANOLA" },
};

function resolvePreset(imageUrl?: string, category?: string) {
  if (imageUrl) {
    const m = imageUrl.match(/\/products\/([a-z0-9_]+)\.svg/i);
    if (m && SLUG_MAP[m[1]]) return SLUG_MAP[m[1]];
  }
  const cat = (category || "").toLowerCase();
  if (cat.includes("dairy")) return SLUG_MAP.milk;
  if (cat.includes("veg")) return SLUG_MAP.bananas;
  if (cat.includes("snack")) return SLUG_MAP.bhujia;
  if (cat.includes("drink")) return SLUG_MAP.coldbrew;
  if (cat.includes("personal")) return SLUG_MAP.handwash;
  if (cat.includes("house")) return SLUG_MAP.detergent;
  return SLUG_MAP.dal;
}

export function ProductArtwork({ imageUrl, name, category, size = 76 }: ProductArtworkProps) {
  const isRasterUri =
    !!imageUrl &&
    (imageUrl.startsWith("http://") ||
      imageUrl.startsWith("https://") ||
      imageUrl.startsWith("data:image/")) &&
    !imageUrl.endsWith(".svg");

  if (isRasterUri) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={{ width: size, height: size, borderRadius: 16 }}
        resizeMode="contain"
      />
    );
  }

  const preset = resolvePreset(imageUrl, category);
  const shortTag = preset.tag || name.slice(0, 6).toUpperCase();

  return (
    <View
      style={[
        styles.box,
        {
          width: size,
          height: size,
          backgroundColor: preset.bg,
          borderRadius: Math.round(size * 0.24),
        },
      ]}
    >
      <View style={styles.iconCircle}>
        <MaterialCommunityIcons
          name={preset.icon}
          size={Math.round(size * 0.42)}
          color={preset.accent}
        />
      </View>
      <View style={[styles.badge, { backgroundColor: preset.accent }]}>
        <Text style={styles.badgeText} numberOfLines={1}>
          {shortTag}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  iconCircle: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
});
