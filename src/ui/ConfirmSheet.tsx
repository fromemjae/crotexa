import { useState } from "react";
import { View } from "react-native";

import { Button } from "./Button";
import { Sheet } from "./Sheet";

/** Confirmation for destructive actions. The confirm label names the action ("Delete subject"). */
export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description}>
      <View className="gap-2">
        <Button
          label={confirmLabel}
          variant="danger"
          loading={busy}
          fullWidth
          onPress={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onClose();
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button label="Cancel" variant="secondary" fullWidth onPress={onClose} />
      </View>
    </Sheet>
  );
}
