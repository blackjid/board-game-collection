import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useConfirm } from "./useConfirm";

function Harness({ onAnswer }: { onAnswer: (answer: boolean) => void }) {
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <button
        onClick={async () =>
          onAnswer(await confirm({ title: "Delete it?", confirmLabel: "Delete", destructive: true }))
        }
      >
        Ask
      </button>
      {dialog}
    </>
  );
}

const ask = () => {
  const onAnswer = vi.fn();
  const view = render(<Harness onAnswer={onAnswer} />);
  fireEvent.click(screen.getByText("Ask"));
  return { onAnswer, ...view };
};

describe("useConfirm", () => {
  it.each([
    ["Delete", true],
    ["Cancel", false],
  ])("resolves %s as %s and closes", async (button, answer) => {
    const { onAnswer } = ask();

    fireEvent.click(screen.getByRole("button", { name: button }));

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(answer));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("treats Escape as no", async () => {
    const { onAnswer } = ask();

    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(false));
  });

  it("answers no when the component goes away", async () => {
    const { onAnswer, unmount } = ask();

    unmount();

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(false));
  });
});
