export type ShareCardData = {
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  period: number;
  clockText: string;
  dateText: string;
  saves: number;
  turnovers: number;
  suspensions: number;
  marksCount: number;
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export async function renderMatchShareCard(data: ShareCardData): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, "#050A0E");
  bg.addColorStop(0.5, "#081218");
  bg.addColorStop(1, "#0C212A");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle ambient radial glows
  const cyanGlow = ctx.createRadialGradient(220, 260, 40, 220, 260, 460);
  cyanGlow.addColorStop(0, "rgba(17, 211, 215, 0.16)");
  cyanGlow.addColorStop(1, "rgba(17, 211, 215, 0)");
  ctx.fillStyle = cyanGlow;
  ctx.fillRect(0, 0, 1080, 1350);

  const goldGlow = ctx.createRadialGradient(860, 1080, 40, 860, 1080, 440);
  goldGlow.addColorStop(0, "rgba(216, 181, 123, 0.15)");
  goldGlow.addColorStop(1, "rgba(216, 181, 123, 0)");
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, 1080, 1350);

  // Outer frame card
  ctx.fillStyle = "rgba(13, 22, 29, 0.92)";
  drawRoundRect(ctx, 72, 92, 936, 1166, 36);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#263A47";
  ctx.stroke();

  // Top cyan-to-gold hairline pill
  const bar = ctx.createLinearGradient(150, 92, 930, 92);
  bar.addColorStop(0, "#11D3D7");
  bar.addColorStop(1, "#D8B57B");
  ctx.fillStyle = bar;
  drawRoundRect(ctx, 150, 92, 780, 8, 4);
  ctx.fill();

  // Optional logo emblem
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = "/brand/icon-192.png";
    });
    if (img.naturalWidth > 0) {
      ctx.drawImage(img, 480, 152, 120, 120);
    }
  } catch {
    // Render cleanly without image if unavailable offline.
  }

  // Brand title
  ctx.textAlign = "center";
  ctx.fillStyle = "#F4F1E8";
  ctx.font = "800 44px system-ui, -apple-system, sans-serif";
  ctx.fillText("SESEN", 540, 326);
  ctx.fillStyle = "#D8B57B";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("HANDBALL INTELLIGENCE · ملخّص الدكة", 540, 364);

  // Scoreboard panel
  ctx.fillStyle = "#0B1E26";
  drawRoundRect(ctx, 128, 430, 824, 340, 28);
  ctx.fill();
  ctx.strokeStyle = "#2F5864";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#9BB1BC";
  ctx.font = "600 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(`الشوط ${data.period} · ${data.clockText} · ${data.dateText}`, 540, 492);

  // Team names & scores
  ctx.fillStyle = "#F4F1E8";
  ctx.font = "700 38px system-ui, -apple-system, sans-serif";
  ctx.fillText(data.homeName.slice(0, 18), 310, 568);
  ctx.fillText(data.awayName.slice(0, 18), 770, 568);

  ctx.fillStyle = "#11D3D7";
  ctx.font = "900 128px system-ui, -apple-system, sans-serif";
  ctx.fillText(String(data.homeScore), 310, 704);
  ctx.fillStyle = "#D8B57B";
  ctx.fillText(String(data.awayScore), 770, 704);
  ctx.fillStyle = "#6F8996";
  ctx.font = "700 68px system-ui, -apple-system, sans-serif";
  ctx.fillText("—", 540, 690);

  // 3 Stat tiles
  const stats = [
    { label: "تصديات", value: String(data.saves), color: "#77DB4B" },
    { label: "فقد كرة", value: String(data.turnovers), color: "#FF7878" },
    { label: "إيقافات", value: String(data.suspensions), color: "#F2CC44" },
  ];
  stats.forEach((item, idx) => {
    const x = 128 + idx * 284;
    ctx.fillStyle = "#10212D";
    drawRoundRect(ctx, x, 830, 256, 200, 24);
    ctx.fill();
    ctx.strokeStyle = "#263A47";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = item.color;
    ctx.font = "800 72px system-ui, -apple-system, sans-serif";
    ctx.fillText(item.value, x + 128, 926);

    ctx.fillStyle = "#B6C4CF";
    ctx.font = "600 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(item.label, x + 128, 984);
  });

  // Footer note (honest sample attribution)
  ctx.fillStyle = "#95A8B6";
  ctx.font = "500 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(`مبني على ${data.marksCount} علامة مسجّلة على دكة SESEN`, 540, 1118);
  ctx.fillStyle = "#D8B57B";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("hbi.wadj.online", 540, 1192);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode PNG"));
    }, "image/png");
  });
}

export async function shareOrDownloadMatchCard(data: ShareCardData): Promise<"shared" | "downloaded"> {
  const blob = await renderMatchShareCard(data);
  const fileName = `SESEN-${data.homeScore}-${data.awayScore}.png`;
  const file = new File([blob], fileName, { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: `SESEN · ${data.homeName} ${data.homeScore}–${data.awayScore} ${data.awayName}`,
        files: [file],
      });
      return "shared";
    } catch {
      // User cancelled or share unsupported — fall through to download only on non-abort?
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return "downloaded";
}
