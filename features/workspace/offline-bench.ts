import { z } from "zod";

const key = "sesen:offline-bench:v1";
const grantSchema = z.object({
  user: z.uuid(),
  org: z.uuid(),
  match: z.uuid(),
  role: z.enum(["owner", "technical_director", "head_coach", "assistant_coach", "analyst"]),
  expires: z.number().int(),
});
export type OfflineBenchGrant = z.infer<typeof grantSchema>;

export function readOfflineBench() {
  try {
    const result = grantSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    return result.success && result.data.expires > Date.now() ? result.data : null;
  } catch {
    return null;
  }
}

export function saveOfflineBench(grant: Omit<OfflineBenchGrant, "expires" | "role"> & { role: string }) {
  const approved = grantSchema.parse({ ...grant, expires: Date.now() + 24 * 60 * 60 * 1000 });
  localStorage.setItem(key, JSON.stringify(approved));
}

export function clearOfflineBench() {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage restrictions must not prevent the account from signing out.
  }
}

export async function prepareOfflineBench(grant: Parameters<typeof saveOfflineBench>[0]) {
  if (!("serviceWorker" in navigator)) throw new Error("Offline preparation is unavailable on this browser.");
  const registration = await navigator.serviceWorker.register("/sesen-offline.js");
  const active = registration.active ?? (await navigator.serviceWorker.ready).active;
  if (!active) throw new Error("Offline preparation did not start.");
  const channel = new MessageChannel();
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      channel.port1.close();
      reject(new Error("Offline preparation took too long. Try again on Wi-Fi."));
    }, 90000);
    channel.port1.onmessage = (event: MessageEvent<boolean>) => {
      window.clearTimeout(timer);
      channel.port1.close();
      if (event.data === true) resolve();
      else reject(new Error("Could not download the offline workspace. Try again on Wi-Fi."));
    };
    active.postMessage("PREPARE_BENCH", [channel.port2]);
  });
  saveOfflineBench(grant);
  void navigator.storage?.persist?.().catch(() => false);
}
