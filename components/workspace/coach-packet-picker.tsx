"use client";
import { useState } from "react";
import { parseCoachPacket, type CoachPacket } from "@/features/matches/coach-packet";
import { useWorkspace } from "./provider";

type Props = {
  team:string; packet: CoachPacket | null; change:(data:CoachPacket|null)=>void;
  mode:"players"|"fixtures";
  player:(name:string)=>void; fixture:(match:CoachPacket["fixtures"][number])=>void;
};
export function CoachPacketPicker({team,packet,change,mode,player,fixture}:Props) {
  const {t,lang}=useWorkspace();
  const [error,setError]=useState("");
  return <details className="editor" open={packet?true:undefined}>
    <summary>{t("اقتراحات من ملف الفريق","Suggestions from a team file")}</summary>
    <label>{t("اختر ملف الفريق من جهازك","Choose a team file from this device")}
      <input type="file" accept=".json,application/json" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value="";if(!file)return;
        setError("");change(null);
        try { if(file.size>256000)throw new Error("size");change(parseCoachPacket(await file.text(),team)); }
        catch { setError(t("تعذرت قراءة الملف. اختر ملف SESEN الخاص بهذا الفريق.","Choose a valid SESEN file for this team.")); }
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {packet && <><small>{packet.team} · {packet.season} · {packet.players.length} {t("لاعبًا","players")} · {packet.fixtures.length} {t("مباراة","matches")}</small>
      <label>{mode==="players"?t("اختر اسمًا وراجعه ثم احفظه","Select a name, review and save"):t("اختر مباراة وراجع موعدها","Select a fixture and review its time")}
        <select value="" onChange={e=>{if(!e.target.value)return;const i=Number(e.target.value);if(mode==="players")player(packet.players[i]!.name);else fixture(packet.fixtures[i]!);}}>
          <option value="">{t("اختر من الملف","Choose from file")}</option>
          {mode==="players"?packet.players.map((p,i)=><option key={i} value={i}>{p.name}{p.review?" · "+t("راجع التهجئة","Check spelling"):""}</option>):
            packet.fixtures.map((f,i)=><option key={f.number} value={i}>{f.round} · {f.opponent} · {new Intl.DateTimeFormat(lang,{timeZone:"Africa/Cairo",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(f.startsAt))} · {t("القاهرة","Cairo")}</option>)}
        </select>
      </label>
    </>}
  </details>;
}
