"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { closePeriodInput, substitutionInput, syncResponse } from "@/features/analysis/contracts";
import { parseWorkspaceBackup } from "./backup";
import { shouldRetrySync } from "./sync-errors";
import { clearOfflineBench, readOfflineBench, type OfflineBenchGrant } from "./offline-bench";
import { accountIdentity, type AccountIdentity } from "./header-context";
import { accountProfileInput } from "./profile-input";
import { identityImageSource } from "@/lib/brand/identity-image";
import { releaseLocalSources } from "@/lib/video/local-sources";
import { canDelete, canWrite } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/client";
import { localDB, recordKey, type Operation } from "@/lib/local/database";
import {
  tables,
  validateRow,
  n,
  s,
  type Row,
  type Rows,
  type Table,
} from "@/types/workspace";
type Context = {
  rows: Rows;
  org: string;
  user: string;
  account: AccountIdentity;
  updateProfile: (name: string, avatarUrl: string) => Promise<void>;
  role: string;
  orgs: Row[];
  lang: "ar" | "en";
  ready: boolean;
  online: boolean;
  error: string;
  syncNotice: string;
  dismissSyncNotice: () => void;
  pending: Operation[];
  source: string;
  t: (ar: string, en: string) => string;
  list: (table: Table) => Row[];
  save: (table: Table, row: Partial<Row>, remove?: boolean) => Promise<Row>;
  direct: (table: Table, row: Record<string, unknown>) => Promise<void>;
  substitute: (row: Row) => Promise<void>;
  closePeriod: (input: { analysis_session_id: string; match_id: string; period: number; end_clock_ms: number }) => Promise<number>;
  selectOrg: (org: string) => void;
  setLang: (lang: "ar" | "en") => void;
  reload: () => Promise<void>;
  flush: () => Promise<void>;
  resolve: (id: string, choice: "server" | "local") => Promise<void>;
  backup: () => Promise<void>;
  restore: (file: File) => Promise<void>;
  createOrg: (name: string, slug: string) => Promise<void>;
  logout: (options?: { clearLocal?: boolean }) => Promise<void>;
};
const WorkspaceContext = createContext<Context | null>(null);
export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace provider missing");
  return value;
}
let order = 0;
export function WorkspaceProvider({ children, offlineBench }: {
  children: React.ReactNode;
  offlineBench?: OfflineBenchGrant;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Rows>({}),
    [org, setOrg] = useState(""),
    [user, setUser] = useState(""),
    [account, setAccount] = useState<AccountIdentity>({
      name: "",
      email: "",
      initials: "",
    }),
    [role, setRole] = useState("viewer"),
    [orgs, setOrgs] = useState<Row[]>([]);
  const [lang, setLang] = useState<"ar" | "en">("ar"),
    [ready, setReady] = useState(false),
    [online, setOnline] = useState(true),
    [error, setError] = useState(""),
    [syncNotice, setSyncNotice] = useState(""),
    [pending, setPending] = useState<Operation[]>([]),
    [source, setSource] = useState("");
  const client = useRef<ReturnType<typeof createClient> | null>(null),
    // Sync passes and full reloads never overlap: a pass waits for reloads
    // that already started, and callers of flush() share one follow-up pass.
    running = useRef<Promise<void> | null>(null),
    followUp = useRef<Promise<void> | null>(null),
    reloads = useRef<Promise<unknown>>(Promise.resolve()),
    refreshNeeded = useRef(false),
    transientError = useRef(""),
    syncNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    retries = useRef(new Map<string, number>()),
    languageLoaded = useRef(false),
    identity = useRef(""),
    rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const scope = user && org ? `${user}:${org}` : "";
  useEffect(() => () => releaseLocalSources(scope), [scope]);
  const readLocal = useCallback(async () => {
    if (!scope) return;
    const records = await localDB.records
      .where("scope")
      .equals(scope)
      .toArray();
    const next: Rows = {};
    for (const r of records) (next[r.table] ??= []).push(r.row);
    if (identity.current === scope) {
      rowsRef.current = next;
      setRows(next);
      setPending(
        await localDB.operations
          .where("scope")
          .equals(scope)
          .sortBy("queuedAt"),
      );
    }
  }, [scope]);
  const offlineSessionNeedsVerification = useRef(false);
  const pullServer = useCallback(async () => {
    const c = client.current;
    if (!c || !scope) return;
    try {
      await readLocal();
      setSource("local");
      if (!navigator.onLine || offlineSessionNeedsVerification.current) return;
      const ops = await localDB.operations
        .where("scope")
        .equals(scope)
        .toArray();
      const dirty = new Set(ops.map((o) => `${o.table}:${o.row.id}`));
      const results = await Promise.all(
        tables.map(async (table) => {
          const items: Row[] = [];
          for (let offset = 0; ; offset += 500) {
            let query = c.from(table).select("*");
            query =
              table === "tactical_terms"
                ? query.or(`organization_id.is.null,organization_id.eq.${org}`)
                : query.eq("organization_id", org);
            const { data, error: e } = await query
              .order("id")
              .range(offset, offset + 499);
            if (e) throw new Error(`${table}: ${e.message}`);
            items.push(...(data as Row[]));
            if (data.length < 500) break;
          }
          return { table, items };
        }),
      );
      if (identity.current !== scope) return;
      await localDB.transaction(
        "rw",
        localDB.records,
        localDB.operations,
        async () => {
          const latest = await localDB.operations
            .where("scope")
            .equals(scope)
            .toArray();
          for (const op of latest) dirty.add(`${op.table}:${op.row.id}`);
          // The substitution RPC also updates intervals. Keep those optimistic
          // changes while an older server snapshot is being merged.
          const substitutions = [...ops, ...latest].filter(
            (op) => op.rpc === "record_substitution",
          );
          const periodCloses = [...ops, ...latest].filter(
            (op) => op.rpc === "close_period_intervals",
          );
          for (const { table, items } of results) {
            const existing = await localDB.records
              .where("[scope+table]")
              .equals([scope, table])
              .toArray();
            if (table === "on_court_intervals") {
              for (const { row } of existing) {
                if (
                  substitutions.some(({ row: change }) =>
                    row.id === change.id ||
                    (row.analysis_session_id === change.analysis_session_id &&
                      row.team_id === change.team_id &&
                      row.player_id === change.out_player_id &&
                      row.period === change.period &&
                      row.end_clock_ms === change.clock_ms),
                  ) ||
                  periodCloses.some(({ row: close }) =>
                    row.analysis_session_id === close.analysis_session_id &&
                    row.period === close.period &&
                    row.end_clock_ms === close.end_clock_ms,
                  )
                ) dirty.add(`${table}:${row.id}`);
              }
            }
            const ids = new Set(items.map((r) => r.id));
            for (const r of existing)
              if (!ids.has(r.row.id) && !dirty.has(`${table}:${r.row.id}`))
                await localDB.records.delete(r.key);
            for (const row of items)
              if (!dirty.has(`${table}:${row.id}`))
                await localDB.records.put({
                  key: recordKey(scope, table, row.id),
                  scope,
                  table,
                  row,
                });
          }
        },
      );
      await readLocal();
      if (identity.current === scope) {
        setSource("server");
        setError("");
      }
    } catch (e) {
      if (identity.current === scope)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (identity.current === scope) setReady(true);
    }
  }, [scope, org, readLocal]);
  const dismissSyncNotice = useCallback(() => {
    if (syncNoticeTimer.current) {
      clearTimeout(syncNoticeTimer.current);
      syncNoticeTimer.current = null;
    }
    setSyncNotice("");
  }, []);
  const showSyncNotice = useCallback((message: string) => {
    if (syncNoticeTimer.current) clearTimeout(syncNoticeTimer.current);
    setSyncNotice(message);
    syncNoticeTimer.current = setTimeout(() => {
      syncNoticeTimer.current = null;
      setSyncNotice("");
    }, 4500);
  }, []);
  useEffect(() => () => {
    if (syncNoticeTimer.current) clearTimeout(syncNoticeTimer.current);
  }, []);
  const reload = useCallback(() => {
    const run = pullServer();
    reloads.current = Promise.all([reloads.current, run]);
    return run;
  }, [pullServer]);
  const pushPending = useCallback(async () => {
    const c = client.current;
    if (!c || !scope || !navigator.onLine || offlineSessionNeedsVerification.current) return;
    // An operation synced between a reload's fetch and its merge would be
    // overwritten by the older server copy, so let reloads finish first.
    let seen: Promise<unknown>;
    do {
      seen = reloads.current;
      await seen;
    } while (seen !== reloads.current);
    let synced = 0;
    try {
      const ops = await localDB.operations
        .where("scope")
        .equals(scope)
        .sortBy("queuedAt");
      for (const op of ops) {
        if (identity.current !== scope) break;
        if (op.error) break;
        const {
          data,
          error: e,
          status,
        } = op.rpc
          ? await c.rpc(op.rpc, { p_row: op.row })
          : await c.rpc("apply_workspace_change", {
              p_table: op.table,
              p_row: op.row,
              p_expected_revision: op.expected,
              p_operation_id: op.id,
              p_delete: op.remove,
            });
        if (identity.current !== scope) break;
        if (e) {
          const attempts = (retries.current.get(op.id) ?? 0) + 1;
          if (shouldRetrySync(status, e, attempts)) {
            retries.current.set(op.id, attempts);
            transientError.current = e.message;
          } else {
            retries.current.delete(op.id);
            await localDB.operations.update(op.id, { error: e.message });
          }
          setError(e.message);
          break;
        }
        retries.current.delete(op.id);
        if (transientError.current) {
          const resolved = transientError.current;
          transientError.current = "";
          setError((current) => (current === resolved ? "" : current));
        }
        const reply = syncResponse.parse(data);
        if (reply.status === "conflict") {
          await localDB.operations.update(op.id, {
            error: "conflict",
            conflict: reply.server as Row | null,
          });
          break;
        }
        if (op.rpc || op.remove) refreshNeeded.current = true;
        synced += 1;
        await localDB.transaction(
          "rw",
          localDB.records,
          localDB.operations,
          async () => {
            if (identity.current !== scope) return;
            await localDB.operations.delete(op.id);
            const remains = await localDB.operations
              .where("scope")
              .equals(scope)
              .filter((o) => o.table === op.table && o.row.id === op.row.id)
              .count();
            if (!remains && !op.remove && reply.row)
              await localDB.records.put({
                key: recordKey(scope, op.table, op.row.id),
                scope,
                table: op.table,
                row: reply.row as Row,
              });
          },
        );
      }
      await readLocal();
      if (synced > 0 && identity.current === scope) {
        const remaining = await localDB.operations
          .where("scope")
          .equals(scope)
          .count();
        if (remaining === 0) {
          showSyncNotice(
            lang === "ar"
              ? `تمت مزامنة ${synced} حدثًا بنجاح ✓`
              : `Synced ${synced} changes ✓`,
          );
        }
      }
      if (refreshNeeded.current && identity.current === scope) {
        const pendingSubstitutions = await localDB.operations
          .where("scope")
          .equals(scope)
          .filter((o) => Boolean(o.rpc || o.remove))
          .count();
        if (pendingSubstitutions === 0) {
          refreshNeeded.current = false;
          await reload();
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [scope, lang, readLocal, reload, showSyncNotice]);
  // Resolves once everything queued before the call has been attempted.
  const flush = useCallback(() => {
    const start = (): Promise<void> =>
      running.current?.then(start) ??
      (running.current = pushPending().finally(() => {
        running.current = null;
      }));
    if (!running.current) return start();
    return (followUp.current ??= running.current.then(() => {
      followUp.current = null;
      return start();
    }));
  }, [pushPending]);
  const offlineBenchUser = offlineBench?.user;
  const offlineBenchOrg = offlineBench?.org;
  const offlineBenchMatch = offlineBench?.match;
  const offlineBenchRole = offlineBench?.role;
  useEffect(() => {
    const hasOfflineBench = Boolean(
      offlineBenchUser && offlineBenchOrg && offlineBenchMatch && offlineBenchRole,
    );
    client.current = createClient();
    const savedLanguage =
      localStorage.getItem("hbi-lang") === "en" ? "en" : "ar";
    queueMicrotask(() => {
      languageLoaded.current = true;
      setLang(savedLanguage);
    });
    const c = client.current;
    const offlineBoot = !navigator.onLine && hasOfflineBench;
    offlineSessionNeedsVerification.current = offlineBoot;
    if (offlineBoot) {
      queueMicrotask(() => {
        setUser(offlineBenchUser!);
        setOrg(offlineBenchOrg!);
        setRole(offlineBenchRole!);
      });
    } else void c.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        if (hasOfflineBench) {
          clearOfflineBench();
          router.replace("/login");
        } else {
          setReady(true);
        }
        return;
      }
      const prepared = readOfflineBench();
      if (prepared && prepared.user !== data.user.id) clearOfflineBench();
      setUser(data.user.id);
      setAccount(accountIdentity(data.user));
      const { data: members, error: e } = await c
        .from("organization_members")
        .select("role,organization_id,organizations(*)")
        .eq("user_id", data.user.id);
      if (e) {
        setError(e.message);
        setReady(true);
        return;
      }
      const choices = (members ?? []).map((m) => ({
        ...m.organizations,
        role: m.role,
      })) as unknown as Row[];
      setOrgs(choices);
      const saved = localStorage.getItem(`hbi-org:${data.user.id}`);
      const selected = choices.find((o) => o.id === (offlineBenchOrg ?? saved)) ?? choices[0];
      if (prepared && !choices.some((o) => o.id === prepared.org && canWrite(s(o.role), "bench_marks")))
        clearOfflineBench();
      if (selected) {
        setOrg(selected.id);
        setRole(s(selected.role));
      } else setReady(true);
    }).catch((e) => {
      setError(e instanceof Error ? e.message : String(e));
      setReady(true);
    });
    const { data: listener } = c.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && !offlineBoot) {
        clearOfflineBench();
        identity.current = "";
        rowsRef.current = {};
        retries.current.clear();
        transientError.current = "";
        setRows({});
        setPending([]);
        setUser("");
        setAccount({ name: "", email: "", initials: "" });
        setOrg("");
        setOrgs([]);
        setRole("viewer");
        setError("");
        setSource("");
        setReady(false);
        router.replace("/login");
      }
    });
    // The prepared bench asks before reloading so an open edit can be saved first.
    const net = () => setOnline(!offlineBoot && navigator.onLine);
    net();
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      listener.subscription.unsubscribe();
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, [router, offlineBenchUser, offlineBenchOrg, offlineBenchMatch, offlineBenchRole]);
  useEffect(() => {
    identity.current = scope;
    refreshNeeded.current = false;
    rowsRef.current = {};
    queueMicrotask(() => {
      setRows({});
      setPending([]);
      setReady(false);
      if (scope) {
        localStorage.setItem(`hbi-org:${user}`, org);
        void reload();
      }
    });
  }, [scope, org, user, reload]);
  useEffect(() => {
    if (online && ready) {
      void flush();
      const timer = setInterval(() => void flush(), 5000);
      return () => clearInterval(timer);
    }
  }, [online, ready, flush]);
  useEffect(() => {
    if (!languageLoaded.current) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    localStorage.setItem("hbi-lang", lang);
  }, [lang]);
  async function save(
    table: Table,
    input: Partial<Row>,
    remove = false,
  ): Promise<Row> {
    if (!scope || identity.current !== scope)
      throw new Error("Choose an organization");
    if (offlineBench && !navigator.onLine && !readOfflineBench())
      throw new Error("Reconnect to verify this device before adding changes.");
    if (!(remove ? canDelete(role, table) : canWrite(role, table)))
      throw new Error(
        remove
          ? "This role cannot delete from this collection"
          : "This role cannot edit this collection",
      );
    const id = input.id ?? crypto.randomUUID();
    const row = await localDB.transaction(
      "rw",
      localDB.records,
      localDB.operations,
      async () => {
        const stored = await localDB.records.get(recordKey(scope, table, id));
        const current =
          stored?.row ?? rowsRef.current[table]?.find((r) => r.id === id);
        const expected = n(input.revision ?? current?.revision);
        const next = validateRow(table, {
          ...current,
          ...input,
          id,
          organization_id: org,
          revision: expected + 1,
        });
        if (
          !current &&
          [
            "matches",
            "videos",
            "clips",
            "playlists",
            "reports",
            "tactic_documents",
            "presentations",
            "events",
          ].includes(table)
        )
          next.created_by = user;
        if (table === "analysis_sessions" && !current) next.analyst_id = user;
        const op: Operation = {
          id: crypto.randomUUID(),
          queuedAt: Date.now() + (++order % 1000) / 1000,
          scope,
          table,
          row: next,
          expected,
          remove,
        };
        await localDB.operations.add(op);
        if (remove) await localDB.records.delete(recordKey(scope, table, id));
        else
          await localDB.records.put({
            key: recordKey(scope, table, id),
            scope,
            table,
            row: next,
          });
        return next;
      },
    );
    await readLocal();
    void flush();
    return row;
  }
  async function direct(table: Table, row: Record<string, unknown>) {
    if (!scope || identity.current !== scope)
      throw new Error("Choose an organization");
    if (offlineBench && !navigator.onLine && !readOfflineBench())
      throw new Error("Reconnect to verify this device before adding changes.");
    if (!canWrite(role, table))
      throw new Error("This role cannot edit this collection");
    const c = client.current;
    if (!c) throw new Error("Not initialized");
    if (!navigator.onLine) throw new Error("Setup needs a connection");
    const { error: e } = await c
      .from(table)
      .upsert({ ...row, organization_id: org });
    if (e) throw new Error(e.message);
    await reload();
  }
  async function substitute(row: Row) {
    substitutionInput.parse(row);
    if (!scope || identity.current !== scope || row.organization_id !== org)
      throw new Error("Choose an organization");
    if (offlineBench && !navigator.onLine && !readOfflineBench())
      throw new Error("Reconnect to verify this device before adding changes.");
    if (!canWrite(role, "substitutions"))
      throw new Error("This role cannot substitute players");
    const intervals = rowsRef.current.on_court_intervals ?? [];
    const outgoing = intervals.find(
      (r) =>
        r.analysis_session_id === row.analysis_session_id &&
        r.team_id === row.team_id &&
        r.player_id === row.out_player_id &&
        r.period === row.period &&
        r.end_clock_ms == null,
    );
    if (
      row.out_player_id &&
      (!outgoing || n(outgoing.start_clock_ms) >= n(row.clock_ms))
    )
      throw new Error("Outgoing player has no valid open interval");
    await localDB.transaction(
      "rw",
      localDB.records,
      localDB.operations,
      async () => {
        await localDB.operations.add({
          id: crypto.randomUUID(),
          queuedAt: Date.now() + (++order % 1000) / 1000,
          scope,
          table: "substitutions",
          row,
          expected: 0,
          remove: false,
          rpc: "record_substitution",
        });
        await localDB.records.put({
          key: recordKey(scope, "substitutions", row.id),
          scope,
          table: "substitutions",
          row,
        });
        if (row.in_player_id) {
          const incoming = {
            id: row.id,
            organization_id: org,
            analysis_session_id: row.analysis_session_id,
            match_id: row.match_id,
            team_id: row.team_id,
            player_id: row.in_player_id,
            position: row.position,
            period: row.period,
            start_clock_ms: row.clock_ms,
            end_clock_ms: null,
            verified: true,
            revision: 1,
          } as Row;
          await localDB.records.put({
            key: recordKey(scope, "on_court_intervals", incoming.id),
            scope,
            table: "on_court_intervals",
            row: incoming,
          });
        }
        if (outgoing)
          await localDB.records.put({
            key: recordKey(scope, "on_court_intervals", outgoing.id),
            scope,
            table: "on_court_intervals",
            row: {
              ...outgoing,
              end_clock_ms: row.clock_ms,
              revision: n(outgoing.revision) + 1,
            },
          });
      },
    );
    await readLocal();
    void flush();
  }
  async function closePeriod(input: {
    analysis_session_id: string;
    match_id: string;
    period: number;
    end_clock_ms: number;
  }): Promise<number> {
    if (!scope || identity.current !== scope)
      throw new Error("Choose an organization");
    if (offlineBench && !navigator.onLine && !readOfflineBench())
      throw new Error("Reconnect to verify this device before adding changes.");
    if (!canWrite(role, "on_court_intervals"))
      throw new Error("This role cannot edit this collection");
    const opId = crypto.randomUUID();
    const payload = closePeriodInput.parse({
      operation_id: opId,
      organization_id: org,
      ...input,
    });
    const closedCount = await localDB.transaction(
      "rw",
      localDB.records,
      localDB.operations,
      async () => {
        const stored = await localDB.records
          .where("[scope+table]")
          .equals([scope, "on_court_intervals"])
          .toArray();
        const open = stored
          .map((item) => item.row)
          .filter(
            (v) =>
              v.analysis_session_id === payload.analysis_session_id &&
              v.period === payload.period &&
              v.end_clock_ms == null,
          );
        if (open.some((v) => n(v.start_clock_ms) >= payload.end_clock_ms))
          throw new Error(
            lang === "ar"
              ? "راجع توقيت بداية اللاعب قبل إنهاء الشوط"
              : "Check interval start before ending the period",
          );
        for (const row of open) {
          await localDB.records.put({
            key: recordKey(scope, "on_court_intervals", row.id),
            scope,
            table: "on_court_intervals",
            row: {
              ...row,
              end_clock_ms: payload.end_clock_ms,
              revision: n(row.revision) + 1,
            },
          });
        }
        await localDB.operations.add({
          id: opId,
          queuedAt: Date.now() + (++order % 1000) / 1000,
          scope,
          table: "on_court_intervals",
          row: {
            id: opId,
            ...payload,
          } as unknown as Row,
          expected: 0,
          remove: false,
          rpc: "close_period_intervals",
        });
        return open.length;
      },
    );
    await readLocal();
    void flush();
    return closedCount;
  }
  async function resolve(id: string, choice: "server" | "local") {
    let needReload = false;
    await localDB.transaction(
      "rw",
      localDB.records,
      localDB.operations,
      async () => {
        const op = await localDB.operations.get(id);
        if (!op || op.scope !== scope || identity.current !== scope) return;
        const related = await localDB.operations
          .where("scope")
          .equals(scope)
          .filter((o) => o.table === op.table && o.row.id === op.row.id)
          .toArray();
        for (const r of related) retries.current.delete(r.id);
        if (choice === "server") {
          await localDB.operations.bulkDelete(related.map((o) => o.id));
          if (op.conflict)
            await localDB.records.put({
              key: recordKey(scope, op.table, op.row.id),
              scope,
              table: op.table,
              row: op.conflict,
            });
          else if (op.error === "conflict")
            await localDB.records.delete(
              recordKey(scope, op.table, op.row.id),
            );
          else needReload = true;
        } else {
          await localDB.operations.bulkDelete(related.map((o) => o.id));
          if (op.remove && op.error === "conflict" && op.conflict === null) {
            await localDB.records.delete(
              recordKey(scope, op.table, op.row.id),
            );
            return;
          }
          const latest = await localDB.records.get(
            recordKey(scope, op.table, op.row.id),
          );
          const expected =
            op.error === "conflict" ? n(op.conflict?.revision) : op.expected;
          const row = { ...(latest?.row ?? op.row), revision: expected + 1 };
          await localDB.records.put({
            key: recordKey(scope, op.table, row.id),
            scope,
            table: op.table,
            row,
          });
          await localDB.operations.add({
            ...op,
            id: crypto.randomUUID(),
            // Records queued after a failed insert may depend on it, so it keeps
            // its place; an update may refer to records queued after it.
            queuedAt: expected ? Date.now() : op.queuedAt,
            row,
            expected,
            error: undefined,
            conflict: undefined,
          });
        }
      },
    );
    await readLocal();
    if (needReload) await reload();
    else void flush();
  }
  async function backup() {
    const records = await localDB.records
      .where("scope")
      .equals(scope)
      .filter((r) => r.row.organization_id === org)
      .toArray();
    const operations = await localDB.operations
      .where("scope")
      .equals(scope)
      .toArray();
    download(
      JSON.stringify({
        format: "hbi-workspace-v1",
        scope,
        records: records.map(({ table, row }) => ({ table, row })),
        operations,
      }),
      `hbi-backup-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json",
    );
  }
  async function restore(file: File) {
    if (!scope || identity.current !== scope)
      throw new Error("Choose an organization");
    if (role === "viewer")
      throw new Error("Viewers cannot restore workspace backups");
    const data = parseWorkspaceBackup(
      JSON.parse(await file.text()),
      scope,
      org,
    );
    await localDB.transaction(
      "rw",
      localDB.records,
      localDB.operations,
      async () => {
        const existingOps = await localDB.operations
          .where("scope")
          .equals(scope)
          .count();
        if (existingOps > 0)
          throw new Error("Sync or export existing drafts first");
        for (const r of data.records) {
          const row = validateRow(r.table, r.row as Row);
          if (row.organization_id !== org)
            throw new Error("Organization mismatch");
          await localDB.records.put({
            key: recordKey(scope, r.table, row.id),
            scope,
            table: r.table,
            row,
          });
        }
        for (const op of data.operations) {
          const previous = await localDB.operations.get(op.id);
          if (previous && previous.scope !== scope)
            throw new Error(
              "Operation belongs to another account or organization",
            );
          await localDB.operations.put({
            ...op,
            scope,
            row: op.row as Row,
            conflict: (op.conflict ?? undefined) as Row | null | undefined,
          });
        }
      },
    );
    await readLocal();
  }
  async function createOrg(name: string, slug: string) {
    const { error: e } = await client.current!.rpc("create_organization", {
      p_name: name,
      p_slug: slug,
    });
    if (e) throw new Error(e.message);
    window.location.reload();
  }
  const value: Context = {
    rows,
    org,
    user,
    account,
    updateProfile: async (name, avatarUrl) => {
      const parsed = accountProfileInput.safeParse({ name, avatarUrl });
      if (!parsed.success)
        throw new Error(
          lang === "ar"
            ? "أدخل اسمًا من 1 إلى 80 حرفًا ورابط صورة HTTPS صالحًا أو اترك الصورة فارغة."
            : "Enter a name of 1–80 characters and a valid HTTPS image URL, or leave the image empty.",
        );
      const c = client.current;
      if (!c || !user || !navigator.onLine)
        throw new Error(
          lang === "ar"
            ? "تعديل الحساب يحتاج اتصالًا."
            : "Account changes need a connection.",
        );
      const current = await c.auth.getUser();
      if (
        current.error ||
        current.data.user?.id !== user ||
        identity.current !== scope
      )
        throw new Error(
          lang === "ar"
            ? "جلسة الحساب تغيرت؛ أعد فتح الإعدادات."
            : "Account session changed; reopen settings.",
        );
      const { data, error } = await c.auth.updateUser({
        data: {
          display_name: parsed.data.name,
          avatar_url: identityImageSource(parsed.data.avatarUrl),
        },
      });
      if (error) throw new Error(error.message);
      if (data.user?.id !== user) throw new Error("Account identity mismatch");
      if (identity.current === scope) setAccount(accountIdentity(data.user));
    },
    role,
    orgs,
    lang,
    ready,
    online,
    error,
    syncNotice,
    dismissSyncNotice,
    pending,
    source,
    t: (ar, en) => (lang === "ar" ? ar : en),
    list: (table) => rows[table] ?? [],
    save,
    direct,
    substitute,
    closePeriod,
    selectOrg: (id) => {
      if (!id || id === org) return;
      identity.current = "";
      rowsRef.current = {};
      retries.current.clear();
      transientError.current = "";
      setRows({});
      setPending([]);
      setError("");
      setSource("");
      setReady(false);
      setOrg(id);
      setRole(s(orgs.find((o) => o.id === id)?.role));
    },
    setLang,
    reload,
    flush,
    resolve,
    backup,
    restore,
    createOrg,
    logout: async (options) => {
      const currentScope = identity.current;
      clearOfflineBench();
      dismissSyncNotice();
      if (options?.clearLocal && currentScope) {
        try {
          await localDB.transaction("rw", localDB.records, localDB.operations, async () => {
            await localDB.records.where("scope").equals(currentScope).delete();
            await localDB.operations.where("scope").equals(currentScope).delete();
          });
        } catch {
          // Proceed with sign-out even if IndexedDB cleanup fails.
        }
      }
      identity.current = "";
      rowsRef.current = {};
      retries.current.clear();
      transientError.current = "";
      setRows({});
      setPending([]);
      setUser("");
      setAccount({ name: "", email: "", initials: "" });
      setOrg("");
      setOrgs([]);
      setRole("viewer");
      setError("");
      setSource("");
      setReady(false);
      await client.current?.auth.signOut({ scope: "local" });
      router.replace("/login");
    },
  };
  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}
export function download(data: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
