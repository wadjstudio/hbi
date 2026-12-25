import egyptClubs from "./egypt-clubs.json";
import { referenceMatch } from "./reference-match";

const roster = "https://www.ihf.info/sites/default/files/competitions/5bf4e310-845b-4f5b-87c2-c3621c5bab68/pdf/";
const featured = [
  { ar: "نادي طنطا الرياضي", en: "Tanta SC", aliases: ["طنطا", "نادي طنطا", "نادي طنطا الرياضي", "Tanta", "Tanta SC", "Tanta Sporting Club"], logo: "/brand/tanta-crest.png", source: "", provisional: false, players: [] },
  { ...referenceMatch.home, logo: "https://board.alahlyegypt.com/storage/sports/nlcX16IQeJl89bLgHcLCXqOwU8efT3GzpUdBXJP3.png",
    source: roster + "Provisional/AHL.pdf", provisional: true,
    players: [
      { first: "Abdelrahman", last: "Homayed", ar: "عبد الرحمن حميد", position: "GK", number: 1 },
      { first: "Mohsen", last: "Ramadan", ar: "محسن رمضان", position: "RB", number: 5 },
      { first: "Ahmed", last: "Awadalla", ar: "أحمد عوض الله", position: "LW", number: 99 },
    ] },
  { ...referenceMatch.away, logo: "https://www.ihf.info/sites/default/files/2019-08/Zamalek.jpg",
    source: roster + "ZAM.PDF", provisional: false,
    players: [{ first: "Ali", last: "Madbouly", ar: "علي مدبولي", position: "P", number: 98 }] },
];

export const directory = egyptClubs.map(club=>{
  const details=featured.find(team=>team.ar===club.ar);
  return {...club, aliases:[club.ar,club.en,...club.aliases],logo:details?.logo ?? "",source:details?.source ?? "",provisional:details?.provisional ?? false,players:details?.players ?? []};
});
export function sameClub(a:string,b:string) {
  return normalizedName(a) === normalizedName(b) || Boolean(clubFor(a) && clubFor(a) === clubFor(b));
}
export function normalizedName(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").trim().replace(/\s+/g, " ");
}
export function clubFor(name: string) {
  return directory.find(club => club.aliases.some(alias => normalizedName(alias) === normalizedName(name)));
}
