import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
process.on("uncaughtException", (e) => {
  console.error(e.message, e.where ?? "");
  process.exit(1);
});
let PGlite, btree_gist;
try {
  ({ PGlite } = await import("@electric-sql/pglite"));
  ({ btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist"));
} catch {
  ({ PGlite } =
    await import("../../sql-runner/node_modules/@electric-sql/pglite/dist/index.js"));
  ({ btree_gist } =
    await import("../../sql-runner/node_modules/@electric-sql/pglite/dist/contrib/btree_gist.js"));
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ids = {
  user: "10000000-0000-4000-8000-000000000001",
  viewer: "10000000-0000-4000-8000-000000000002",
  other: "10000000-0000-4000-8000-000000000003",
  org: "20000000-0000-4000-8000-000000000001",
  org2: "20000000-0000-4000-8000-000000000002",
  home: "30000000-0000-4000-8000-000000000001",
  away: "30000000-0000-4000-8000-000000000002",
  outsider: "30000000-0000-4000-8000-000000000003",
  player: "40000000-0000-4000-8000-000000000001",
  keeper: "40000000-0000-4000-8000-000000000002",
  match: "50000000-0000-4000-8000-000000000001",
  video: "60000000-0000-4000-8000-000000000001",
  session: "70000000-0000-4000-8000-000000000001",
  event: "80000000-0000-4000-8000-000000000001",
};
async function initialize() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(
    `create role authenticated;create role anon;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`,
  );
  return db;
}
const migrations = (await readdir(resolve(root, "supabase/migrations")))
  .filter((n) => n.endsWith(".sql"))
  .sort();
async function migrate(db, names) {
  for (const name of names) {
    let sql = await readFile(
      resolve(root, "supabase/migrations", name),
      "utf8",
    );
    sql = sql.replace(
      /create extension if not exists pgcrypto;/gi,
      "-- gen_random_uuid is native; pgcrypto extension not loaded in WASM harness",
    );
    try {
      await db.exec(sql);
    } catch (e) {
      console.error("MIGRATION FAILED", name, e.message);
      throw e;
    }
  }
}
async function fixture(db) {
  await db.exec(`insert into auth.users(id,email) values('${ids.user}','analyst@example.test'),('${ids.viewer}','viewer@example.test'),('${ids.other}','other@example.test');
insert into public.organizations(id,name,slug,created_by) values('${ids.org}','A','a','${ids.user}'),('${ids.org2}','B','b','${ids.other}');
insert into public.organization_members values('${ids.org}','${ids.user}','analyst',now()),('${ids.org}','${ids.viewer}','viewer',now()),('${ids.org2}','${ids.other}','owner',now());
insert into public.teams(id,organization_id,name) values('${ids.home}','${ids.org}','Home'),('${ids.away}','${ids.org}','Away'),('${ids.outsider}','${ids.org2}','Outside');
insert into public.players(id,organization_id,first_name,last_name,primary_position) values('${ids.player}','${ids.org}','Field','Player','CB'),('${ids.keeper}','${ids.org}','Goal','Keeper','GK');
insert into public.matches(id,organization_id,home_team_id,away_team_id,created_by) values('${ids.match}','${ids.org}','${ids.home}','${ids.away}','${ids.user}');
insert into public.match_roster(match_id,player_id,team_id,side) values('${ids.match}','${ids.player}','${ids.home}','home'),('${ids.match}','${ids.keeper}','${ids.away}','away');
insert into public.videos(id,organization_id,match_id,storage_mode,local_fingerprint,duration_ms,created_by) values('${ids.video}','${ids.org}','${ids.match}','local','fixture',3600000,'${ids.user}');
insert into public.analysis_sessions(id,organization_id,match_id,video_id,analyst_id) values('${ids.session}','${ids.org}','${ids.match}','${ids.video}','${ids.user}');
insert into public.events(id,organization_id,analysis_session_id,match_id,team_id,actor_player_id,timestamp_ms,period,event_type,created_by) values('${ids.event}','${ids.org}','${ids.session}','${ids.match}','${ids.home}','${ids.player}',1000,1,'goal','${ids.user}');`);
}
async function asUser(db, id) {
  await db.exec(
    `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false);`,
  );
}
async function denied(db, sql) {
  await assert.rejects(db.exec(sql));
}
const db = await initialize();
await migrate(db, migrations.slice(0, 10));
await fixture(db);
await migrate(db, migrations.slice(10));
console.log("PASS: upgrade from original ten migrations with legacy data");
assert.equal(
  (await db.query("select count(*)::int n from events")).rows[0].n,
  1,
);
assert.equal(
  (await db.query("select count(*)::int n from shot_attempts")).rows[0].n,
  1,
);
await db.exec(`grant select on public.organizations to authenticated;`);
await asUser(db, ids.other);
assert.equal((await db.query("select * from public.matches")).rows.length, 0);
assert.equal(
  (await db.query("select * from public.v_shot_metrics")).rows.length,
  0,
);
console.log("PASS: organization isolation in tables and analytics views");
await asUser(db, ids.viewer);
await denied(
  db,
  `insert into public.events(organization_id,analysis_session_id,match_id,team_id,timestamp_ms,period,event_type,created_by)values('${ids.org}','${ids.session}','${ids.match}','${ids.home}',2000,1,'turnover','${ids.viewer}')`,
);
console.log("PASS: viewer cannot write");
await asUser(db, ids.user);
assert.equal(
  (
    await db.query(
      `delete from public.matches where id='${ids.match}' returning id`,
    )
  ).rows.length,
  0,
);
console.log("PASS: analyst cannot delete match");
await denied(
  db,
  `update public.events set organization_id='${ids.org2}' where id='${ids.event}'`,
);
await denied(
  db,
  `insert into public.clips(organization_id,video_id,match_id,title,start_ms,end_ms,created_by) values('${ids.org2}','${ids.video}','${ids.match}','bad',0,100,'${ids.user}')`,
);
console.log("PASS: cross-scope writes denied");
const participant = {
  id: crypto.randomUUID(),
  organization_id: ids.org,
  event_id: ids.event,
  player_id: ids.player,
  role: "assister",
};
const participantOperation = crypto.randomUUID();
const participantArgs = [
  "event_participants",
  JSON.stringify(participant),
  0,
  participantOperation,
];
const participantFirst = (
  await db.query(
    "select apply_workspace_change($1,$2::jsonb,$3,$4) result",
    participantArgs,
  )
).rows[0].result;
const participantRetry = (
  await db.query(
    "select apply_workspace_change($1,$2::jsonb,$3,$4) result",
    participantArgs,
  )
).rows[0].result;
assert.deepEqual(participantRetry, participantFirst);
const unrostered = crypto.randomUUID();
await db.exec(
  `insert into players(id,organization_id,first_name,last_name)values('${unrostered}','${ids.org}','Not','Rostered')`,
);
await denied(
  db,
  `insert into event_participants(organization_id,event_id,player_id,role)values('${ids.org}','${ids.event}','${unrostered}','defender')`,
);
await denied(db, `update events set score_for=-1 where id='${ids.event}'`);
await denied(
  db,
  `update events set actor_player_id='${unrostered}' where id='${ids.event}'`,
);
console.log(
  "PASS: roster-validated participants, idempotent participant sync and score constraints",
);
await db.exec(
  `update public.shot_attempts set result='save',goalkeeper_id='${ids.keeper}',review_required=false where event_id='${ids.event}'`,
);
const metrics = (
  await db.query(`select public.get_team_attack_summary('${ids.home}') summary`)
).rows[0].summary;
assert.equal(metrics.shots, 1);
assert.equal(metrics.goals, 0);
console.log("PASS: canonical shot counted once");
await db.exec(
  `insert into public.video_clock_segments(organization_id,analysis_session_id,period,video_start_ms,video_end_ms,clock_start_ms) values('${ids.org}','${ids.session}',1,0,2000,0)`,
);
await denied(
  db,
  `insert into public.video_clock_segments(organization_id,analysis_session_id,period,video_start_ms,video_end_ms,clock_start_ms) values('${ids.org}','${ids.session}',1,1000,3000,0)`,
);
console.log("PASS: clock segment overlap prevented");
await db.exec(
  `insert into public.on_court_intervals(organization_id,analysis_session_id,match_id,team_id,player_id,position,period,start_clock_ms) values('${ids.org}','${ids.session}','${ids.match}','${ids.home}','${ids.player}','CB',1,0)`,
);
await denied(
  db,
  `insert into public.on_court_intervals(organization_id,analysis_session_id,match_id,team_id,player_id,position,period,start_clock_ms) values('${ids.org}','${ids.session}','${ids.match}','${ids.home}','${ids.player}','CB',1,100)`,
);
const sub = {
  id: crypto.randomUUID(),
  organization_id: ids.org,
  analysis_session_id: ids.session,
  match_id: ids.match,
  team_id: ids.home,
  out_player_id: ids.player,
  in_player_id: null,
  position: "CB",
  period: 1,
  clock_ms: 5000,
  video_ms: 6000,
};
await db.query("select record_substitution($1::jsonb)", [JSON.stringify(sub)]);
assert.equal(
  (await db.query("select end_clock_ms from on_court_intervals")).rows[0]
    .end_clock_ms,
  5000,
);
await db.query("select record_substitution($1::jsonb)", [JSON.stringify(sub)]);
assert.equal(
  (await db.query("select count(*)::int n from substitutions")).rows[0].n,
  1,
);
console.log("PASS: atomic substitution and retry");
const row = {
    id: crypto.randomUUID(),
    organization_id: ids.org,
    title: "Tactic",
    created_by: ids.user,
  },
  op = crypto.randomUUID();
const write = () =>
  db.query("select apply_workspace_change($1,$2::jsonb,$3,$4) result", [
    "tactic_documents",
    JSON.stringify(row),
    0,
    op,
  ]);
assert.equal((await write()).rows[0].result.status, "applied");
assert.equal((await write()).rows[0].result.status, "applied");
const conflict = await db.query(
  "select apply_workspace_change($1,$2::jsonb,$3,$4) result",
  [
    "tactic_documents",
    JSON.stringify({ ...row, title: "Changed" }),
    0,
    crypto.randomUUID(),
  ],
);
assert.equal(conflict.rows[0].result.status, "conflict");
console.log("PASS: sync CAS and idempotency");

// References within the same organization still must agree on match/session/document.
const secondMatch = crypto.randomUUID(),
  secondSession = crypto.randomUUID();
await db.exec(
  `insert into matches(id,organization_id,home_team_id,away_team_id,created_by)values('${secondMatch}','${ids.org}','${ids.home}','${ids.away}','${ids.user}');insert into analysis_sessions(id,organization_id,match_id,analyst_id)values('${secondSession}','${ids.org}','${secondMatch}','${ids.user}')`,
);
await denied(
  db,
  `insert into events(organization_id,analysis_session_id,match_id,team_id,timestamp_ms,period,event_type,created_by)values('${ids.org}','${secondSession}','${ids.match}','${ids.home}',0,1,'turnover','${ids.user}')`,
);
const foreignClip = crypto.randomUUID();
await db.exec(
  `insert into clips(id,organization_id,video_id,match_id,title,start_ms,end_ms,created_by)values('${foreignClip}','${ids.org}','${ids.video}','${ids.match}','sample',0,100,'${ids.user}')`,
);
await denied(
  db,
  `insert into evidence_links(organization_id,event_id,clip_id)select '${ids.org}',id,'${foreignClip}' from events where match_id='${secondMatch}' union all select '${ids.org}','${ids.event}',gen_random_uuid()`,
);
await denied(
  db,
  `insert into shot_attempts(organization_id,event_id,result)values('${ids.org}','${ids.event}','goal')`,
);
await denied(
  db,
  `update shot_attempts set empty_goal=true where event_id='${ids.event}'`,
);
const closed = (await db.query("select end_clock_ms from on_court_intervals"))
  .rows[0].end_clock_ms;
await assert.rejects(
  db.query("select record_substitution($1::jsonb)", [
    JSON.stringify({
      ...sub,
      id: crypto.randomUUID(),
      out_player_id: ids.player,
      clock_ms: 6000,
    }),
  ]),
);
assert.equal(
  (await db.query("select end_clock_ms from on_court_intervals")).rows[0]
    .end_clock_ms,
  closed,
);
assert.equal(
  (
    await db.query(
      `update tactical_terms set label_en='changed global' where organization_id is null returning id`,
    )
  ).rows.length,
  0,
);
console.log(
  "PASS: same-org session integrity, unique shot, empty goal validation and substitution rollback",
);

const possession = crypto.randomUUID();
await db.exec(`insert into possessions(id,organization_id,analysis_session_id,match_id,team_id,sequence_no,start_ms,end_ms,period,phase)values('${possession}','${ids.org}','${ids.session}','${ids.match}','${ids.home}',1,0,5000,1,'positional_attack');
insert into possession_tactics(organization_id,possession_id,term_id)select '${ids.org}','${possession}',id from tactical_terms where category='defense_system' and organization_id is null order by code limit 1`);
const defense = (
  await db.query("select * from get_tactical_distribution($1)", [ids.away])
).rows;
assert.equal(defense.length, 1);
assert.equal(defense[0].possessions, 1);
assert.equal(
  (await db.query("select * from get_tactical_distribution($1)", [ids.home]))
    .rows.length,
  0,
);
await asUser(db, ids.other);
assert.equal(
  (await db.query("select * from v_tactical_observations")).rows.length,
  0,
);
await asUser(db, ids.user);
const alternate = crypto.randomUUID(),
  alternateEvent = crypto.randomUUID();
await db.exec(`insert into analysis_sessions(id,organization_id,match_id,analyst_id,is_primary)values('${alternate}','${ids.org}','${ids.match}','${ids.user}',false);
insert into events(id,organization_id,analysis_session_id,match_id,team_id,timestamp_ms,period,event_type,created_by)values('${alternateEvent}','${ids.org}','${alternate}','${ids.match}','${ids.home}',7000,1,'shot','${ids.user}');
insert into shot_attempts(organization_id,event_id,result)values('${ids.org}','${alternateEvent}','goal')`);
await denied(
  db,
  `insert into evidence_links(organization_id,event_id,shot_id)select '${ids.org}','${ids.event}',id from shot_attempts where event_id='${alternateEvent}'`,
);
assert.equal(
  (await db.query("select get_team_attack_summary($1) summary", [ids.home]))
    .rows[0].summary.shots,
  1,
);
await denied(
  db,
  `update analysis_sessions set is_primary=true where id='${alternate}'`,
);
console.log(
  "PASS: defensive taxonomy attribution, invoker isolation and primary-only aggregates",
);
await db.exec(
  `reset role;update organization_members set role='head_coach' where user_id='${ids.user}' and organization_id='${ids.org}'`,
);
await asUser(db, ids.user);
await db.exec(
  `insert into teams(organization_id,name)values('${ids.org}','Coach team')`,
);
await denied(
  db,
  `insert into seasons(organization_id,name)values('${ids.org}','Coach season')`,
);
assert.equal(
  (await db.query(`delete from matches where id='${secondMatch}' returning id`))
    .rows.length,
  1,
);
await db.exec(
  `reset role;update organization_members set role='technical_director' where user_id='${ids.user}' and organization_id='${ids.org}'`,
);
await asUser(db, ids.user);
await db.exec(
  `insert into seasons(organization_id,name)values('${ids.org}','Director season')`,
);
console.log(
  "PASS: head-coach team/match permissions and director-only seasons",
);
const onlineVideo = crypto.randomUUID(),
  onlineSession = crypto.randomUUID(),
  onlineClip = crypto.randomUUID();
const onlineRow = {
  id: onlineVideo,
  organization_id: ids.org,
  match_id: ids.match,
  storage_mode: "youtube",
  youtube_video_id: "q-_grNLweEE",
  status: "pending",
};
const onlineOp = crypto.randomUUID();
const onlineArgs = ["videos", JSON.stringify(onlineRow), 0, onlineOp];
const onlineResult = (
  await db.query(
    "select apply_workspace_change($1,$2::jsonb,$3,$4) result",
    onlineArgs,
  )
).rows[0].result;
assert.deepEqual(
  (
    await db.query(
      "select apply_workspace_change($1,$2::jsonb,$3,$4) result",
      onlineArgs,
    )
  ).rows[0].result,
  onlineResult,
);
await db.exec(`update videos set duration_ms=10000,status='ready' where id='${onlineVideo}';
insert into analysis_sessions(id,organization_id,match_id,video_id,analyst_id,is_primary)values('${onlineSession}','${ids.org}','${ids.match}','${onlineVideo}','${ids.user}',false);
insert into clips(id,organization_id,video_id,match_id,title,start_ms,end_ms,created_by)values('${onlineClip}','${ids.org}','${onlineVideo}','${ids.match}','Online clip',0,5000,'${ids.user}')`);
await denied(
  db,
  `update videos set youtube_video_id='aaaaaaaaaaa' where id='${onlineVideo}'`,
);
await denied(
  db,
  `update videos set storage_mode='local',local_fingerprint='wrong' where id='${onlineVideo}'`,
);
await denied(
  db,
  `insert into videos(organization_id,match_id,storage_mode,youtube_video_id)values('${ids.org}','${ids.match}','youtube','q-_grNLweEE')`,
);
await denied(
  db,
  `insert into videos(organization_id,storage_mode,youtube_video_id)values('${ids.org}','youtube','invalid')`,
);
await denied(
  db,
  `update videos set local_fingerprint='' where id='${onlineVideo}'`,
);
await denied(
  db,
  `insert into evidence_links(organization_id,event_id,clip_id)values('${ids.org}','${ids.event}','${onlineClip}')`,
);
await denied(
  db,
  `insert into events(organization_id,analysis_session_id,match_id,team_id,timestamp_ms,period,event_type,created_by)values('${ids.org}','${onlineSession}','${ids.match}','${ids.home}',10001,1,'turnover','${ids.user}')`,
);
const onlineEvent = crypto.randomUUID();
await denied(db,`insert into video_clock_segments(organization_id,analysis_session_id,period,video_start_ms,video_end_ms,clock_start_ms,running)values('${ids.org}','${onlineSession}',1,0,10001,0,true)`);
await denied(db,`insert into possessions(organization_id,analysis_session_id,match_id,team_id,sequence_no,period,start_ms,end_ms,phase)values('${ids.org}','${onlineSession}','${ids.match}','${ids.home}',1,1,0,10001,'other')`);
await db.exec(`insert into events(id,organization_id,analysis_session_id,match_id,team_id,timestamp_ms,period,event_type,created_by)values('${onlineEvent}','${ids.org}','${onlineSession}','${ids.match}','${ids.home}',3000,1,'turnover','${ids.user}');
insert into evidence_links(organization_id,event_id,clip_id)values('${ids.org}','${onlineEvent}','${onlineClip}')`);
await denied(db,`update events set end_ms=10001 where id='${onlineEvent}'`);
await asUser(db, ids.viewer);
assert.equal(
  (await db.query(`select id from videos where id='${onlineVideo}'`)).rows
    .length,
  1,
);
assert.equal(
  (
    await db.query(
      `update videos set duration_ms=20000 where id='${onlineVideo}' returning id`,
    )
  ).rows.length,
  0,
);
await asUser(db, ids.other);
assert.equal(
  (await db.query(`select id from videos where id='${onlineVideo}'`)).rows
    .length,
  0,
);
console.log(
  "PASS: online source identity, retry, isolation, time range and evidence-source consistency",
);
const r2Key = `${ids.org}/${ids.video}/source`;
const secondVideo = "60000000-0000-4000-8000-000000000009";
await asUser(db, ids.user);
await db.exec(
  `update videos set file_size_bytes=1000 where id='${ids.video}';
insert into videos(id,organization_id,match_id,storage_mode,local_fingerprint,file_size_bytes,created_by)values('${secondVideo}','${ids.org}','${ids.match}','local','fixture-2',1000,'${ids.user}')`,
);
await denied(
  db,
  `update videos set r2_object_key='${ids.org2}/${ids.video}/source' where id='${ids.video}'`,
);
await denied(
  db,
  `update videos set status='uploading' where id='${ids.video}'`,
);
await denied(
  db,
  `insert into videos(organization_id,match_id,storage_mode,local_fingerprint,r2_object_key,created_by)values('${ids.org}','${ids.match}','local','fixture-3','${ids.org2}/x/source','${ids.user}')`,
);
await denied(db, `select reserve_video_upload('${ids.video}',10737418240)`);
await denied(db, "select * from storage_limits");
await db.exec(`select reserve_video_upload('${ids.video}')`);
assert.deepEqual(
  (
    await db.query(
      `select r2_object_key,status from videos where id='${ids.video}'`,
    )
  ).rows[0],
  { r2_object_key: r2Key, status: "uploading" },
);
await denied(
  db,
  `update videos set file_size_bytes=1 where id='${ids.video}'`,
);
await denied(db, `update videos set status='ready' where id='${ids.video}'`);
await denied(db, `select complete_video_upload('${secondVideo}')`);
await db.exec(`select complete_video_upload('${ids.video}')`);
assert.deepEqual(
  (
    await db.query(
      `select status,storage_mode from videos where id='${ids.video}'`,
    )
  ).rows[0],
  { status: "ready", storage_mode: "r2" },
);
assert.equal((await db.query("select public.r2_shared_quota_bytes() q")).rows[0].q, 5368709120);
assert.equal((await db.query(`select public.r2_org_usage_bytes('${ids.org}') u`)).rows[0].u, 1000);
await db.exec(`select reserve_video_upload('${secondVideo}')`);
assert.equal((await db.query(`select public.r2_org_usage_bytes('${ids.org}') u`)).rows[0].u, 2000);
await db.exec(`select release_video_upload('${secondVideo}')`);
assert.deepEqual(
  (await db.query(`select status,r2_object_key from videos where id='${secondVideo}'`)).rows[0],
  { status: "ready", r2_object_key: null },
);
assert.equal((await db.query(`select public.r2_org_usage_bytes('${ids.org}') u`)).rows[0].u, 1000);
await asUser(db, ids.other);
assert.equal((await db.query(`select public.r2_org_usage_bytes('${ids.org}') u`)).rows[0].u, null);
await db.exec("reset role;update storage_limits set max_shared_bytes=1500;");
await asUser(db, ids.user);
await denied(db, `select reserve_video_upload('${secondVideo}')`);
console.log("PASS: server-managed R2 key, status, size, 5 GiB quota, usage check and release recovery");
await db.exec("reset role;");
await asUser(db, ids.user);
const practiceId = "ac000000-0000-4000-8000-000000000001";
await db.query("select apply_workspace_change('practice_sessions',$1::jsonb,0,$2)", [
 JSON.stringify({id:practiceId,organization_id:ids.org,team_id:ids.home,title:"Weekly practice",starts_at:"2026-12-12T16:00:00Z"}),crypto.randomUUID()
]);
await denied(db, `insert into practice_sessions(organization_id,team_id,title,starts_at) values('${ids.org}','${ids.outsider}','Invalid',now())`);
await asUser(db, ids.viewer);
await denied(db, `insert into bench_marks(organization_id,match_id,period,clock_ms,kind,side) values('${ids.org}','${ids.match}',1,4000,'mark','home')`);
await asUser(db, ids.other);
if ((await db.query("select id from practice_sessions")).rows.length) throw Error("Practice session leaked across organizations");
await db.exec("reset role");
console.log("PASS: practice sync, cross-organization team reference, bench viewer write and practice isolation");
await asUser(db, ids.user);
const benchMatch = crypto.randomUUID(), benchSession = crypto.randomUUID(), benchVideo = crypto.randomUUID(), benchEvent = crypto.randomUUID(), benchMark = crypto.randomUUID();
await db.exec(`insert into matches(id,organization_id,home_team_id,away_team_id,created_by) values('${benchMatch}','${ids.org}','${ids.home}','${ids.away}','${ids.user}');
insert into analysis_sessions(id,organization_id,match_id,analyst_id) values('${benchSession}','${ids.org}','${benchMatch}','${ids.user}');`);
const rosterInput = {id:crypto.randomUUID(),organization_id:ids.org,match_id:benchMatch,player_id:ids.player,team_id:ids.home,side:"home",starting:true};
const rosterOp = crypto.randomUUID();
for (let i=0;i<2;i++) await db.query("select apply_workspace_change('match_roster',$1::jsonb,0,$2)", [JSON.stringify(rosterInput),rosterOp]);
await db.query("select record_substitution($1::jsonb)", [JSON.stringify({id:crypto.randomUUID(),organization_id:ids.org,match_id:benchMatch,analysis_session_id:benchSession,team_id:ids.home,out_player_id:null,in_player_id:ids.player,period:1,clock_ms:0,video_ms:null,position:"CB"})]);
await db.exec(`insert into videos(id,organization_id,match_id,storage_mode,local_fingerprint,duration_ms,created_by) values('${benchVideo}','${ids.org}','${benchMatch}','local','bench-video',120000,'${ids.user}');
update analysis_sessions set video_id='${benchVideo}' where id='${benchSession}';
insert into events(id,organization_id,analysis_session_id,match_id,team_id,actor_player_id,timestamp_ms,period,event_type,created_by) values('${benchEvent}','${ids.org}','${benchSession}','${benchMatch}','${ids.home}','${ids.player}',10000,1,'shot','${ids.user}');
insert into bench_marks(id,organization_id,match_id,period,clock_ms,kind,side,player_id,event_id,shot_result) values('${benchMark}','${ids.org}','${benchMatch}',1,10000,'goal','home','${ids.player}','${benchEvent}','goal');`);
await denied(db,`insert into bench_marks(organization_id,match_id,period,clock_ms,kind,side,event_id) values('${ids.org}','${benchMatch}',1,10000,'goal','home','${benchEvent}')`);
await denied(db,`update bench_marks set event_id='${ids.event}' where id='${benchMark}'`);
await denied(db,`update bench_marks set player_id='${ids.keeper}' where id='${benchMark}'`);
await denied(db,`update analysis_sessions set video_id='${ids.video}' where id='${benchSession}'`);
await db.exec("reset role");
console.log("PASS: offline roster receipt, video-free substitution, first video attachment, scoped bench evidence and unique canonical link");
const benchTimes = await db.query("select clock_known, captured_at from bench_marks where id = $1", [benchMark]);
if (benchTimes.rows[0]?.clock_known !== true || benchTimes.rows[0]?.captured_at !== null)
  throw new Error("Legacy bench marks must retain their clock and lack a device capture time");
await asUser(db, ids.user);
await db.query("select apply_workspace_change('match_roster',$1::jsonb,0,$2)", [JSON.stringify({id:crypto.randomUUID(),organization_id:ids.org,match_id:benchMatch,player_id:ids.keeper,team_id:ids.away,side:"away",starting:true}),crypto.randomUUID()]);
await db.exec(`
insert into public.on_court_intervals(organization_id,analysis_session_id,match_id,team_id,player_id,position,period,start_clock_ms) values('${ids.org}','${benchSession}','${benchMatch}','${ids.home}','${ids.player}','CB',2,0),('${ids.org}','${benchSession}','${benchMatch}','${ids.away}','${ids.keeper}','GK',2,1000);`);
await assert.rejects(db.query("select public.close_period_intervals($1::jsonb)", [JSON.stringify({operation_id:crypto.randomUUID(),organization_id:ids.org,analysis_session_id:benchSession,period:2,end_clock_ms:500})]));
assert.equal((await db.query(`select count(*)::int n from public.on_court_intervals where analysis_session_id='${benchSession}' and period=2 and end_clock_ms is null`)).rows[0].n, 2);
const closeOp = crypto.randomUUID();
const closePayload = JSON.stringify({operation_id:closeOp,organization_id:ids.org,analysis_session_id:benchSession,period:2,end_clock_ms:15000});
const closeFirst = (await db.query("select public.close_period_intervals($1::jsonb) result", [closePayload])).rows[0].result;
assert.deepEqual(closeFirst, { status: "applied", closed: 2 });
const closeRetry = (await db.query("select public.close_period_intervals($1::jsonb) result", [closePayload])).rows[0].result;
assert.deepEqual(closeRetry, closeFirst);
assert.equal((await db.query(`select count(*)::int n from public.on_court_intervals where analysis_session_id='${benchSession}' and period=2 and end_clock_ms=15000`)).rows[0].n, 2);
await asUser(db, ids.other);
await assert.rejects(db.query("select public.close_period_intervals($1::jsonb)", [JSON.stringify({operation_id:crypto.randomUUID(),organization_id:ids.org,analysis_session_id:benchSession,period:2,end_clock_ms:20000})]));
await db.exec("reset role");
console.log("PASS: atomic close_period_intervals, rollback guard, idempotent retry and org isolation");
const fresh = await initialize();
await migrate(fresh, migrations);
console.log("PASS: clean installation");
if (process.argv.includes("--types")) {
  const { generateTypes } = await import("./catalog-types.mjs");
  await writeFile(
    resolve(root, "lib/supabase/database.types.ts"),
    await generateTypes(db),
  );
  console.log("Generated catalog types including RPCs and relationships");
}
await db.close();
await fresh.close();
