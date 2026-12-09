import { Tabs } from "expo-router";
import { ChartColumn, LayoutDashboard, Library, Settings2 } from "@/ui/icons";
import { Platform } from "react-native";

import { fontFamilies, icons, typeScale } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { usePanel } from "@/ui/panelContext";

/** Thumb-reach bottom navigation. Beside the docked side panel it would repeat the same links, so it hides. */
export default function TabsLayout() {
  const { colors } = useTheme();
  const { docked } = usePanel();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.hairline,
          borderTopWidth: 1,
          ...(Platform.OS === "web" ? { minHeight: 56 } : {}),
          ...(docked ? { display: "none" as const } : {}),
        },
        tabBarLabelStyle: { fontFamily: fontFamilies.sansMedium, fontSize: typeScale.meta[0] },
        sceneStyle: { backgroundColor: colors.paper },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Dashboard", tabBarIcon: ({ color }) => <LayoutDashboard color={color} size={icons.md} strokeWidth={icons.stroke} /> }}
      />
      <Tabs.Screen
        name="subjects"
        options={{ title: "Subjects", tabBarIcon: ({ color }) => <Library color={color} size={icons.md} strokeWidth={icons.stroke} /> }}
      />
      <Tabs.Screen
        name="progress"
        options={{ title: "Progress", tabBarIcon: ({ color }) => <ChartColumn color={color} size={icons.md} strokeWidth={icons.stroke} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color }) => <Settings2 color={color} size={icons.md} strokeWidth={icons.stroke} /> }}
      />
    </Tabs>
  );
}
