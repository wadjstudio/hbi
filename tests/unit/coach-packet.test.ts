import {describe,expect,it} from "vitest";
import {parseCoachPacket,inputLocalTime} from "@/features/matches/coach-packet";
const fixture={number:1,round:1,page:7,opponent:"فريق اختباري",home:false,startsAt:"2026-12-13T14:00:00+02:00",venue:"صالة الاختبار"};
const source={format:"sesen-team-v1",team:"طنطا",season:"2026",players:[{name:"لاعب تجريبي",review:true}],fixtures:[fixture]};
describe("local team packet",()=>{
  it("accepts the selected club alias and retains source match and review markers",()=>{expect(parseCoachPacket(JSON.stringify(source),"Tanta SC")).toEqual(source);});
  it("rejects another team, extra personal data and duplicate match numbers",()=>{
    expect(()=>parseCoachPacket(JSON.stringify(source),"الزمالك")).toThrow();
    expect(()=>parseCoachPacket(JSON.stringify({...source,players:[{...source.players[0],dob:"2000-01-01"}]}),"طنطا")).toThrow();
    expect(()=>parseCoachPacket(JSON.stringify({...source,fixtures:[fixture,fixture]}),"طنطا")).toThrow();
  });
  it("preserves the Cairo kickoff instant through the local date control",()=>{expect(new Date(inputLocalTime(fixture.startsAt)).toISOString()).toBe("2026-12-13T12:00:00.000Z");});
});
