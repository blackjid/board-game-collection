import { fireEvent } from "@testing-library/react";

/** Choose a Select option as a mouse does: Base UI ignores a click with no press before it */
export function pickOption(option: Element) {
  fireEvent.pointerDown(option);
  fireEvent.click(option);
}
