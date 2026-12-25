"use client";
import { useState } from "react";
import Link from "next/link";
import styles from "./coach-setup.module.css";
import { CoachPacketPicker } from "./coach-packet-picker";
import { inputLocalTime, type CoachPacket } from "@/features/matches/coach-packet";
import { CoachPlayerLookup } from "./coach-player-lookup";
import { TeamCrest } from "@/components/brand/team-crest";
import { clubFor, directory, normalizedName, sameClub } from "@/features/matches/coach-directory";
import { referenceMatch, importReferenceMatch } from "@/features/matches/reference-match";
import { canWrite } from "@/lib/permissions/roles";
import { positions, s } from "@/types/workspace";
import { useWorkspace } from "./provider";
import { useAction, rowLabel } from "./controls";
import { matchLabel } from "./entities";

export function CoachSetup() {
  const w = useWorkspace();
  if (!w.user || !w.org || !canWrite(w.role, "teams")) return null;
  return <Steps key={w.user + w.org} scope={w.user + ":" + w.org} />;
}

function Steps({scope}: {scope: string}) {
  const w = useWorkspace(), a = useAction(), t = w.t;
  const key = "sesen:setup:v1:" + scope;
  const [saved] = useState(() => {
    try {
      const value = localStorage.getItem(key);
      if (value === "done") return { step: 3, teamId: "" };
      if (value) {
        const draft = JSON.parse(value);
        if ((draft.step === 1 || draft.step === 2) && typeof draft.teamId === "string")
          return { step: draft.step as number, teamId: draft.teamId as string };
      }
    } catch {
      // Continue from the organization data if local storage is unavailable.
    }
    return { step: w.list("teams").some((team) => team.is_own_team) ? 3 : 0, teamId: "" };
  });
  const [step, setStep] = useState(saved.step);
  const [paused, setPaused] = useState(false);
  const [name, setName] = useState(""), [teamId, setTeamId] = useState(saved.teamId);
  const [first, setFirst] = useState(""), [last, setLast] = useState("");
  const [position, setPosition] = useState(""), [number, setNumber] = useState("");
  const [packet,setPacket] = useState<CoachPacket|null>(null);
  const [venue,setVenue] = useState("");
  const [home,setHome]=useState(true);
  const [opponent, setOpponent] = useState(""), [date, setDate] = useState("");
  const [message, setMessage] = useState(""), [matchId,setMatchId] = useState("");
  const [externalRef,setExternalRef]=useState("");
  const [playerId,setPlayerId] = useState("");
  const teams = w.list("teams");
  const existing = teams.find(v => sameClub(s(v.name),name));
  const club = clubFor(name);
  const tanta = club === directory[0];
  const [customLogo,setCustomLogo] = useState("");
  const team = teams.find(v => v.id === teamId);
  const playerText = normalizedName(first + " " + last);
  function next(n: number, selected = teamId) {
    setMessage("");
    setStep(n);
    try {
      if (n === 1 || n === 2)
        localStorage.setItem(key, JSON.stringify({ step: n, teamId: selected }));
      else if (n === 0)
        localStorage.removeItem(key);
    } catch {
      // The wizard can continue without a saved step.
    }
  }
  function finish() {try {localStorage.setItem(key,"done");} catch {} next(3);}
  if (paused) return <button onClick={() => setPaused(false)}>{t("كمّل إعداد الفريق", "Resume team setup")}</button>;
  if (step === 3) return <button onClick={()=>next(0)}>{t("إعداد الفريق","Set up team")}</button>;
  const open = w.list("matches").filter(m => m.home_team_id === teamId || m.away_team_id === teamId);
  return <section className={`hbi-panel panel ${styles.setup}`} aria-label={t("إعداد الفريق","Team setup")}>
    <header><small>{t("إعداد الفريق","Team setup")} · {step+1}/3</small><button disabled={a.busy} onClick={() => setPaused(true)}>{t("لاحقًا","Later")}</button></header>
    <ol className={styles.steps}>{[t("الفريق","Team"),t("اللاعبون","Players"),t("المباراة","Match")].map((label,i)=><li key={label} aria-current={i===step?"step":undefined}>{label}</li>)}</ol>
    <fieldset disabled={a.busy}>
    {step === 0 && <form className="editor" onSubmit={e=>{e.preventDefault(); void a.run(async()=>{
      const row = existing ? (existing.is_own_team ? existing : await w.save("teams",{id:existing.id,is_own_team:true})) : await w.save("teams",{name:club?.ar ?? name.trim(),short_name:club?.en ?? null,gender:club?'men':null,country_code:club?'EG':null,is_own_team:true,logo_url:customLogo.trim() || club?.logo || null});
      if(row.id!==teamId){setPacket(null);setFirst("");setLast("");setExternalRef("");setPosition("");setNumber("");setOpponent("");setVenue("");setDate("");setHome(true);}
      setTeamId(row.id);setMatchId("");setPlayerId(""); next(1, row.id);
    });}}>
      <h2>{t("أي فريق تدرّب؟","Which team do you coach?")}</h2>
      <label>{t("اسم الفريق","Team name")}<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)} list="coach-team-names"/></label>
      {!name && <button type="button" onClick={()=>setName(t(directory[0]!.ar,directory[0]!.en))}>{t("إعداد فريق طنطا الأول","Set up Tanta first team")}</button>}
      {tanta && <p>{t("الفريق الأول لكرة اليد · كابتن طارق حموده","First handball team · Coach Tarek Hamouda")}</p>}
      {!existing && <details><summary>{t("إضافة أو تعديل الشعار","Add or change crest")}</summary><label>{t("رابط صورة الشعار","Crest image URL")}<input type="url" pattern="https://.+" value={customLogo} onChange={e=>setCustomLogo(e.target.value)}/></label></details>}
      <datalist id="coach-team-names">{[...new Set([...teams.map(v=>s(v.name)), ...directory.map(c=>t(c.ar,c.en))])].map(n=><option key={n} value={n}/>)}</datalist>
      {name.trim() && <div className="toolbar"><TeamCrest name={name} logoUrl={s(existing?.logo_url) || customLogo.trim() || club?.logo}/><strong>{name}</strong>{club && <small>{t("مصر · كرة اليد","Egypt · Handball")}</small>}</div>}
      <button className="primary" disabled={!name.trim()}>{existing ? t("استخدم الفريق","Use team") : t("أضف الفريق وتابع","Add team and continue")}</button>
    </form>}
    {(step === 1 || step === 2) && team && <CoachPacketPicker key={teamId+step} team={s(team.name)} mode={step===1?"players":"fixtures"} packet={packet} change={setPacket}
      player={label=>{ const [given,...rest]=label.trim().split(/\s+/); setFirst(given||"");setLast(rest.join(" "));setExternalRef("");setNumber("");setPosition("");setPlayerId("");setMessage(""); }}
      fixture={f=>{setOpponent(f.opponent);setDate(inputLocalTime(f.startsAt));setVenue(f.venue);setHome(f.home);setMessage(t("جدول الرجال","Men’s schedule")+" · "+t("صفحة","Page")+" "+f.page+" · "+t("مباراة","Match")+" "+f.number);}}/>}
    {step === 1 && <form className="editor" onSubmit={e=>{e.preventDefault();void a.run(async()=>{
      const onTeam=new Set(w.list("team_players").filter(p=>p.team_id===teamId).map(p=>p.player_id));
      if (w.list("players").some(p=>onTeam.has(p.id) && (p.id===playerId || normalizedName(s(p.first_name)+" "+s(p.last_name))===playerText))) {
        setMessage(t("الاسم موجود في قائمة الفريق. راجع سجل اللاعب.","This name is already on the team. Check the player record."));return;
      }
      const id = playerId || crypto.randomUUID(); setPlayerId(id);
      const player = w.list("players").find(p=>p.id === id) ?? await w.save("players",{id,first_name:first.trim(),last_name:last.trim(),external_ref:externalRef||null,primary_position:position || null,shirt_number:number === "" ? null : Number(number)});
      if (!w.list("team_players").some(p=>p.team_id===teamId && p.player_id===player.id))
        await w.save("team_players",{team_id:teamId,player_id:player.id,shirt_number:number === "" ? null : Number(number)});
      setExternalRef("");setFirst("");setLast("");setNumber("");setPosition("");setPlayerId("");setMessage(t("أُضيف اللاعب للقائمة","Player added to roster"));
    });}}>
      <h2>{t("أضف لاعبًا","Add a player")} · {s(team?.name)}</h2>
      <label>{t("الاسم الأول","First name")}<input required value={first} onChange={e=>{setFirst(e.target.value);setExternalRef("");setPlayerId("");}}/></label>
      <label>{t("باقي الاسم","Family name")}<input required value={last} onChange={e=>{setLast(e.target.value);setExternalRef("");setPlayerId("");}}/></label>
      <CoachPlayerLookup key={w.lang} name={first+" "+last} choose={(label,ref)=>{const [given,...rest]=label.trim().split(/\s+/);setFirst(given||"");setLast(rest.join(" "));setExternalRef(ref);setPlayerId(w.list("players").find(p=>p.external_ref===ref)?.id||"");}}/>
      {w.list("players").filter(p=>playerText && normalizedName(rowLabel(p)).includes(playerText)).slice(0,4).map(p=><button key={p.id} type="button" onClick={()=>{setPlayerId(p.id);setFirst(s(p.first_name));setLast(s(p.last_name));setNumber(s(p.shirt_number));setPosition(s(p.primary_position));}}>{t("من النادي","Club record")} · {rowLabel(p)} {s(p.primary_position)}</button>)}
      {club && club.players.length > 0 && <details open><summary>{t("اقتراحات من بطولة العالم للأندية 2025","2025 Club World Championship suggestions")}</summary>
        <a href={club.source} target="_blank" rel="noreferrer">{club.provisional ? t("القائمة الأولية · IHF","Provisional roster · IHF") : t("قائمة البطولة · IHF","Tournament roster · IHF")}</a>
        <div className="toolbar">{club.players.filter(p=>!playerText || normalizedName(p.ar+" "+p.first+" "+p.last).includes(playerText)).map(p=><button type="button" key={p.number} onClick={()=>{setExternalRef(club.source);setFirst(p.first);setLast(p.last);setNumber(String(p.number));setPosition(p.position);setPlayerId(w.list("players").find(v=>normalizedName(rowLabel(v))===normalizedName(p.first+" "+p.last))?.id ?? "");}}>{t(p.ar,p.first+" "+p.last)} · {p.position} #{p.number}</button>)}</div>
      </details>}
      <div className="form-grid"><label>{t("المركز","Position")}<select value={position} onChange={e=>setPosition(e.target.value)}><option value="">—</option>{positions.map(p=><option key={p}>{p}</option>)}</select></label>
      <label>{t("رقم القميص","Shirt number")}<input type="number" min="1" max="99" value={number} onChange={e=>setNumber(e.target.value)}/></label></div>
      <div className="toolbar"><button disabled={!first.trim() || !last.trim()}>{t("حفظ اللاعب","Save player")}</button><button type="button" onClick={()=>next(2)}>{t("التالي · المباراة","Next · Match")}</button></div>
    </form>}
    {step === 2 && <div className="editor"><h2>{t("مباراة الفريق","Team match")}</h2>
      {open.map(m=><Link key={m.id} href={`/matches/${m.id}`} onClick={finish}>{matchLabel(m,teams)} · {s(m.venue)}</Link>)}
      <form className="editor" onSubmit={e=>{e.preventDefault();void a.run(async()=>{
        if(sameClub(name,opponent)) return;
        const rivalClub=clubFor(opponent);
        let rival = teams.find(v=>sameClub(s(v.name),opponent));
        if(!rival) rival = await w.save("teams",{name:rivalClub?.ar ?? opponent.trim(),short_name:rivalClub?.en ?? null,country_code:rivalClub?"EG":null,gender:rivalClub?"men":null,is_own_team:false,logo_url:rivalClub?.logo || null});
        const startsAt = date ? new Date(date).toISOString() : null;
        const duplicate = startsAt && open.find(m=>m.home_team_id===(home?teamId:rival.id) && m.away_team_id===(home?rival.id:teamId) && Date.parse(s(m.starts_at))===Date.parse(startsAt));
        if(duplicate){setMatchId(duplicate.id);setMessage(t("المباراة موجودة بالفعل","Fixture already exists"));return;}
        const m = await w.save("matches",{home_team_id:home ? teamId : rival.id,away_team_id:home ? rival.id : teamId,status:"scheduled",starts_at:startsAt,venue:venue.trim() || null});
        setMatchId(m.id);setOpponent("");setDate("");setVenue("");setMessage(t("حُفظت المباراة","Fixture saved"));
      });}}>
      <label>{t("ملعب المباراة","Match side")}<select value={home?"home":"away"} onChange={e=>setHome(e.target.value==="home")}><option value="home">{t("فريقي صاحب الأرض","Home")}</option><option value="away">{t("فريقي ضيف","Away")}</option></select></label>
      <label>{t("الفريق المنافس","Opponent")}<input list="coach-opponents" value={opponent} onChange={e=>setOpponent(e.target.value)} required/></label>
      <datalist id="coach-opponents">{[...new Set([...teams.map(team=>s(team.name)),...directory.map(c=>t(c.ar,c.en))])].filter(label=>!sameClub(label,name)).map(label=><option key={label} value={label}/>)}</datalist>
      <label>{t("الموعد إن عُرف","Start time if known")}<input type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label>{t("الصالة","Venue")}<input value={venue} maxLength={150} onChange={e=>setVenue(e.target.value)}/></label>
      <small>{t("الموعد المعروض بتوقيت جهازك","Start time is in your device time zone")}</small>
      <button disabled={!opponent.trim() || sameClub(opponent,name)}>{t("حفظ المباراة","Save match")}</button></form>
      {(club?.id==="ahly" || club?.id==="zamalek") && <details><summary>{t("مباراة موثّقة متاحة","Available verified match")}</summary><p>{t(referenceMatch.competitionAr,referenceMatch.competitionEn)} · {referenceMatch.date} · 31–28</p>
      <a href={referenceMatch.reportUrl} target="_blank" rel="noreferrer">{t("تقرير المباراة","Match report")}</a>
      <button onClick={()=>void a.run(async()=>setMatchId((await importReferenceMatch({org:w.org,role:w.role,teams,matches:w.list("matches"),save:w.save})).id))}>{t("استخدم هذه المباراة","Use this match")}</button></details>}
      {matchId && <Link href={`/matches/${matchId}`} onClick={finish}>{t("افتح التحليل","Open analysis")}</Link>}
      <button onClick={finish}>{t("إنهاء الإعداد","Finish setup")}</button></div>}
    {step>0 && <button onClick={()=>next(step-1)}>{t("السابق","Back")}</button>}
    </fieldset>{a.error && <p role="alert">{a.error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}
