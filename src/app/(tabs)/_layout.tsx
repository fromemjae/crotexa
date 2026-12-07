import { Tabs } from "expo-router";
import { BookOpen, ChartColumn, Library, Settings2 } from "@/ui/icons";
import { Platform } from "react-native";

import { fontFamilies } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/** Thumb-reach bottom navigation; the tab bar handles the home-indicator safe area. */
export default function TabsLayout() {
  const { colors } = useTheme();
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
        },
        tabBarLabelStyle: { fontFamily: fontFamilies.sansMedium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.paper },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Today", tabBarIcon: ({ color, size }) => <BookOpen color={color} size={size - 2} strokeWidth={1.75} /> }}
      />
      <Tabs.Screen
        name="subjects"
        options={{ title: "Subjects", tabBarIcon: ({ color, size }) => <Library color={color} size={size - 2} strokeWidth={1.75} /> }}
      />
      <Tabs.Screen
        name="progress"
        options={{ title: "Progress", tabBarIcon: ({ color, size }) => <ChartColumn color={color} size={size - 2} strokeWidth={1.75} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color, size }) => <Settings2 color={color} size={size - 2} strokeWidth={1.75} /> }}
      />
    </Tabs>
  );
}
