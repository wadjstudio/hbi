"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { WorkspaceProvider, useWorkspace } from "./provider";
import { Bench } from "./bench";
import { WorkspaceSkeleton } from "./skeleton";
import styles from "./mobile-bench.module.css";
import { readOfflineBench, type OfflineBenchGrant } from "@/features/workspace/offline-bench";

export function MobileBench() {
  const [state, setState] = useState<{
    online: boolean;
    grant: OfflineBenchGrant | null;
    lang: "ar" | "en";
  }>();
  useEffect(() => {
    const update = () =>
      setState((prev) => {
        const online = navigator.onLine;
        const lang = localStorage.getItem("hbi-lang") === "en" ? "en" : "ar";
        const grant = readOfflineBench();
        const sameGrant =
          prev?.grant?.user === grant?.user &&
          prev?.grant?.org === grant?.org &&
          prev?.grant?.match === grant?.match &&
          prev?.grant?.role === grant?.role;
        if (prev && prev.online === online && prev.lang === lang && sameGrant)
          return prev;
        return { online, lang, grant: sameGrant ? (prev?.grant ?? null) : grant };
      });
    queueMicrotask(update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  const online = state?.online ?? true;
  const t = (ar: string, en: string) => (state?.lang === "en" ? en : ar);
  if (state?.grant)
    return (
      <WorkspaceProvider offlineBench={state.grant}>
        <PreparedBench grant={state.grant} online={state.online} />
      </WorkspaceProvider>
    );
  return (
    <main className={styles.entry}>
      <section className={styles.card}>
        <div className={styles.emblemWrap}>
          <Image
            unoptimized
            src="/brand/icon-192.png"
            width={68}
            height={68}
            alt="SESEN"
            loading="eager"
            fetchPriority="high"
          />
        </div>
        <span className={styles.kicker}>HANDBALL INTELLIGENCE</span>
        <h1>{t("دكة المباراة", "Match bench")}</h1>
        <p className={styles.lead}>
          {online
            ? t(
                "لتشغيل الدكة دون إنترنت أثناء المباراة:",
                "To use the bench offline during a match:",
              )
            : t(
                "لا يوجد اتصال حاليًا ولم تُجهّز مباراة على هذا الجهاز بعد.",
                "You are offline and no match is prepared on this device yet.",
              )}
        </p>
        <ol className={styles.steps}>
          <li>
            <span>1</span>
            {t(
              "سجّل الدخول إلى حساب المدرب وأنت متصل.",
              "Sign in to your coach account while online.",
            )}
          </li>
          <li>
            <span>2</span>
            {t(
              "اختر المباراة وافتح شاشة الدكة.",
              "Select the match and open the bench screen.",
            )}
          </li>
          <li>
            <span>3</span>
            {t(
              "اضغط «جهّز الدكة للعمل دون إنترنت».",
              'Press "Prepare bench for offline use".',
            )}
          </li>
        </ol>
        <div className={styles.actions}>
          {online ? (
            <a className={styles.primaryCta} href="/overview">
              {t("افتح مساحة المدرب", "Open coach workspace")}
            </a>
          ) : (
            <button
              type="button"
              className={styles.primaryCta}
              onClick={() => window.location.reload()}
            >
              {t("إعادة المحاولة", "Retry")}
            </button>
          )}
          {online && (
            <a className={styles.secondaryCta} href="/login">
              {t("تسجيل الدخول", "Sign in")}
            </a>
          )}
        </div>
      </section>
    </main>
  );
}

function PreparedBench({ grant, online }: { grant: OfflineBenchGrant; online: boolean }) {
  const w = useWorkspace();
  if (w.ready && (w.org !== grant.org || w.user !== grant.user))
    return (
      <main className={styles.entry}>
        <section className={styles.card}>
          <h1>
            {w.t(
              "حساب مختلف على هذا الجهاز",
              "Different account on this device",
            )}
          </h1>
          <p className={styles.lead}>
            {w.t(
              "الدكة المحفوظة مؤقتًا تخص حسابًا أو مؤسسة أخرى. افتح مساحة المدرب لاختيار مباراتك.",
              "The cached bench belongs to another account or organization. Open the coach workspace to choose your match.",
            )}
          </p>
          <div className={styles.actions}>
            <a className={styles.primaryCta} href="/overview">
              {w.t("افتح مساحة المدرب", "Open coach workspace")}
            </a>
          </div>
        </section>
      </main>
    );
  return (
    <main className={styles.entry}>
      <header>
        <strong className={styles.brandWord}>SESEN</strong>
        {online && (
          <a href="/overview">{w.t("مساحة المدرب", "Coach workspace")}</a>
        )}
      </header>
      {online && !w.online && w.ready && (
        <div role="status">
          <p>
            {w.t(
              "عاد الاتصال. احفظ أي تعديل مفتوح قبل بدء المزامنة.",
              "Connection restored. Save any open edit before syncing.",
            )}
          </p>
          <button type="button" onClick={() => {
            if (window.confirm(w.t(
              "هل حفظت التعديل المفتوح؟ ستُعاد فتح الدكة للتحقق من الحساب وبدء المزامنة.",
              "Have you saved your open edit? The bench will reload to verify your account and start syncing.",
            ))) {
              window.location.reload();
            }
          }}>{w.t("أعد الاتصال وزامن", "Reconnect and sync")}</button>
        </div>
      )}
      {w.ready ? (
        <Bench matchId={grant.match} />
      ) : w.error ? (
        <p role="alert">{w.error}</p>
      ) : (
        <WorkspaceSkeleton label={w.t("جاري فتح الدكة…", "Opening bench…")} />
      )}
    </main>
  );
}
