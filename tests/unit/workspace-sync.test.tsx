// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React, { useLayoutEffect } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  WorkspaceProvider,
  useWorkspace,
} from "@/features/workspace/provider";
import { localDB } from "@/lib/local/database";
import type { Row } from "@/types/workspace";

const org = "10000000-0000-4000-8000-000000000001";
const user = "20000000-0000-4000-8000-000000000001";
type Args = {
  p_table: string;
  p_row: Row;
  p_expected_revision: number;
  p_operation_id: string;
};
type Reply = {
  data: unknown;
  error: null | { message: string };
  status: number;
};
// A tiny revision-aware server; tests can hold a table read or an RPC open.
const server = vi.hoisted(() => ({
  documents: new Map<string, Record<string, unknown>>(),
  calls: [] as string[],
  onRead: null as null | (() => Promise<void>),
  onApply: null as null | ((row: { id: string }) => Promise<void | string>),
}));

vi.mock("next/navigation", () => {
  const router = { replace: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: user, email: "a@b.c" } } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
    from: (table: string) => {
      const query = {
        select: () => query,
        or: () => query,
        order: () => query,
        eq: () =>
          table === "organization_members"
            ? Promise.resolve({
                data: [
                  { role: "owner", organization_id: org, organizations: { id: org } },
                ],
                error: null,
              })
            : query,
        range: async () => {
          if (table !== "tactic_documents") return { data: [], error: null };
          const data = [...server.documents.values()];
          await server.onRead?.();
          return { data, error: null };
        },
      };
      return query;
    },
    rpc: async (_name: string, args: Args): Promise<Reply> => {
      const rejected = await server.onApply?.(args.p_row);
      if (rejected)
        return { data: null, error: { message: rejected }, status: 400 };
      server.calls.push(String(args.p_row.title));
      server.documents.set(args.p_row.id, args.p_row);
      return {
        data: { status: "applied", row: args.p_row },
        error: null,
        status: 200,
      };
    },
  }),
}));

let w: ReturnType<typeof useWorkspace>;
const Probe = () => {
  const value = useWorkspace();
  useLayoutEffect(() => {
    w = value;
  });
  return null;
};
const gate = () => {
  let open = () => {};
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open };
};
const titles = () => w.list("tactic_documents").map((r) => r.title);
const settle = (ms = 30) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

beforeEach(async () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  Object.assign(server, { calls: [], onRead: null, onApply: null });
  server.documents.clear();
  await Promise.all([localDB.records.clear(), localDB.operations.clear()]);
  render(
    <WorkspaceProvider>
      <Probe />
    </WorkspaceProvider>,
  );
  await waitFor(() => expect(w.ready).toBe(true));
  await settle();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps a change saved while a refresh is reading older server data", async () => {
  const read = gate();
  server.onRead = () => read.wait;
  let refresh!: Promise<void>;
  act(() => void (refresh = w.reload()));
  await settle();
  await act(async () => void (await w.save("tactic_documents", { title: "Draft" })));
  await settle();
  server.onRead = null;
  await act(async () => {
    read.open();
    await refresh;
    await w.flush();
  });
  expect(titles()).toEqual(["Draft"]);
  expect(server.calls).toEqual(["Draft"]);
  expect(w.pending).toHaveLength(0);
});

it("flush waits for changes queued while another pass is running", async () => {
  const first = gate();
  server.onApply = (row) =>
    (row as Row).title === "First" ? first.wait : Promise.resolve();
  await act(async () => void (await w.save("tactic_documents", { title: "First" })));
  await settle();
  await act(async () => void (await w.save("tactic_documents", { title: "Second" })));
  let done = false;
  const barrier = Promise.all([w.flush(), w.flush()]).then(() => (done = true));
  await settle();
  expect(done).toBe(false);
  await act(async () => {
    first.open();
    await barrier;
  });
  expect(server.calls).toEqual(["First", "Second"]);
  expect(w.pending).toHaveLength(0);
});

it("resends a rejected insert ahead of the changes queued after it", async () => {
  let reject = true;
  server.onApply = async (row) => {
    if (reject && (row as Row).title === "Parent") return "Write denied";
  };
  const parent = await act(() => w.save("tactic_documents", { title: "Parent" }));
  await act(async () => void (await w.save("tactic_documents", { title: "Child" })));
  await act(() => w.flush());
  expect(server.calls).toEqual([]);
  expect(w.pending.map((op) => op.error)).toEqual(["Write denied", undefined]);
  reject = false;
  const failed = w.pending.find((op) => op.row.id === parent.id)!;
  await act(async () => {
    await w.resolve(failed.id, "local");
    await w.flush();
  });
  expect(server.calls).toEqual(["Parent", "Child"]);
});
