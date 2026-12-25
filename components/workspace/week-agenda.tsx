"use client";
import { useState } from "react";
import Link from "next/link";
import { useWorkspace } from "./provider";
import { matchLabel } from "./entities";
import { s } from "@/types/workspace";

export function WeekAgenda({teamId}:{teamId?:string}={}) {
  const w=useWorkspace(),t=w.t,teams=w.list("teams");
  const [view,setView]=useState(w.role==="analyst"?"analysis":w.role==="assistant_coach"?"assistant":"coach");
  const today=new Date();
  today.setHours(0,0,0,0);
  const end=new Date(today); end.setDate(end.getDate()+7);
  const activities=[
    ...w.list("practice_sessions").filter(v=>!teamId||v.team_id===teamId).map(v=>({id:v.id,date:s(v.starts_at),title:s(v.title),href:"/training?session="+v.id})),
    ...w.list("matches").filter(v=>!teamId||v.home_team_id===teamId||v.away_team_id===teamId).map(v=>({id:v.id,date:s(v.starts_at),title:matchLabel(v,teams),href:"/matches/"+v.id})),
  ].filter(a=>Date.parse(a.date)>=today.getTime() && Date.parse(a.date)<end.getTime())
   .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  return <section className="hbi-panel panel"><header><h2>{t("الأيام السبعة المقبلة","Next seven days")}</h2>
  <Link className="workbench-link" href={teamId?`/training?team=${teamId}`:"/training"}>{t("جهّز التدريب","Plan training")}</Link></header>
  <label>{t("مهام الطاقم","Staff tasks")}<select value={view} onChange={e=>setView(e.target.value)}>
  <option value="coach">{t("المدرب الرئيسي","Head coach")}</option><option value="assistant">{t("المدرب المساعد","Assistant")}</option><option value="analysis">{t("المحلل","Analyst")}</option></select></label>
  <div className="toolbar">{view==="analysis" ? <Link href="/video-lab">{t("راجع فيديو المباراة","Review match footage")}</Link> :
  view==="assistant" ? <Link href="/training">{t("سجّل حضور الحصة","Record training attendance")}</Link> : <Link href="/meetings">{t("حضّر شرح الفريق","Prepare team talk")}</Link>}</div>
  {activities.length ? <ul>{activities.map(v=><li key={v.href}><Link href={v.href}><time dateTime={v.date}>{new Date(v.date).toLocaleString(w.lang,{weekday:"short",hour:"numeric",minute:"2-digit"})}</time> · {v.title}</Link></li>)}</ul> :
  <p>{t("حدّد موعد حصة أو مباراة لتظهر هنا.","Schedule a session or match to see it here.")}</p>}</section>;
}
