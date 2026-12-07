import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "./Text";

/**
 * Bottom sheet for short forms and confirmations: slides up over a dimmed page, closes on
 * backdrop tap, Escape (web) or the Android back button. Centred card on wide screens.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 justify-end md:items-center md:justify-center">
        <Pressable
          accessibilityLabel="Close"
          role="button"
          onPress={onClose}
          className="absolute inset-0 bg-black/40"
        />
        <View
          role="dialog"
          aria-modal
          aria-label={title}
          className="w-full rounded-t-lg border border-hairline bg-surface px-5 pt-3 md:max-w-[480px] md:rounded-lg md:pb-5"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        >
          <View className="mb-4 h-1 w-10 self-center rounded-full bg-hairline md:hidden" />
          <Text variant="title" className="text-[22px] leading-7">
            {title}
          </Text>
          {description ? (
            <Text variant="body" tone="muted" className="mt-1">
              {description}
            </Text>
          ) : null}
          <View className="mt-5 gap-4">{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
