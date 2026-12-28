// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Playlists } from "@/components/workspace/meetings";
import { WorkspaceShell } from "@/components/workspace/shell";

const push = vi.hoisted(() => vi.fn());
const workspace = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/overview",
}));
vi.mock("@/components/workspace/provider", () => ({
  useWorkspace: () => ({
    t: (_ar: string, en: string) => en,
    list: (table: string) =>
      table === "playlists"
        ? [
            { id: "a", title: "Attack" },
            { id: "b", title: "Defense" },
          ]
        : [],
    lang: "en",
    role: "owner",
    online: true,
    org: "",
    orgs: [],
    pending: [],
    error: "",
    ready: true,
    account: { name: "", email: "", initials: "" },
    ...workspace.current,
  }),
}));
afterEach(() => {
  cleanup();
  push.mockClear();
  workspace.current = {};
});

it("opens the chosen playlist from another playlist's page", () => {
  render(<Playlists id="a" />);
  const picker = screen.getByRole("combobox", { name: "Playlist" });
  fireEvent.change(picker, { target: { value: "b" } });
  expect(push).toHaveBeenCalledWith("/playlists/b");
});

it("offers to create an organization only once loading found none", () => {
  const form = () => screen.queryByText("Create organization");
  const view = (state: Record<string, unknown>) => {
    workspace.current = state;
    cleanup();
    render(<WorkspaceShell>content</WorkspaceShell>);
  };
  view({ ready: false });
  expect(form()).toBeNull();
  expect(screen.getByText("Loading workspace…")).toBeTruthy();
  view({ ready: false, error: "Lookup failed" });
  expect(form()).toBeNull();
  expect(screen.queryByText("Loading workspace…")).toBeNull();
  expect(screen.getByText("Lookup failed")).toBeTruthy();
  view({ ready: true });
  expect(form()).toBeTruthy();
});
