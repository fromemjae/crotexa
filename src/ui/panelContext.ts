import { createContext, useContext } from "react";

/** Where the side panel is, for anything that lays out around it. Provided by PanelShell. */
export type PanelState = {
  /** The panel sits beside the page. False on phones, and on screens without it (review, quiz, sign-in). */
  docked: boolean;
  /** Opens the panel as a drawer (phones and tablets) */
  openDrawer: () => void;
};

export const PanelContext = createContext<PanelState>({ docked: false, openDrawer: () => {} });
export const usePanel = () => useContext(PanelContext);
