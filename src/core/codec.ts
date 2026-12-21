// src/core/codec.ts
export type CompactPlace = [
  name: string,
  lat: number,
  lng: number,
  rating: number,
  catId: number,
  note: string,
  mediaRefs?: string | string[]
];

export type KettemagniPayloadV1 = [
  version: 1,
  title: string,
  profile: [archetypeId: number, modifierId: number, geoId: number],
  places: CompactPlace[]
];

export interface Place {
  name: string;
  lat: number;
  lng: number;
  rating: number;
  catId: number;
  note: string;
  mediaRefs?: string[];
  mediaRef?: string; // legacy support
}

export interface KettemagniMap {
  version: 1;
  title: string;
  profile: {
    archetypeId: number;
    modifierId: number;
    geoId: number;
  };
  places: Place[];
}

const BASE45_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

function encodeBase45(bytes: Uint8Array): string {
  let output = "";
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const x = (bytes[i] << 8) + bytes[i + 1];
      const e = Math.floor(x / (45 * 45));
      const rem = x % (45 * 45);
      const d = Math.floor(rem / 45);
      const c = rem % 45;
      output += BASE45_CHARSET[c] + BASE45_CHARSET[d] + BASE45_CHARSET[e];
    } else {
      const x = bytes[i];
      const d = Math.floor(x / 45);
      const c = x % 45;
      output += BASE45_CHARSET[c] + BASE45_CHARSET[d];
    }
  }
  return output;
}

function decodeBase45(str: string): Uint8Array {
  const output: number[] = [];
  for (let i = 0; i < str.length; i += 3) {
    if (i + 2 < str.length) {
      const c = BASE45_CHARSET.indexOf(str[i]);
      const d = BASE45_CHARSET.indexOf(str[i + 1]);
      const e = BASE45_CHARSET.indexOf(str[i + 2]);
      if (c < 0 || d < 0 || e < 0) throw new Error("Carattere Base45 non valido");
      const x = c + d * 45 + e * 45 * 45;
      output.push(x >> 8, x & 0xff);
    } else if (i + 1 < str.length) {
      const c = BASE45_CHARSET.indexOf(str[i]);
      const d = BASE45_CHARSET.indexOf(str[i + 1]);
      if (c < 0 || d < 0) throw new Error("Carattere Base45 non valido");
      output.push(c + d * 45);
    } else {
      throw new Error("Lunghezza Base45 non valida");
    }
  }
  return new Uint8Array(output);
}

async function compressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function decompressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function encodeMapToHash(map: KettemagniMap): Promise<string> {
  const compactPlaces: CompactPlace[] = map.places.map((p) => {
    const base: CompactPlace = [
      p.name.trim(),
      Number(p.lat.toFixed(5)),
      Number(p.lng.toFixed(5)),
      Math.min(5, Math.max(1, Math.round(p.rating))),
      p.catId,
      p.note.trim()
    ];
    const refs = p.mediaRefs && p.mediaRefs.length > 0 ? p.mediaRefs : (p.mediaRef ? [p.mediaRef] : []);
    if (refs.length === 1) {
      base.push(refs[0]);
    } else if (refs.length > 1) {
      base.push(refs);
    }
    return base;
  });

  const payload: KettemagniPayloadV1 = [
    1,
    map.title.trim(),
    [map.profile.archetypeId, map.profile.modifierId, map.profile.geoId],
    compactPlaces
  ];

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressDeflateRaw(jsonBytes);
  const b45 = encodeBase45(compressed).replace(/ /g, "_");
  return `v1:${b45}`;
}

export async function decodeHashToMap(hash: string): Promise<KettemagniMap | null> {
  const cleanHash = hash.replace(/^#/, "").trim();
  if (!cleanHash.startsWith("v1:")) return null;

  const b45 = cleanHash.slice(3).replace(/_/g, " ");
  const compressed = decodeBase45(b45);
  const jsonBytes = await decompressDeflateRaw(compressed);
  const payload = JSON.parse(new TextDecoder().decode(jsonBytes)) as KettemagniPayloadV1;

  if (payload[0] !== 1) throw new Error("Versione payload non supportata");

  return {
    version: 1,
    title: payload[1],
    profile: {
      archetypeId: payload[2][0],
      modifierId: payload[2][1],
      geoId: payload[2][2]
    },
    places: payload[3].map((p) => {
      let mediaRefs: string[] = [];
      if (typeof p[6] === "string") {
        mediaRefs = [p[6]];
      } else if (Array.isArray(p[6])) {
        mediaRefs = p[6].filter((item): item is string => typeof item === "string");
      }
      return {
        name: p[0],
        lat: p[1],
        lng: p[2],
        rating: p[3],
        catId: p[4],
        note: p[5],
        mediaRefs,
        mediaRef: mediaRefs[0]
      };
    })
  };
}
