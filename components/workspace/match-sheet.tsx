"use client";
import { useState } from "react";
import { useWorkspace } from "./provider";
import { canWrite } from "@/lib/permissions/roles";
import { s, type Row } from "@/types/workspace";
import { Panel, rowLabel, useAction } from "./controls";
import Link from "next/link";

const fields=[["attack","أولوية الهجوم","Attack priority"],["defence","أولوية الدفاع","Defence priority"],["change","لو غيّر الخصم دفاعه","If the opponent switches defence"],["special","التفوق والنقص العددي","Numerical advantage or disadvantage"]] as const;
export function MatchSheet({match}:{match:Row}) {
 const w=useWorkspace(), t=w.t, a=useAction();
 const reports=w.list("reports").filter(r=>r.match_id===match.id && r.content && typeof r.content==="object" && !Array.isArray(r.content) && r.content.kind==="match-plan");
 const record=reports[0], content=record?.content;
 const [edit,setEdit]=useState(false);
 const roster=w.list("match_roster").filter(r=>r.match_id===match.id);
 return <details><summary>{t("ورقة المباراة","Match sheet")}</summary><Panel title={t("خطة المباراة","Game plan")}>
 {[match.home_team_id,match.away_team_id].map(id=><div key={s(id)}><h3>{s(w.list("teams").find(v=>v.id===id)?.name)}</h3>
 {roster.filter(r=>r.team_id===id).map(r=>{const p=w.list("players").find(v=>v.id===r.player_id);return p && <p key={s(r.id)||p.id}>{r.starting?t("أساسي","Starting"):t("بديل","Bench")} · {rowLabel(p)} · {s(p.primary_position)}</p>;})}</div>)}
 <form className="editor" key={record?.revision?.toString() || "new"} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);
 void a.run(async()=>{await w.save("reports",{...record,match_id:match.id,report_type:"match",title:t("خطة المباراة","Match plan"),content:{kind:"match-plan",...Object.fromEntries(fields.map(([k])=>[k,s(f.get(k))]))}});setEdit(false);});}}>
 {fields.map(([k,ar,en])=>{const value=s(content && typeof content==="object" && !Array.isArray(content)?content[k]:"");return edit ? <label key={k}>{t(ar,en)}<textarea name={k} maxLength={1200} defaultValue={value}/></label> : value && <p key={k}><strong>{t(ar,en)}</strong> · {value}</p>;})}
 {edit && <button disabled={a.busy}>{t("احفظ الخطة","Save plan")}</button>}</form>
 {!edit && canWrite(w.role,"reports") && <button onClick={()=>setEdit(true)}>{t("اكتب أولويات المباراة","Edit game priorities")}</button>}
 <div className="toolbar">{w.list("clips").filter(c=>c.match_id===match.id).map(c=><Link key={c.id} href={`/matches/${match.id}?at=${c.start_ms}`}>{s(c.title)}</Link>)}</div>
 {a.error && <p role="alert">{a.error}</p>}</Panel></details>;
}
