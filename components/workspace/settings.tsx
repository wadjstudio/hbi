"use client";
import type { Database } from "@/lib/supabase/database.types";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { useWorkspace } from "./provider";
import { TagTemplates } from "./tag-template";
import { Entities } from "./entities";
import { Panel, Notice, useAction } from "./controls";
import { s } from "@/types/workspace";
import { canWrite } from "@/lib/permissions/roles";
import { AccountProfile } from "./account-profile";
type OrgMemberRole =
  Database["public"]["Tables"]["organization_members"]["Row"]["role"];
type MemberItem = {
  user_id: string;
  role: OrgMemberRole;
};
const roleOptions: [Exclude<OrgMemberRole, "owner">, string, string][] = [
  ["technical_director", "مدير فني", "Technical director"],
  ["head_coach", "مدرب رئيسي", "Head coach"],
  ["assistant_coach", "مدرب مساعد", "Assistant coach"],
  ["analyst", "محلل", "Analyst"],
  ["viewer", "مشاهد", "Viewer"],
];
export function Settings() {
  const w = useWorkspace(),
    taxonomyAction = useAction(),
    memberAction = useAction();
  const [category, setCategory] = useState("attack_action"),
    [code, setCode] = useState(""),
    [ar, setAr] = useState(""),
    [en, setEn] = useState(""),
    [userId, setUserId] = useState(""),
    [taxonomyStatus, setTaxonomyStatus] = useState(""),
    [memberStatus, setMemberStatus] = useState(""),
    [members, setMembers] = useState<MemberItem[]>([]),
    [role, setRole] = useState<OrgMemberRole>("analyst");
  const canEditTaxonomy = canWrite(w.role, "tactical_terms") && !taxonomyAction.busy;
  const loadMembers = useCallback(async () => {
    if (w.role !== "owner" || !w.org || !w.online) return;
    const { createClient } = await import("@/lib/supabase/client");
    const { data, error } = await createClient()
      .from("organization_members")
      .select("user_id,role")
      .eq("organization_id", w.org)
      .order("user_id");
    if (!error && data) setMembers(data as MemberItem[]);
  }, [w.org, w.online, w.role]);
  useEffect(() => {
    if (w.role !== "owner" || !w.org || !w.online) return;
    let cancelled = false;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient()
        .from("organization_members")
        .select("user_id,role")
        .eq("organization_id", w.org)
        .order("user_id");
      if (!cancelled && !error && data) setMembers(data as MemberItem[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [w.org, w.online, w.role]);
  const localizeError = (message: string) => {
    if (/uuid/i.test(message))
      return w.t("أدخل معرّف مستخدم (UUID) صحيحًا.", "Enter a valid user UUID.");
    if (/permission|rls|row-level/i.test(message))
      return w.t("ليست لديك صلاحية تنفيذ هذا الإجراء.", "You do not have permission for this action.");
    return message;
  };
  return (
    <>
      <AccountProfile />
      <Entities table="teams" title={w.t("الفرق", "Teams")} />
      <Entities table="seasons" title={w.t("المواسم", "Seasons")} />
      <Entities table="competitions" title={w.t("البطولات", "Competitions")} />
      <Panel title={w.t("قاموس التكتيكات", "Tactical taxonomy")}>
        <form
          className="editor form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            setTaxonomyStatus("");
            void taxonomyAction.run(async () => {
              await w.direct("tactical_terms", {
                category,
                code,
                label_ar: ar,
                label_en: en,
              });
              setCode("");
              setAr("");
              setEn("");
              setTaxonomyStatus(w.t("تمت إضافة المصطلح.", "Term added."));
            });
          }}
        >
          <select
            aria-label={w.t("التصنيف", "Category")}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {[
              ["phase", w.t("المرحلة", "Phase")],
              ["formation", w.t("التشكيل", "Formation")],
              ["attack_action", w.t("فعل هجومي", "Attack action")],
              ["defense_system", w.t("نظام دفاعي", "Defense system")],
              ["defense_behavior", w.t("سلوك دفاعي", "Defense behavior")],
              ["shot_type", w.t("نوع التصويبة", "Shot type")],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            aria-label={w.t("الرمز", "Code")}
            required
            placeholder="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <input
            required
            aria-label={w.t("الاسم بالعربية", "Arabic label")}
            placeholder="العربية"
            value={ar}
            onChange={(e) => setAr(e.target.value)}
          />
          <input
            required
            aria-label={w.t("الاسم بالإنجليزية", "English label")}
            placeholder="English"
            value={en}
            onChange={(e) => setEn(e.target.value)}
          />
          <button disabled={!canEditTaxonomy}>
            {taxonomyAction.busy
              ? w.t("جارٍ الحفظ…", "Saving…")
              : w.t("إضافة مصطلح", "Add term")}
          </button>
        </form>
        {taxonomyStatus && (
          <p className="sesen-field-status" role="status">
            {taxonomyStatus}
          </p>
        )}
        {taxonomyAction.error && (
          <Notice>{localizeError(taxonomyAction.error)}</Notice>
        )}
        <div className="term-list">
          {w.list("tactical_terms").map((r) => (
            <span key={r.id}>
              {s(w.lang === "ar" ? r.label_ar : r.label_en)}{" "}
              {r.organization_id && (
                <button
                  type="button"
                  disabled={!canEditTaxonomy}
                  onClick={() =>
                    void taxonomyAction.run(() =>
                      w.direct("tactical_terms", {
                        ...r,
                        archived: !r.archived,
                      }),
                    )
                  }
                >
                  {r.archived
                    ? w.t("تفعيل", "Restore")
                    : w.t("أرشفة", "Archive")}
                </button>
              )}
            </span>
          ))}
        </div>
      </Panel>
      <TagTemplates />
      {w.role === "owner" && (
        <Panel title={w.t("إدارة أعضاء المؤسسة", "Organization members")}>
          <Notice>
            {w.t(
              "معرّف مستخدم Supabase مسجل بالفعل. لا يتم إرسال دعوة بريدية.",
              "Provide an existing Supabase user UUID. This does not send an email invitation.",
            )}
          </Notice>
          <form
            className="editor form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              setMemberStatus("");
              void memberAction.run(async () => {
                const validUserId = z.uuid().parse(userId.trim());
                const { createClient } = await import("@/lib/supabase/client");
                const { error } = await createClient()
                  .from("organization_members")
                  .upsert({
                    organization_id: w.org,
                    user_id: validUserId,
                    role,
                  });
                if (error) throw new Error(error.message);
                await loadMembers();
                await w.reload();
                setUserId("");
                setMemberStatus(w.t("تم تعيين الدور.", "Role assigned."));
              });
            }}
          >
            <input
              required
              aria-label={w.t("معرّف المستخدم (UUID)", "User UUID")}
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            />
            <select
              aria-label={w.t("الدور", "Role")}
              value={role}
              onChange={(e) => setRole(e.target.value as OrgMemberRole)}
            >
              {roleOptions.map(([value, labelAr, labelEn]) => (
                <option key={value} value={value}>
                  {w.t(labelAr, labelEn)}
                </option>
              ))}
            </select>
            <button disabled={memberAction.busy}>
              {memberAction.busy
                ? w.t("جارٍ الحفظ…", "Saving…")
                : w.t("تعيين الدور", "Assign role")}
            </button>
          </form>
          {memberStatus && (
            <p className="sesen-field-status" role="status">
              {memberStatus}
            </p>
          )}
          {memberAction.error && (
            <Notice>{localizeError(memberAction.error)}</Notice>
          )}
          {members.length > 0 && (
            <div className="member-list">
              {members.map((member) => {
                const isSelf = member.user_id === w.user;
                const isOwner = member.role === "owner";
                return (
                  <div key={member.user_id} className="member-row">
                    <span className="member-row-id">
                      {member.user_id}
                      {isSelf ? ` (${w.t("أنت", "you")})` : ""}
                    </span>
                    <div className="member-row-actions">
                      {isOwner ? (
                        <small>{w.t("مالك المؤسسة", "Owner")}</small>
                      ) : (
                        <>
                          <select
                            aria-label={w.t("تغيير دور العضو", "Change member role")}
                            value={member.role}
                            disabled={memberAction.busy}
                            onChange={(e) => {
                              const nextRole = e.target.value as OrgMemberRole;
                              setMemberStatus("");
                              void memberAction.run(async () => {
                                const { createClient } = await import("@/lib/supabase/client");
                                const { error } = await createClient()
                                  .from("organization_members")
                                  .update({ role: nextRole })
                                  .eq("organization_id", w.org)
                                  .eq("user_id", member.user_id);
                                if (error) throw new Error(error.message);
                                await loadMembers();
                                setMemberStatus(w.t("تم تحديث الدور.", "Role updated."));
                              });
                            }}
                          >
                            {roleOptions.map(([value, labelAr, labelEn]) => (
                              <option key={value} value={value}>
                                {w.t(labelAr, labelEn)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={memberAction.busy || isSelf}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  w.t("إزالة هذا العضو من المؤسسة؟", "Remove this member from the organization?"),
                                )
                              ) {
                                return;
                              }
                              setMemberStatus("");
                              void memberAction.run(async () => {
                                const { createClient } = await import("@/lib/supabase/client");
                                const { error } = await createClient()
                                  .from("organization_members")
                                  .delete()
                                  .eq("organization_id", w.org)
                                  .eq("user_id", member.user_id);
                                if (error) throw new Error(error.message);
                                await loadMembers();
                                setMemberStatus(w.t("تمت إزالة العضو.", "Member removed."));
                              });
                            }}
                          >
                            {w.t("إزالة", "Remove")}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
