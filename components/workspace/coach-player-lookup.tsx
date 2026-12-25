"use client";
import { useEffect,useRef,useState } from "react";
import { searchHandballPlayers, type PlayerCandidate } from "@/features/data-sources/wikidata";
import { useWorkspace } from "./provider";

export function CoachPlayerLookup({name,choose}:{name:string;choose:(name:string,ref:string)=>void}) {
 const w=useWorkspace(),t=w.t;
 const [rows,setRows]=useState<PlayerCandidate[]>([]),[status,setStatus]=useState("");
 const current=useRef<AbortController|null>(null);
 useEffect(()=>()=>current.current?.abort(),[]);
 async function search(){
   current.current?.abort();const c=new AbortController();current.current=c;
   const timeout=setTimeout(()=>c.abort(),15000);setStatus(t("جارٍ البحث…","Searching…"));setRows([]);
   try {const found=await searchHandballPlayers(name.trim(),w.lang,c.signal);
     if(!c.signal.aborted){setRows(found);setStatus(found.length?"":t("لا توجد مطابقة. يمكنك إدخال الاسم يدويًا.","No match. You can enter the name manually."));}
   }catch{if(current.current===c)setStatus(t("تعذّر البحث. يمكنك متابعة الإدخال.","Lookup unavailable. Continue with manual entry."));}
   finally{clearTimeout(timeout);}
 }
 return <details><summary>{t("بحث عن لاعب يد بالاسم","Look up a handball player")}</summary>
 <button type="button" disabled={!w.online || name.trim().length<2 || name.trim().length>100} onClick={()=>void search()}>{t("ابحث في Wikidata","Search Wikidata")}</button>
 {status && <small role="status">{status}</small>}
 {rows.map(r=>{const label=(w.lang==="ar"?r.labelAr:r.labelEn)||r.labelEn||r.labelAr||"";return <p key={r.externalId}>
 <button type="button" onClick={()=>choose(label,r.sourceUrl)}>{label}</button> · {w.lang==="ar"?r.descriptionAr:r.descriptionEn} <a href={r.sourceUrl} target="_blank" rel="noreferrer">{t("المصدر","Source")}</a></p>;})}</details>;
}
