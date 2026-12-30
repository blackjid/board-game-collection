import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { ProfileClient } from "./ProfileClient";
import { SidebarProvider } from "@/components/ui/sidebar";
import { failure, stubBrowser, stubFetch } from "@/test/http";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const renderPage = (otherSessions = 0) =>
  render(
    <SidebarProvider>
      <ProfileClient userId="u1" name="Ann" email="ann@x.com" role="user" otherSessions={otherSessions} />
    </SidebarProvider>
  );

const fillPassword = (confirm = "the new password") => {
  type("Current password", "the old password");
  type("New password", "the new password");
  type("Confirm new password", confirm);
  click("Change password");
};

describe("ProfileClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubBrowser();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends both passwords and empties the form", async () => {
    const fetchMock = stubFetch();
    renderPage();

    fillPassword();

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/profile/password");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      currentPassword: "the old password",
      newPassword: "the new password",
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("shows why it failed and keeps what was typed", async () => {
    stubFetch({ "POST /api/auth/profile/password": failure("Current password is incorrect", 400) });
    renderPage();

    fillPassword();

    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect");
    expect(screen.getByLabelText("New password")).toHaveValue("the new password");
  });

  it("sends nothing when the new passwords differ", async () => {
    const fetchMock = stubFetch();
    renderPage();

    fillPassword("a different password");

    expect(await screen.findByRole("alert")).toHaveTextContent("do not match");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers to sign out other devices only when there are some", async () => {
    const fetchMock = stubFetch();
    const { unmount } = renderPage();
    expect(screen.queryByRole("button", { name: "Sign out other devices" })).toBeNull();
    unmount();

    renderPage(2);
    expect(screen.getByText("2 other active sessions.")).toBeInTheDocument();
    click("Sign out other devices");

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/profile/sessions", { method: "DELETE" });
  });
});
