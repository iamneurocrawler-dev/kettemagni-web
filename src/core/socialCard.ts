// src/core/socialCard.ts
import QRCodeStyling from "qr-code-styling";
import type { KettemagniMap } from "./codec";
import type { ComputedProfile } from "./profiler";

/**
 * Disegna l'emoji su un piccolo canvas nativo (zero problemi di parsing SVG/CORS)
 */
function emojiToDataUrl(emoji: string, bgColor: string): string {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = "68px system-ui, Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, 64, 70);

  return c.toDataURL("image/png");
}

/**
 * Genera il QR Code artistico come immagine HTML
 */
export async function generateArtisticQRImage(
  url: string,
  profile: ComputedProfile
): Promise<HTMLImageElement> {
  const qr = new QRCodeStyling({
    width: 520,
    height: 520,
    type: "canvas",
    data: url,
    image: emojiToDataUrl(profile.emoji, profile.palette.bg),
    margin: 12,
    qrOptions: {
      errorCorrectionLevel: "M"
    },
    dotsOptions: {
      type: "extra-rounded",
      gradient: {
        type: "linear",
        rotation: 0.78,
        colorStops: [
          { offset: 0, color: profile.palette.primary },
          { offset: 1, color: "#ffffff" }
        ]
      }
    },
    cornersSquareOptions: {
      type: "extra-rounded",
      color: profile.palette.primary
    },
    cornersDotOptions: {
      type: "dot",
      color: "#ffffff"
    },
    backgroundOptions: {
      color: "#18181b"
    },
    imageOptions: {
      margin: 6,
      imageSize: 0.28
    }
  });

  const raw = await qr.getRawData("png");
  if (!raw) throw new Error("Impossibile generare immagine QR");

  const blob = raw instanceof Blob ? raw : new Blob([raw as any], { type: "image/png" });

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(objectUrl);
      reject(e);
    };
    img.src = objectUrl;
  });
}

/**
 * Disegna la Social Card completa (1080x1350px) e restituisce un Blob PNG
 */
export async function renderSocialCardBlob(
  mapData: KettemagniMap,
  profile: ComputedProfile,
  fullUrl: string
): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // 1. Sfondo scuro con gradiente radiale
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width / 2, 420, 60, width / 2, 420, 680);
  glow.addColorStop(0, `${profile.palette.primary}33`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // 2. Costellazione geografica stilizzata dei locali
  if (mapData.places.length > 0) {
    const lats = mapData.places.map((p) => p.lat);
    const lngs = mapData.places.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const padX = 140;
    const padY = 220;
    const spanLng = Math.max(maxLng - minLng, 0.01);
    const spanLat = Math.max(maxLat - minLat, 0.01);

    const points = mapData.places.map((p) => ({
      x: padX + ((p.lng - minLng) / spanLng) * (width - padX * 2),
      y: padY + (1 - (p.lat - minLat) / spanLat) * 860
    }));

    ctx.strokeStyle = `${profile.palette.primary}44`;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    points.forEach((pt) => {
      ctx.fillStyle = profile.palette.primary;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // 3. Intestazione Brand e Titolo
  ctx.fillStyle = "#a1a1aa";
  ctx.font = "600 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("KETTEMAGNI.IT • IMPRONTA GASTRONOMICA", width / 2, 95);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 54px system-ui, -apple-system, sans-serif";
  ctx.fillText(mapData.title.slice(0, 28), width / 2, 168);

  // 4. Pillola Archetipo ("Che Mangiatore Sei?")
  const badgeText = `${profile.emoji}  ${profile.title}`;
  ctx.font = "700 34px system-ui, -apple-system, sans-serif";
  const textWidth = ctx.measureText(badgeText).width;
  const pillW = Math.min(width - 100, textWidth + 70);
  const pillH = 68;
  const pillX = (width - pillW) / 2;
  const pillY = 205;

  ctx.fillStyle = "#18181b";
  ctx.strokeStyle = profile.palette.primary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 34);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = profile.palette.primary;
  ctx.fillText(badgeText, width / 2, pillY + 46);

  // 5. QR Code Artistico al centro
  const qrImg = await generateArtisticQRImage(fullUrl, profile);
  const qrSize = 540;
  const qrX = (width - qrSize) / 2;
  const qrY = 335;

  ctx.fillStyle = "#18181b";
  ctx.strokeStyle = "#3f3f46";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 36);
  ctx.fill();
  ctx.stroke();

  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

  // 6. Top 3 Locali
  const topPlaces = mapData.places.slice(0, 3);
  let listY = 980;
  ctx.fillStyle = "#e4e4e7";
  ctx.font = "600 30px system-ui, -apple-system, sans-serif";
  topPlaces.forEach((p) => {
    ctx.fillText(`📍 ${p.name}  ${"★".repeat(p.rating)}`, width / 2, listY);
    listY += 48;
  });

  if (mapData.places.length > 3) {
    ctx.fillStyle = "#a1a1aa";
    ctx.font = "500 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(`+ altri ${mapData.places.length - 3} locali nella mappa`, width / 2, listY);
  }

  // 7. Footer CTA
  ctx.fillStyle = profile.palette.primary;
  ctx.font = "700 30px system-ui, -apple-system, sans-serif";
  ctx.fillText("Scansiona per esplorare i locali o scoprire che mangiatore sei", width / 2, 1255);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Errore creazione PNG Social Card"));
    }, "image/png");
  });
}

