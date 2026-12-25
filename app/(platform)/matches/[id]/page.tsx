import { MatchEntry } from "@/components/workspace/match-preparation";
import { Bench } from "@/components/workspace/bench";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (query.mode === "bench") return <Bench matchId={id} />;
  const event = typeof query.event === "string" ? query.event : "";
  const session = typeof query.session === "string" ? query.session : "";
  const position =
    typeof query.at === "string" && /^\d+$/.test(query.at)
      ? Number(query.at)
      : 0;
  const at = Number.isSafeInteger(position) ? position : 0;
  const tab = query.tab === "events" || query.tab === "clips" ? query.tab : "analytics";
  return (
    <MatchEntry
      key={`${id}:${tab}:${event}:${session}:${at}:${query.edit === "1" ? "edit" : "view"}`}
      matchId={id}
      initialSession={session}
      initialTimeMs={at}
      initialTab={tab}
      forcePreparation={query.prepare === "1"}
      forceAnalysis={query.mode === "analysis" || Boolean(query.at || query.tab || query.event || query.session || query.edit)}
    />
  );
}
