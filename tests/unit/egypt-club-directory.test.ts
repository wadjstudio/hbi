import {describe,it,expect} from "vitest";
import {clubFor,directory,sameClub} from "@/features/matches/coach-directory";
describe("Egyptian men's handball directory",()=>{
 it("keeps Tanta and its seven opponents in the Premier group",()=>{
   expect(directory.filter(c=>c.league==="premier").map(c=>c.id)).toEqual(["tanta","damanhour","safwa","ismaily","shibin","nasr-city","kafr-elsheikh","port-fouad"]);
   expect(directory.filter(c=>c.league==="pro")).toHaveLength(17);
 });
 it("resolves translated names and prevents alias self-matches",()=>{
   expect(sameClub("الأهلى","Al Ahly SC")).toBe(true);
   expect(sameClub("البنك الأهلي","الأهلي")).toBe(false);
   expect(clubFor("Sporting")?.group).toBe(2);
   expect(clubFor("Tanta")?.id).toBe("tanta");
   expect(new Set(directory.map(c=>c.id)).size).toBe(directory.length);
 });
});
