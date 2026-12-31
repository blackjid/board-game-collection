import { fireEvent, screen } from "@testing-library/react";

/** Types a name in the play form's "Add player" and takes what `option` says, a guest by default */
export function addPlayer(name: string, option = `Add "${name}" as guest`) {
  fireEvent.click(screen.getByRole("combobox", { name: "Add player" }));
  fireEvent.change(screen.getByPlaceholderText("Search players..."), { target: { value: name } });
  fireEvent.click(screen.getByRole("option", { name: option }));
}
