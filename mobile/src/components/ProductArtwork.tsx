import { Image, type ImageSourcePropType } from "react-native";

interface ProductArtworkProps {
  imageUrl?: string;
  name: string;
  category?: string;
  size?: number;
  borderRadius?: number;
}

const LOCAL_PICTURES: Record<string, ImageSourcePropType> = {
  bananas: require("../../assets/pictures/bananas.png"),
  tomatoes: require("../../assets/pictures/tomatoes.png"),
  onions: require("../../assets/pictures/onions.png"),
  milk: require("../../assets/pictures/milk.png"),
  milk_pouch: require("../../assets/pictures/milk_pouch.png"),
  curd: require("../../assets/pictures/curd.png"),
  paneer: require("../../assets/pictures/paneer.png"),
  bread: require("../../assets/pictures/bread.png"),
  atta: require("../../assets/pictures/atta.png"),
  rice: require("../../assets/pictures/rice.png"),
  dal: require("../../assets/pictures/dal.png"),
  bhujia: require("../../assets/pictures/bhujia.png"),
  chips: require("../../assets/pictures/chips.png"),
  makhana: require("../../assets/pictures/makhana.png"),
  coconut: require("../../assets/pictures/coconut.png"),
  juice: require("../../assets/pictures/juice.png"),
  oats: require("../../assets/pictures/oats.png"),
  eggs: require("../../assets/pictures/eggs.png"),
  handwash: require("../../assets/pictures/handwash.png"),
  soap: require("../../assets/pictures/soap.png"),
  detergent: require("../../assets/pictures/detergent.png"),
  dishwash: require("../../assets/pictures/dishwash.png"),
  yogurt: require("../../assets/pictures/yogurt.png"),
  coldbrew: require("../../assets/pictures/coldbrew.png"),
  ghee: require("../../assets/pictures/ghee.png"),
  granola: require("../../assets/pictures/granola.png"),
  promo_basket: require("../../assets/pictures/promo_basket.png"),
  store_sharma: require("../../assets/pictures/store_sharma.png"),
  store_lakshmi: require("../../assets/pictures/store_lakshmi.png"),
  store_balaji: require("../../assets/pictures/store_balaji.png"),
  store_venkateshwara: require("../../assets/pictures/store_venkateshwara.png"),
  store_metrofresh: require("../../assets/pictures/store_metrofresh.png"),
};

function resolveLocalAsset(imageUrl?: string, category?: string): ImageSourcePropType {
  if (imageUrl) {
    const match = imageUrl.match(/\/(?:products|stores)\/([a-z0-9_]+)\.(?:png|svg|jpg)/i);
    if (match && LOCAL_PICTURES[match[1]]) {
      return LOCAL_PICTURES[match[1]];
    }
  }
  const cat = (category || "").toLowerCase();
  if (cat.includes("dairy")) return LOCAL_PICTURES.milk;
  if (cat.includes("veg")) return LOCAL_PICTURES.bananas;
  if (cat.includes("snack")) return LOCAL_PICTURES.bhujia;
  if (cat.includes("drink")) return LOCAL_PICTURES.coldbrew;
  if (cat.includes("personal")) return LOCAL_PICTURES.handwash;
  if (cat.includes("house")) return LOCAL_PICTURES.detergent;
  if (cat.includes("store")) return LOCAL_PICTURES.store_sharma;
  return LOCAL_PICTURES.dal;
}

export function ProductArtwork({
  imageUrl,
  category,
  size = 76,
  borderRadius = 14,
}: ProductArtworkProps) {
  const isRemoteRaster =
    !!imageUrl &&
    (imageUrl.startsWith("http://") ||
      imageUrl.startsWith("https://") ||
      imageUrl.startsWith("data:image/")) &&
    !imageUrl.endsWith(".svg");

  const source = isRemoteRaster ? { uri: imageUrl } : resolveLocalAsset(imageUrl, category);

  return (
    <Image
      source={source}
      style={{ width: size, height: size, borderRadius }}
      resizeMode="contain"
    />
  );
}
