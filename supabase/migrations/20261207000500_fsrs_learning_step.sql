-- FSRS learning-step position (Phase 3). ts-fsrs needs it to move a card through the short
-- learning steps (1 min, 10 min) correctly across sessions and devices.
alter table public.flashcards
  add column learning_steps smallint not null default 0 check (learning_steps between 0 and 20);
