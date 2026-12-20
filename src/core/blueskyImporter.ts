// src/core/blueskyImporter.ts

export interface BlueskyPostCandidate {
  rkey: string;
  did: string;
  mediaRef: string;
  text: string;
  thumbUrl: string;
  createdAt: string;
  foodScore?: number;
  detectedLabel?: string;
}

export interface ScanResponse {
  totalScanned: number;
  foodCount: number;
  posts: BlueskyPostCandidate[];
}

// Sostituisci con l'IP del tuo VPS (o con https://kettemagni.it quando lo metti sotto reverse proxy)
const VISION_API_HOST = "api.kettemagni.it"; 

export async function scanBlueskyFoodServer(
  handleInput: string,
  maxPosts = 300,
  threshold = 0.08
): Promise<ScanResponse> {
  const actor = handleInput.trim().replace(/^@/, "");
  if (!actor) throw new Error("Inserisci un handle Bluesky valido");

  const protocol = VISION_API_HOST.includes("kettemagni.it") ? "https" : "http";
  const endpoint = `${protocol}://${VISION_API_HOST}/api/scan-bluesky?handle=${encodeURIComponent(actor)}&max_posts=${maxPosts}&threshold=${threshold}`;

  const res = await fetch(endpoint);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Errore dal motore Vision (${res.status})`);
  }

  return (await res.json()) as ScanResponse;
}

export async function resolveBlueskyMedia(mediaRef: string): Promise<{ images: string[]; postUrl: string } | null> {
  if (!mediaRef.startsWith("bsky:")) return null;
  const [did, rkey] = mediaRef.slice(5).split("/");
  if (!did || !rkey) return null;

  const atUri = `at://${did}/app.bsky.feed.post/${rkey}`;
  const apiHost = "public.api.bsky.app";
  const endpoint = `https://${apiHost}/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(atUri)}&depth=0`;

  try {
    const res = await fetch(endpoint);
    if (!res.ok) return null;
    const data = await res.json();
    const images = data?.thread?.post?.embed?.images || [];
    const handle = data?.thread?.post?.author?.handle || did;
    const bskyHost = "bsky.app";

    return {
      images: images.map((img: any) => img.thumb || img.fullsize),
      postUrl: `https://${bskyHost}/profile/${handle}/post/${rkey}`
    };
  } catch {
    return null;
  }
}

