// The places where Base UI behaves differently from what the app relies on
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pickOption } from "@/test/pick-option";

describe("Button", () => {
  it("still submits its form when no type is given", () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Save</Button>
      </form>
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalled();
  });

  it("stays a link when it renders one", () => {
    render(<Button render={<a href="/plays" />}>Plays</Button>);
    const link = screen.getByRole("link", { name: "Plays" });
    expect(link).toHaveAttribute("href", "/plays");
    expect(link).not.toHaveAttribute("type");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Select", () => {
  const items = [
    { value: "daily", label: "Every day" },
    { value: "weekly", label: "Every week" },
  ];

  it("shows the label, not the value, and reports only a change", async () => {
    const onValueChange = vi.fn();
    render(
      <Select items={items} value="daily" onValueChange={onValueChange}>
        <SelectTrigger aria-label="Schedule">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
    const box = screen.getByRole("combobox", { name: "Schedule" });
    expect(box).toHaveTextContent("Every day");

    fireEvent.click(box);
    pickOption(await screen.findByRole("option", { name: "Every day" }));
    expect(onValueChange).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

    fireEvent.click(box);
    pickOption(await screen.findByRole("option", { name: "Every week" }));
    expect(onValueChange).toHaveBeenCalledWith("weekly", expect.anything());
  });
});

it("an AlertDialog action leaves closing to its handler", () => {
  const onClick = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <AlertDialog open onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogTitle>Sure?</AlertDialogTitle>
        <AlertDialogAction onClick={onClick}>Delete</AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(onClick).toHaveBeenCalled();
  expect(onOpenChange).not.toHaveBeenCalled();
});

it("a menu checkbox item closes its menu", async () => {
  const onCheckedChange = vi.fn();
  render(
    <DropdownMenu>
      <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuCheckboxItem checked={false} onCheckedChange={onCheckedChange}>
          Grouped
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Grouped" }));
  expect(onCheckedChange).toHaveBeenCalledWith(true, expect.anything());
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
});

it("a Checkbox toggles once from its label, and the row sees one click", () => {
  const onCheckedChange = vi.fn();
  const onRowClick = vi.fn();
  render(
    <div onClick={onRowClick}>
      <Checkbox id="never" onCheckedChange={onCheckedChange} />
      <label htmlFor="never">Never played</label>
    </div>
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Never played" }));
  expect(onCheckedChange).toHaveBeenCalledTimes(1);
  expect(onRowClick).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Never played"));
  expect(onCheckedChange).toHaveBeenCalledTimes(2);
});

it("a click on the trigger of an open context menu does nothing", async () => {
  const onClick = vi.fn();
  render(
    <ContextMenu>
      <ContextMenuTrigger onClick={onClick}>Row</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>Edit</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
  const row = screen.getByText("Row");
  fireEvent.click(row);
  expect(onClick).toHaveBeenCalledTimes(1);

  // What lifting the finger after a long press does
  fireEvent.contextMenu(row);
  await screen.findByRole("menu");
  fireEvent.click(row);
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("menu")).toBeInTheDocument();
});

it("a context menu trigger still clicks when its tooltip is open", () => {
  const onClick = vi.fn();
  render(
    <ContextMenu>
      {/* A tooltip on the same element marks it with data-popup-open too */}
      <ContextMenuTrigger data-popup-open="" onClick={onClick}>Row</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>Edit</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );

  fireEvent.click(screen.getByText("Row"));
  expect(onClick).toHaveBeenCalledTimes(1);
});
