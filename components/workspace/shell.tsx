"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { BrandLockup, BrandMark } from "@/components/brand/brand-lockup";
import { IdentityImage } from "@/components/brand/identity-image";
import { useWorkspace } from "./provider";
import { Panel, Notice, useAction, rowLabel } from "./controls";
import { WorkspaceSkeleton } from "./skeleton";
import {
  House,
  Dumbbell,
  CalendarDays,
  Target,
  Users,
  CircleUser,
  Film,
  Crosshair,
  ListVideo,
  Presentation,
  BarChart3,
  Settings,
  Menu,
  X,
  CloudUpload,
  ChevronDown,
  Database,
  LayoutGrid,
} from "lucide-react";
const navigation = [
  ["اليوم", "Today", "/overview"],
  ["المباريات", "Matches", "/matches"],
  ["الفريق", "Team", "/team"],
  ["التدريب", "Training", "/training"],
  ["الخصوم", "Opponents", "/opponents"],
  ["اللاعبون", "Players", "/players"],
  ["معمل الفيديو", "Video Lab", "/video-lab"],
  ["التكتيكات", "Tactics", "/tactics"],
  ["لوحة الكابتن", "Captain Board", "/captain-board"],
  ["التقارير", "Reports", "/reports"],
  ["قوائم المقاطع", "Playlists", "/playlists"],
  ["الاجتماعات", "Meetings", "/meetings"],
  ["مصادر البيانات", "Data sources", "/data-sources"],
  ["الإعدادات", "Settings", "/settings"],
] as const;
const navigationIcons = [
  House,
  CalendarDays,
  Users,
  Dumbbell,
  Target,
  CircleUser,
  Film,
  Crosshair,
  LayoutGrid,
  BarChart3,
  ListVideo,
  Presentation,
  Database,
  Settings,
];
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const w = useWorkspace(),
    path = usePathname(),
    a = useAction();
  const [sync, setSync] = useState(false),
    [clearLocalOnLogout, setClearLocalOnLogout] = useState(false),
    [name, setName] = useState(""),
    [slug, setSlug] = useState("");
  const drawer = useRef<HTMLDialogElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !accountMenu.current?.contains(event.target) &&
        accountMenu.current
      )
        accountMenu.current.open = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);
  const role =
    (
      {
        owner: w.t("مالك المؤسسة", "Owner"),
        technical_director: w.t("مدير فني", "Technical director"),
        head_coach: w.t("مدرب رئيسي", "Head coach"),
        assistant_coach: w.t("مدرب مساعد", "Assistant coach"),
        analyst: w.t("محلل", "Analyst"),
        viewer: w.t("مشاهد", "Viewer"),
      } as Record<string, string>
    )[w.role] ?? w.role;
  const nav = (mobile = false) => (
    <nav aria-label={w.t("التنقل الرئيسي", "Main navigation")}>
      {navigation.map(([ar, en, href], index) => {
        const Icon = navigationIcons[index] ?? House;
        const active = path.startsWith(href);
        return (
          <Link
            className={active ? "active" : ""}
            data-secondary={index >= 4 ? "true" : undefined}
            aria-current={active ? "page" : undefined}
            aria-label={w.t(ar, en)}
            title={w.t(ar, en)}
            key={href}
            href={href}
            onClick={() => {
              if (mobile) drawer.current?.close();
            }}
          >
            <Icon size={21} aria-hidden="true" />
            <span>{w.t(ar, en)}</span>
          </Link>
        );
      })}
    </nav>
  );
  return (
    <MotionConfig reducedMotion="user">
    <div className="workspace-shell hbi-shell sesen-shell">
      <a className="workspace-skip-link" href="#main-content">
        {w.t("انتقل إلى المحتوى", "Skip to content")}
      </a>
      <aside className="sidebar">
        <Link
          href="/overview"
          className="brand"
          aria-label="SESEN — Handball Intelligence"
        >
          <BrandLockup handball />
          <span className="compact-brand">
            <BrandMark size={36} />
          </span>
        </Link>
        {nav()}
        <p className="motto">
          <span>{w.t("حلّل", "ANALYZE")}</span>
          <span>{w.t("افهم", "UNDERSTAND")}</span>
          <span>{w.t("استعد", "PREPARE")}</span>
          <b>{w.t("انتصر", "WIN")}</b>
        </p>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <button
            type="button"
            className="mobile-menu-button"
            aria-label={w.t("فتح القائمة", "Open navigation")}
            onClick={() => drawer.current?.showModal()}
          >
            <Menu size={22} aria-hidden="true" />
          </button>
          <Link
            className="mobile-brand header-brand"
            href="/overview"
            aria-label="SESEN — Handball Intelligence"
          >
            <BrandLockup handball />
          </Link>
          <div id="match-header-slot" className="match-header-slot">
            <span className="workspace-breadcrumb">
              {w.t("مساحة المحلل", "Analyst workspace")}
            </span>
          </div>
          <div className="workspace-utilities">
            <span className="status workspace-save-status" role="status">
              {w.online ? w.t("متصل", "Online") : w.t("دون اتصال", "Offline")} ·{" "}
              {w.pending.length} {w.t("بانتظار المزامنة", "pending")}
            </span>
            <button
              type="button"
              aria-label={w.t("المزامنة والنسخ", "Sync & backup")}
              title={w.t("المزامنة والنسخ", "Sync & backup")}
              aria-expanded={sync}
              onClick={() => setSync(!sync)}
            >
              <CloudUpload size={19} aria-hidden="true" />
              {w.pending.length > 0 && (
                <i className="sync-badge" aria-hidden="true">
                  {w.pending.length}
                </i>
              )}
            </button>
            <button
              type="button"
              className="language-button"
              onClick={() => w.setLang(w.lang === "ar" ? "en" : "ar")}
            >
              {w.lang === "ar" ? "English" : "العربية"}
            </button>
            <details
              ref={accountMenu}
              className="account-menu"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary
                aria-label={w.t("الحساب والحفظ", "Account & sync")}
                title={w.t("الحساب والحفظ", "Account & sync")}
              >
                <i className="account-avatar" aria-hidden="true">
                  <IdentityImage
                    src={w.account.avatarUrl}
                    alt=""
                    width={32}
                    height={32}
                    loading="eager"
                    fallback={
                      <>{w.account.initials || <CircleUser size={22} />}</>
                    }
                  />
                </i>
                <span className="account-identity">
                  <b dir="auto">{w.account.name || w.t("الحساب", "Account")}</b>
                  <small>{role}</small>
                </span>
                <ChevronDown size={13} aria-hidden="true" />
              </summary>
              <div className="account-menu-content">
                <p className="account-email" dir="auto">
                  {w.account.email || w.t("بريد غير متاح", "Email unavailable")}
                </p>
                <small>
                  {role} ·{" "}
                  {w.orgs.find((o) => o.id === w.org)
                    ? rowLabel(w.orgs.find((o) => o.id === w.org)!)
                    : w.t("لا توجد مؤسسة", "No organization")}
                </small>
                <label>
                  {w.t("المؤسسة", "Organization")}
                  <select
                    aria-label={w.t("المؤسسة", "Organization")}
                    value={w.org}
                    onChange={(e) => w.selectOrg(e.target.value)}
                  >
                    {!w.org && (
                      <option value="">{w.t("المؤسسة", "Organization")}</option>
                    )}
                    {w.orgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {rowLabel(o)}
                      </option>
                    ))}
                  </select>
                </label>
                <Link
                  href="/settings"
                  onClick={() => {
                    if (accountMenu.current) accountMenu.current.open = false;
                  }}
                >
                  {w.t("إعدادات مساحة العمل", "Workspace settings")}
                </Link>
                {w.pending.length > 0 && (
                  <p className="account-pending-warning" role="alert">
                    {w.t(
                      `يوجد ${w.pending.length} تعديلًا غير متزامن محليًا.`,
                      `${w.pending.length} unsynced local changes remain.`,
                    )}
                  </p>
                )}
                <label className="account-clear-local">
                  <input
                    type="checkbox"
                    checked={clearLocalOnLogout}
                    onChange={(e) => setClearLocalOnLogout(e.target.checked)}
                  />
                  <span>
                    {w.t(
                      "مسح بيانات الجهاز (جهاز مشترك)",
                      "Clear device data (shared device)",
                    )}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      clearLocalOnLogout &&
                      w.pending.length > 0 &&
                      !window.confirm(
                        w.t(
                          `سيتم حذف ${w.pending.length} تعديلًا غير متزامن نهائيًا. هل تريد المتابعة؟`,
                          `${w.pending.length} unsynced changes will be permanently deleted. Continue?`,
                        ),
                      )
                    ) {
                      return;
                    }
                    void w.logout({ clearLocal: clearLocalOnLogout });
                  }}
                >
                  {w.t("خروج", "Sign out")}
                </button>
              </div>
            </details>
          </div>
        </header>
        <dialog
          ref={drawer}
          className="mobile-navigation"
          aria-label={w.t("التنقل الرئيسي", "Main navigation")}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <header>
            <BrandLockup handball />
            <button
              type="button"
              aria-label={w.t("إغلاق القائمة", "Close navigation")}
              onClick={() => drawer.current?.close()}
            >
              <X size={22} aria-hidden="true" />
            </button>
          </header>
          {nav(true)}
        </dialog>
        <main id="main-content" tabIndex={-1} aria-busy={!w.ready}>
          {(w.error || a.error) && <Notice>{w.error || a.error}</Notice>}
          {!sync && w.pending.some((op) => op.error) && (
            <Notice>
              {w.t(
                "المزامنة متوقفة: تعديل يحتاج مراجعتك، وما بعده محفوظ على هذا الجهاز فقط.",
                "Sync is stopped: a change needs your review. Later changes are saved on this device only.",
              )}{" "}
              <button onClick={() => setSync(true)}>
                {w.t("مراجعة", "Review")}
              </button>
            </Notice>
          )}
          {sync && (
            <Panel title={w.t("الحفظ والمزامنة", "Save & sync")}>
              <p>
                {w.online ? w.t("متصل", "Online") : w.t("دون اتصال", "Offline")}{" "}
                · {w.pending.length} {w.t("عملية معلقة", "pending operations")}
              </p>
              <div className="toolbar">
                <button onClick={() => void w.flush()}>
                  {w.t("مزامنة", "Sync")}
                </button>
                <button onClick={() => void w.reload()}>
                  {w.t("تحديث", "Refresh")}
                </button>
                <button onClick={() => void w.backup()}>
                  {w.t("نسخة احتياطية", "Export backup")}
                </button>
                <label className="file-button">
                  {w.t("استعادة", "Restore")}
                  <input
                    type="file"
                    accept="application/json"
                    onChange={(e) => {
                      const f = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (f) void a.run(() => w.restore(f));
                    }}
                  />
                </label>
              </div>
              {w.pending.map((op) => (
                <article className="sync-operation" key={op.id}>
                  <b>{op.table}</b> · {op.error ?? w.t("انتظار", "Pending")}
                  {op.error === "conflict" ? (
                    <>
                      <details>
                        <summary>
                          {w.t("عرض النسختين", "Compare versions")}
                        </summary>
                        <pre>
                          {JSON.stringify(
                            { local: op.row, server: op.conflict },
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                      <button onClick={() => void w.resolve(op.id, "local")}>
                        {w.t("الاحتفاظ بتعديلي", "Keep my change")}
                      </button>
                      <button onClick={() => void w.resolve(op.id, "server")}>
                        {w.t("اعتماد نسخة الخادم", "Use server version")}
                      </button>
                    </>
                  ) : op.error ? (
                    <>
                      <button onClick={() => void w.resolve(op.id, "local")}>
                        {w.t("إعادة إرسال آخر تعديل", "Resend latest edit")}
                      </button>
                      <button
                        onClick={() =>
                          void a.run(async () => {
                            const { localDB } =
                              await import("@/lib/local/database");
                            await localDB.operations.update(op.id, {
                              error: undefined,
                            });
                            await w.flush();
                          })
                        }
                      >
                        {w.t("إعادة المحاولة", "Retry")}
                      </button>
                    </>
                  ) : null}
                </article>
              ))}
            </Panel>
          )}
          {!w.ready ? (<WorkspaceSkeleton label={w.t("تحميل مساحة العمل…", "Loading workspace…")} />) : !w.org ? (
            <Panel title={w.t("إنشاء المؤسسة", "Create organization")}>
              <form
                className="editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  void a.run(() => w.createOrg(name, slug));
                }}
              >
                <label>
                  {w.t("الاسم", "Name")}
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  {w.t("المعرّف", "Slug")}
                  <input
                    required
                    pattern="[a-z0-9-]+"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                  />
                </label>
                <button className="primary">{w.t("إنشاء", "Create")}</button>
              </form>
            </Panel>
          ) : (
            <motion.div
              key={path}
              initial={{ opacity: 0.92, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {children}
            </motion.div>
          )}
        </main>
        <AnimatePresence>
        {w.syncNotice && (
          <motion.div
            key="sync-toast"
            className="sesen-sync-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18 }}
          >
            <span>{w.syncNotice}</span>
            <button
              type="button"
              aria-label={w.t("إغلاق الإشعار", "Dismiss notice")}
              onClick={w.dismissSyncNotice}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </motion.div>
        )}
        </AnimatePresence>
        {w.org && w.ready && !path.endsWith("/bench") && <nav className="coach-bottom-nav" aria-label={w.t("اختصارات المدرب","Coach shortcuts")}>
          {navigation.slice(0,4).map(([ar,en,href],i)=>{const Icon=navigationIcons[i]!;const active=path.startsWith(href);return <Link href={href} key={href} aria-current={active?"page":undefined}><Icon size={21} aria-hidden="true"/><span>{w.t(ar,en)}</span></Link>;})}
          <button type="button" onClick={()=>drawer.current?.showModal()}><Menu size={21} aria-hidden="true"/><span>{w.t("المزيد","More")}</span></button>
        </nav>}
      </div>
    </div>
    </MotionConfig>
  );
}
