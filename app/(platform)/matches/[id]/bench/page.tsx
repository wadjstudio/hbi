import { Bench } from "@/components/workspace/bench";
export default async function Page({params}:{params:Promise<{id:string}>}) {
 return <Bench matchId={(await params).id}/>;
}
