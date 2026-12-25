"use client";
import {useState} from "react";
import {directory,sameClub} from "@/features/matches/coach-directory";
import {referenceId} from "@/features/matches/reference-match";
import {canWrite} from "@/lib/permissions/roles";
import {s} from "@/types/workspace";
import {useWorkspace} from "./provider";
import {useAction} from "./controls";
import {TeamCrest} from "@/components/brand/team-crest";

export function EgyptTeamDirectory(){
  const w=useWorkspace(), action=useAction(), t=w.t;
  const [selected,select]=useState("tanta");
  const club=directory.find(c=>c.id===selected)!;
  const found=w.list("teams").some(team=>sameClub(s(team.name),club.ar));
  return <section className="editor" aria-label={t("دليل الأندية المصرية","Egyptian club directory")}>
    <label>{t("أندية كرة اليد المصرية · رجال ٢٠٢٦–٢٠٢٧","Egyptian men's handball clubs · 2026–27")}
      <select value={selected} onChange={e=>select(e.target.value)}>
        {["premier","pro"].map(league=><optgroup key={league} label={league==="premier"?t("الممتاز · مجموعة طنطا","Premier · Tanta group"):t("دوري المحترفين","Professional league")}>
          {directory.filter(c=>c.league===league).map(c=><option key={c.id} value={c.id}>{t(c.ar,c.en)}</option>)}
        </optgroup>)}
      </select>
    </label>
    <div className="toolbar"><TeamCrest name={t(club.ar,club.en)} logoUrl={club.logo || undefined}/><strong>{t(club.ar,club.en)}</strong>
      <small>{t("المجموعة","Group")} {club.group}</small>
      <button type="button" disabled={!canWrite(w.role,"teams") || found || action.busy} onClick={()=>void action.run(async()=>{
        await w.save("teams",{id:await referenceId(w.org,"eg-men:"+club.id),name:club.ar,short_name:club.en,country_code:"EG",gender:"men",age_group:"senior",logo_url:club.logo || null,is_own_team:false});
      })}>{found?t("موجود في الفرق","Already in teams"):t("أضف كمنافس","Add as opponent")}</button>
    </div>
    {club.league==="pro"?<a href="https://www.youm7.com/story/2026/7/20/تعرف-على-قرعة-دورى-المحترفين-لكرة-اليد-بالموسم-الجديد/7487448" target="_blank" rel="noreferrer">{t("مصدر المجموعة · قرعة المحترفين","Group source · professional league draw")}</a>:<small>{t("جدول اتحاد اليد · المجموعة الثانية · ص ٧–٨","EHF fixtures · group 2 · pp. 7–8")}</small>}
    {action.error && <p role="alert">{action.error}</p>}
  </section>;
}
