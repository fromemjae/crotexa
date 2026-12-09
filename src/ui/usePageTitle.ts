import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";

import { APP } from "@/config/app";

/** Names the browser tab after the screen in front; screen readers announce it (WCAG 2.4.2). */
export function usePageTitle(title: string | undefined) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") document.title = title ? `${title} · ${APP.name}` : APP.name;
    }, [title]),
  );
}
