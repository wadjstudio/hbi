import { TrainingWeek } from "@/components/workspace/training-week";
export default async function Page({ searchParams }: {searchParams: Promise<{clip?:string; session?:string;team?:string}>}) {
 const params=await searchParams;
 return <TrainingWeek key={JSON.stringify([params.session, params.clip, params.team])} clipId={params.clip} sessionId={params.session} teamId={params.team}/>;
}
