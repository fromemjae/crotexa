import { useState } from "react";
import { Pressable, View } from "react-native";

import type { FlagItemType } from "@/data/types";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";

import { FLAG_REASONS, flagItem } from "./itemActions";

/** Flag a wrong item: hidden from quizzes until it's edited or regenerated (plan §8.C). */
export function FlagSheet({ open, onClose, itemType, itemId }: { open: boolean; onClose: () => void; itemType: FlagItemType; itemId: string | null }) {
  return (
    <Sheet open={open} onClose={onClose} title="What's wrong with it?" description="Flagged items stay out of quizzes until you fix or regenerate them.">
      {open && itemId ? <FlagForm itemType={itemType} itemId={itemId} onClose={onClose} /> : null}
    </Sheet>
  );
}

function FlagForm({ itemType, itemId, onClose }: { itemType: FlagItemType; itemId: string; onClose: () => void }) {
  const [reason, setReason] = useState<string>(FLAG_REASONS[0]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <View role="radiogroup" accessibilityLabel="Reason" className="border-t border-hairline">
        {FLAG_REASONS.map((r) => (
          <Pressable
            key={r}
            role="radio"
            aria-checked={reason === r}
            accessibilityLabel={r}
            onPress={() => setReason(r)}
            className="min-h-[48px] flex-row items-center gap-3 border-b border-hairline"
          >
            <View className={cn("h-5 w-5 items-center justify-center rounded-full border", reason === r ? "border-accent" : "border-faint")}>
              {reason === r ? <View className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
            </View>
            <Text variant="body">{r}</Text>
          </Pressable>
        ))}
      </View>
      <Button
        label="Flag item"
        variant="danger"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await flagItem(itemType, itemId, reason);
          setBusy(false);
          onClose();
        }}
      />
    </>
  );
}
