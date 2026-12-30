import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageHeader } from "./PageHeader";
import { Sidebar, SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { SidebarHeaderButtons } from "./SidebarHeaderButtons";
import { stubBrowser } from "@/test/http";

const view = (header: React.ReactNode) =>
  render(
    <SidebarProvider>
      <Sidebar>
        <SidebarHeaderButtons />
      </Sidebar>
      <SidebarInset>{header}</SidebarInset>
    </SidebarProvider>
  );

const triggers = () => screen.queryAllByRole("button", { name: "Toggle sidebar" });

describe("PageHeader", () => {
  beforeEach(() => stubBrowser());

  it("has the title as h1, the count and a named back link", () => {
    const title = "Two player games for the holidays";
    view(<PageHeader title={title} count={99} back={{ href: "/stats", label: "Statistics" }} />);

    expect(screen.getByRole("heading", { level: 1, name: title })).toHaveAttribute("title", title);
    expect(screen.getByText("99")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Statistics" })).toHaveAttribute("href", "/stats");
  });

  it("has the sidebar trigger unless told not to", () => {
    const { unmount } = view(<PageHeader title="Games" />);
    expect(triggers()).toHaveLength(2);
    unmount();

    view(<PageHeader title="Games" showSidebarTrigger={false} />);
    expect(triggers()).toHaveLength(1);
  });

  it("keeps focus on a trigger as the sidebar collapses and expands", () => {
    view(<PageHeader title="Games" />);
    const [inSidebar, inHeader] = triggers();

    inSidebar.focus();
    fireEvent.click(inSidebar);
    expect(inHeader).toHaveFocus();

    fireEvent.click(inHeader);
    expect(inSidebar).toHaveFocus();
  });

  it("does not take focus from the page on Ctrl+B", () => {
    view(
      <PageHeader title="Games">
        <button>Filter</button>
      </PageHeader>
    );
    const filter = screen.getByRole("button", { name: "Filter" });
    filter.focus();
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(filter).toHaveFocus();
  });
});
