import { useWindowDimensions } from "react-native";

export const COLORS = {
  primary: "#0C831F",
  primaryDark: "#096A19",
  forest: "#064E3B",
  saffron: "#F59E0B",
  saffronSoft: "#FEF3C7",
  surface: "#FAF8FF",
  surfaceSubtle: "#F8FAFC",
  white: "#FFFFFF",
  slate900: "#0F172A",
  slate700: "#334155",
  slate600: "#475569",
  slate500: "#64748B",
  slate400: "#94A3B8",
  slate200: "#E2E8F0",
  slate100: "#F1F5F9",
  emeraldSoft: "#ECFDF5",
  emeraldBorder: "#A7F3D0",
  redSoft: "#FEF2F2",
  redText: "#B91C1C",
};

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isLargeTablet = width >= 1024;
  const customerColumns = isLargeTablet ? 4 : isTablet ? 3 : 2;
  const categoryColumns = isTablet ? 4 : 2;
  const kpiColumns = isLargeTablet ? 4 : 2;
  const horizontalPad = isTablet ? 24 : 16;
  const maxContainerWidth = isLargeTablet ? 1040 : isTablet ? 820 : width;

  return {
    width,
    height,
    isTablet,
    isLargeTablet,
    customerColumns,
    categoryColumns,
    kpiColumns,
    horizontalPad,
    maxContainerWidth,
  };
}
