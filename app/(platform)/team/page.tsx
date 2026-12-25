import { TeamPage } from '@/components/workspace/team';
export default async function Page({searchParams}:{searchParams:Promise<{team?:string}>}){return <TeamPage teamId={(await searchParams).team}/>;}
