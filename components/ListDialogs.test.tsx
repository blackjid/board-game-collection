import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  CreateListDialog,
  EditListDialog,
  DeleteListDialog,
  DuplicateListDialog,
  ShareListDialog,
} from "./ListDialogs";

// Mock next/navigation
const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    refresh: mockRefresh,
  }),
}));

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("ListDialogs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  // ============================================================================
  // CreateListDialog
  // ============================================================================

  describe("CreateListDialog", () => {
    it("should render dialog when open", () => {
      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      expect(screen.getByText("New list")).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "I choose them" })).toBeChecked();
    });

    it("should not render when closed", () => {
      render(
        <CreateListDialog open={false} onOpenChange={vi.fn()} />
      );

      expect(screen.queryByText("New list")).not.toBeInTheDocument();
    });

    it("should have name and description inputs", () => {
      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      expect(screen.getByLabelText("Name")).toBeInTheDocument();
      expect(screen.getByLabelText("Description (optional)")).toBeInTheDocument();
    });

    it("should disable Create button when name is empty", () => {
      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      const createButton = screen.getByRole("button", { name: "Create list" });
      expect(createButton).toBeDisabled();
    });

    it("should enable Create button when name is provided", () => {
      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "My List" } });

      const createButton = screen.getByRole("button", { name: "Create list" });
      expect(createButton).not.toBeDisabled();
    });

    it("should call API when Create is clicked", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: { id: "1", name: "My List" } }),
      });

      const onOpenChange = vi.fn();
      render(
        <CreateListDialog open={true} onOpenChange={onOpenChange} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "My List" } });

      const createButton = screen.getByRole("button", { name: "Create list" });
      fireEvent.click(createButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/collections",
          expect.objectContaining({
            method: "POST",
            body: expect.stringContaining("My List"),
          })
        );
      });
    });

    it("should call onOpenChange(false) when Cancel clicked", () => {
      const onOpenChange = vi.fn();
      render(
        <CreateListDialog open={true} onOpenChange={onOpenChange} />
      );

      const cancelButton = screen.getByRole("button", { name: "Cancel" });
      fireEvent.click(cancelButton);

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("should call onCreated callback when provided", async () => {
      const createdList = { id: "1", name: "New List", slug: null, description: null };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: createdList }),
      });

      const onCreated = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <CreateListDialog open={true} onOpenChange={onOpenChange} onCreated={onCreated} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "New List" } });

      const createButton = screen.getByRole("button", { name: "Create list" });
      fireEvent.click(createButton);

      await waitFor(() => {
        expect(onCreated).toHaveBeenCalledWith(createdList);
        expect(onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it("should navigate when no onCreated callback", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: { id: "123", name: "New List", slug: "new-list" } }),
      });

      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "New List" } });

      const createButton = screen.getByRole("button", { name: "Create list" });
      fireEvent.click(createButton);

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith("/lists/new-list");
        expect(mockRefresh).toHaveBeenCalled();
      });
    });

    it("should save when its form is submitted", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: { id: "1", name: "Quick List" } }),
      });

      render(
        <CreateListDialog open={true} onOpenChange={vi.fn()} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "Quick List" } });
      fireEvent.submit(nameInput.closest("form")!);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalled();
      });
    });
  });

  // ============================================================================
  // EditListDialog
  // ============================================================================

  describe("EditListDialog", () => {
    const mockList = {
      id: "1",
      name: "Test List",
      slug: null,
      description: "A test description",
    };

    it("should render dialog when open", () => {
      render(
        <EditListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      expect(screen.getByText("Edit list")).toBeInTheDocument();
    });

    it("should populate form with list data", () => {
      render(
        <EditListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      expect(screen.getByDisplayValue("Test List")).toBeInTheDocument();
      expect(screen.getByDisplayValue("A test description")).toBeInTheDocument();
    });

    it("should call API when Save is clicked", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: mockList }),
      });

      const onOpenChange = vi.fn();
      render(
        <EditListDialog open={true} onOpenChange={onOpenChange} list={mockList} />
      );

      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
      const saveButton = screen.getByRole("button", { name: "Save" });
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/collections/1",
          expect.objectContaining({
            method: "PATCH",
          })
        );
      });
    });

    it("should call onUpdated callback when provided", async () => {
      const updatedList = { ...mockList, name: "Updated List" };
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ collection: updatedList }),
      });

      const onUpdated = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <EditListDialog
          open={true}
          onOpenChange={onOpenChange}
          list={mockList}
          onUpdated={onUpdated}
        />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "Updated List" } });

      const saveButton = screen.getByRole("button", { name: "Save" });
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(onUpdated).toHaveBeenCalledWith(updatedList);
        expect(mockRefresh).toHaveBeenCalled();
      });
    });

    it.each([
      ["/lists/old", ["/lists/new"]],
      ["/game/1", undefined],
    ])("follows a new address only from the list itself (%s)", async (page, target) => {
      window.history.replaceState(null, "", page);
      const list = { ...mockList, slug: "old" };
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ collection: { ...list, slug: "new" } }) });
      render(<EditListDialog open onOpenChange={vi.fn()} list={list} />);
      fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "New" } });
      fireEvent.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
      expect(mockReplace.mock.calls[0]).toEqual(target);
      expect(mockPush).not.toHaveBeenCalled();
      window.history.replaceState(null, "", "/");
    });

    it("should disable Save button when name is empty", () => {
      render(
        <EditListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      const nameInput = screen.getByLabelText("Name");
      fireEvent.change(nameInput, { target: { value: "" } });

      const saveButton = screen.getByRole("button", { name: "Save" });
      expect(saveButton).toBeDisabled();
    });
  });

  // ============================================================================
  // DeleteListDialog
  // ============================================================================

  describe("DeleteListDialog", () => {
    const mockList = {
      id: "1",
      name: "List to Delete",
      slug: null,
      description: null,
    };

    it("should render dialog when open", () => {
      render(
        <DeleteListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      expect(screen.getByRole("heading", { name: "Delete list" })).toBeInTheDocument();
    });

    it("should show list name in confirmation message", () => {
      render(
        <DeleteListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      expect(screen.getByText(/List to Delete/)).toBeInTheDocument();
    });

    it("should call API when Delete is clicked", async () => {
      mockFetch.mockResolvedValueOnce({ ok: true });

      const onOpenChange = vi.fn();
      render(
        <DeleteListDialog open={true} onOpenChange={onOpenChange} list={mockList} />
      );

      const deleteButton = screen.getByRole("button", { name: "Delete list" });
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/collections/1",
          expect.objectContaining({
            method: "DELETE",
          })
        );
      });
    });

    it("should call onDeleted callback when provided", async () => {
      mockFetch.mockResolvedValueOnce({ ok: true });

      const onDeleted = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <DeleteListDialog
          open={true}
          onOpenChange={onOpenChange}
          list={mockList}
          onDeleted={onDeleted}
        />
      );

      const deleteButton = screen.getByRole("button", { name: "Delete list" });
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(onDeleted).toHaveBeenCalled();
        expect(onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it("should navigate when no onDeleted callback", async () => {
      mockFetch.mockResolvedValueOnce({ ok: true });

      render(
        <DeleteListDialog open={true} onOpenChange={vi.fn()} list={mockList} />
      );

      const deleteButton = screen.getByRole("button", { name: "Delete list" });
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith("/");
        expect(mockRefresh).toHaveBeenCalled();
      });
    });

    it("should close when Cancel is clicked", () => {
      const onOpenChange = vi.fn();
      render(
        <DeleteListDialog open={true} onOpenChange={onOpenChange} list={mockList} />
      );

      const cancelButton = screen.getByRole("button", { name: "Cancel" });
      fireEvent.click(cancelButton);

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("should not call API when list is null", async () => {
      render(
        <DeleteListDialog open={true} onOpenChange={vi.fn()} list={null} />
      );

      const deleteButton = screen.getByRole("button", { name: "Delete list" });
      fireEvent.click(deleteButton);

      // Give it a moment to potentially call fetch
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});


// ============================================================================
// Form state across parent re-renders
// ============================================================================

describe("ListDialogs re-renders and partial updates", () => {
  // A new object every call, like the parents build it
  const list = () => ({
    id: "l1",
    name: "My List",
    slug: "my-list",
    description: "Keep me",
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ collection: list() }),
    });
  });

  it.each([
    ["Edit", EditListDialog, "Name"],
    ["Duplicate", DuplicateListDialog, "New list name"],
  ])("%s keeps typed text when the parent re-renders", (_, Component, label) => {
    const { rerender } = render(
      <Component open onOpenChange={vi.fn()} list={list()} />
    );
    fireEvent.change(screen.getByLabelText(label), { target: { value: "Typed" } });
    rerender(<Component open onOpenChange={vi.fn()} list={list()} />);
    expect(screen.getByLabelText(label)).toHaveValue("Typed");
  });

  it("Edit starts from fresh values when reopened", () => {
    const { rerender } = render(
      <EditListDialog open onOpenChange={vi.fn()} list={list()} />
    );
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Typed" } });
    rerender(<EditListDialog open={false} onOpenChange={vi.fn()} list={list()} />);
    rerender(<EditListDialog open onOpenChange={vi.fn()} list={list()} />);
    expect(screen.getByLabelText("Name")).toHaveValue("My List");
  });

  it("Edit sends only the changed fields", async () => {
    render(<EditListDialog open onOpenChange={vi.fn()} list={list()} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ name: "Renamed" });
  });

  it("Edit saves nothing when nothing changed", () => {
    const onOpenChange = vi.fn();
    render(<EditListDialog open onOpenChange={onOpenChange} list={list()} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mockFetch).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Share keeps a newly generated link when the parent re-renders", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ shareToken: "tok" }),
    });
    const { rerender } = render(
      <ShareListDialog open onOpenChange={vi.fn()} list={list()} />
    );
    fireEvent.click(screen.getByRole("radio", { name: "With the link" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByDisplayValue(/\/lists\/my-list\?token=tok$/);
    rerender(<ShareListDialog open onOpenChange={vi.fn()} list={list()} />);
    expect(screen.getByDisplayValue(/token=tok$/)).toBeInTheDocument();
  });

  it("Share picks up a token that arrives after reopening", () => {
    const props = { onOpenChange: vi.fn() };
    const { rerender } = render(
      <ShareListDialog open {...props} list={list()} />
    );
    rerender(<ShareListDialog open={false} {...props} list={list()} />);
    // Reopened before the refresh landed, then it lands
    rerender(<ShareListDialog open {...props} list={list()} />);
    rerender(
      <ShareListDialog open {...props} list={{ ...list(), shareToken: "tok" }} />
    );

    expect(screen.getByDisplayValue(/token=tok$/)).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "With the link" })
    ).toBeChecked();
  });
});

describe("ListDialogs wishlists", () => {
  const sentBody = () => JSON.parse(mockFetch.mock.calls[0][1].body);

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ collection: { id: "1", slug: "gifts" } }) });
  });

  it("creates one, and only from chosen games", async () => {
    render(<CreateListDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Gifts" } });
    fireEvent.click(screen.getByRole("switch", { name: "Wishlist" }));

    fireEvent.click(screen.getByRole("radio", { name: "A rule chooses" }));
    expect(screen.queryByRole("switch", { name: "Wishlist" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "I choose them" }));

    fireEvent.click(screen.getByRole("button", { name: "Create list" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(sentBody()).toMatchObject({ name: "Gifts", isWishlist: true });
  });

  it("turns a list into one", async () => {
    const list = { id: "1", name: "Gifts", slug: "gifts", description: null, type: "manual" };
    render(<EditListDialog open onOpenChange={vi.fn()} list={list} />);
    fireEvent.click(screen.getByRole("switch", { name: "Wishlist" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(sentBody()).toEqual({ isWishlist: true });
  });
});
