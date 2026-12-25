import { z } from "zod";
import { clubFor, normalizedName } from "./coach-directory";

const player = z.object({
  name: z.string().trim().min(3).max(160).refine(value => value.includes(" ")),
  review: z.boolean(),
}).strict();
const fixture = z.object({
  number: z.number().int().positive(),
  round: z.number().int().positive(),
  page: z.number().int().positive(),
  opponent: z.string().trim().min(1).max(150),
  home: z.boolean(),
  startsAt: z.iso.datetime({offset:true}),
  venue: z.string().trim().min(1).max(150),
}).strict();
const packet = z.object({
  format: z.literal("sesen-team-v1"),
  team: z.string().min(1).max(150),
  season: z.string().min(1).max(32),
  players: z.array(player).max(100),
  fixtures: z.array(fixture).max(150),
}).strict();
export type CoachPacket = z.infer<typeof packet>;
export function parseCoachPacket(raw: string, team: string) {
  const data = packet.parse(JSON.parse(raw));
  if (normalizedName(data.team) !== normalizedName(team) && !(clubFor(team) && clubFor(data.team) === clubFor(team))) throw new Error("team");
  if (new Set(data.fixtures.map(f=>f.number)).size !== data.fixtures.length) throw new Error("fixtures");
  return data;
}
export function inputLocalTime(instant: string) {
  const d = new Date(instant);
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
