"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import styles from "./login-form.module.css";

function formatAuthError(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة. راجع البيانات وحاول مرة أخرى.";
  }
  if (lower.includes("email not confirmed")) {
    return "الحساب يحتاج تفعيل البريد الإلكتروني أولًا.";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "محاولات دخول متكررة. انتظر قليلًا ثم حاول مرة أخرى.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "تعذّر الاتصال بالخادم. تحقّق من الإنترنت وأعد المحاولة.";
  }
  return "تعذّر تسجيل الدخول. حاول مرة أخرى أو تواصل مع مسؤول النادي.";
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(formatAuthError(signInError.message));
        return;
      }
      router.replace("/overview");
      router.refresh();
    } catch (e) {
      setError(formatAuthError(e instanceof Error ? e.message : String(e)));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block text-sm font-semibold">
        البريد الإلكتروني / Email
        <input
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="coach@club.example…"
          required
          className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-3)] px-3 py-2.5 focus-visible:border-[var(--intel-cyan)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--intel-cyan)]/40"
        />
      </label>
      <label className="block text-sm font-semibold">
        كلمة المرور / Password
        <div className="relative mt-2">
          <input
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-3)] py-2.5 pe-11 ps-3 focus-visible:border-[var(--intel-cyan)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--intel-cyan)]/40"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            aria-pressed={showPassword}
            className="sesen-password-toggle absolute inset-y-0 end-0 flex w-11 items-center justify-center border-0 bg-transparent text-[var(--text-secondary)] hover:text-[var(--intel-cyan)]"
          >
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      </label>
      {error ? (
        <p className="rounded-lg border border-[var(--danger-red)]/40 bg-[var(--danger-red)]/10 px-3 py-2 text-sm text-[var(--danger-red)]" role="alert" aria-live="polite">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={styles.submit}
      >
        {pending ? "جارٍ الدخول… / Signing in…" : "دخول SESEN / Enter SESEN"}
      </button>
      <p className="text-center text-xs text-[var(--text-secondary)]">
        نسيت كلمة المرور؟ تواصل مع مسؤول النادي لإعادة تعيين الحساب.
      </p>
    </form>
  );
}
