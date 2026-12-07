import { useState } from "react";

import type { Flashcard } from "@/data/types";
import { Button } from "@/ui/Button";
import { Sheet } from "@/ui/Sheet";
import { TextField } from "@/ui/TextField";

import { addFlashcard, editFlashcard } from "./itemActions";

/** Write or fix a card by hand (manual editor, plan §7/§8.C). */
export function FlashcardFormSheet({ open, onClose, lessonId, card }: { open: boolean; onClose: () => void; lessonId: string; card: Flashcard | null }) {
  return (
    <Sheet open={open} onClose={onClose} title={card ? "Edit card" : "New card"}>
      {open ? <CardForm lessonId={lessonId} card={card} onClose={onClose} /> : null}
    </Sheet>
  );
}

function CardForm({ lessonId, card, onClose }: { lessonId: string; card: Flashcard | null; onClose: () => void }) {
  const [front, setFront] = useState(card?.front_text ?? "");
  const [back, setBack] = useState(card?.back_text ?? "");
  const [busy, setBusy] = useState(false);
  const valid = front.trim().length > 0 && back.trim().length > 0;
  return (
    <>
      <TextField label="Front" value={front} onChangeText={setFront} multiline maxLength={2000} placeholder="A question or term" className="min-h-[72px] py-3" autoFocus />
      <TextField label="Back" value={back} onChangeText={setBack} multiline maxLength={4000} placeholder="The answer" className="min-h-[110px] py-3" />
      <Button
        label={card ? "Save card" : "Add card"}
        disabled={!valid}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          if (card) await editFlashcard(card.id, front, back);
          else await addFlashcard(lessonId, front, back);
          setBusy(false);
          onClose();
        }}
      />
    </>
  );
}
