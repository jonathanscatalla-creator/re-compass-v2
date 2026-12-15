import type { ScreeningResult } from "@/lib/types";

export interface HorizonScreeningUiState {
  drawMode: "none" | "polygon" | "point";
  draftVertices: [number, number][];
  screeningResult: ScreeningResult | null;
}

/**
 * Clears active drawing geometry and resets screening state predictably.
 * If the cleared screening matches the screening attached to Aura Notebook,
 * returns true so callers can clear `activeScreening` as well.
 */
export function resetScreeningOnClear(
  currentScreening: ScreeningResult | null,
  activeNotebookScreening: ScreeningResult | null
): {
  nextUi: HorizonScreeningUiState;
  shouldClearNotebookScreening: boolean;
} {
  const shouldClearNotebookScreening = Boolean(
    activeNotebookScreening &&
      (!currentScreening || activeNotebookScreening.id === currentScreening.id)
  );
  return {
    nextUi: {
      drawMode: "none",
      draftVertices: [],
      screeningResult: null,
    },
    shouldClearNotebookScreening,
  };
}

/**
 * Predictably resets active Horizon screening / in-progress polygon draft when
 * visible spatial layers change so stale overlap findings are not displayed over
 * a newly toggled layer configuration.
 */
export function resetScreeningOnLayerSwitch(
  current: HorizonScreeningUiState
): HorizonScreeningUiState {
  if (current.drawMode === "none" && current.draftVertices.length === 0 && !current.screeningResult) {
    return current;
  }
  return {
    drawMode: "none",
    draftVertices: [],
    screeningResult: null,
  };
}
