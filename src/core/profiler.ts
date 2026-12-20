// src/core/profiler.ts
import type { Place } from "./codec";

export interface FoodCategory {
  id: number;
  label: string;
  emoji: string;
  archetypeNoun: string;
  palette: { primary: string; bg: string };
}

export const FOOD_CATEGORIES: FoodCategory[] = [
  { id: 0, label: "Street Food & Forno", emoji: "🥙", archetypeNoun: "Streetfooder", palette: { primary: "#f59e0b", bg: "#1c1917" } },
  { id: 1, label: "Osteria & Tradizione", emoji: "🍝", archetypeNoun: "Avventore di Locanda", palette: { primary: "#ea580c", bg: "#1c1917" } },
  { id: 2, label: "Pizzeria & Lievitati", emoji: "🍕", archetypeNoun: "Maestro del Lievito", palette: { primary: "#ef4444", bg: "#18181b" } },
  { id: 3, label: "Fine Dining & Gourmet", emoji: "🍷", archetypeNoun: "Esteta del Palato", palette: { primary: "#a855f7", bg: "#18181b" } },
  { id: 4, label: "Etnico & Fusion", emoji: "🍜", archetypeNoun: "Nomade Globale", palette: { primary: "#10b981", bg: "#090d16" } },
  { id: 5, label: "Pasticceria & Caffè", emoji: "🥐", archetypeNoun: "Alchimista Dolce", palette: { primary: "#ec4899", bg: "#1f161d" } }
];

interface RegionDef {
  id: number;
  adjective: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

// Bounding box semplificati delle regioni italiane (zero dipendenze esterne)
const ITALIAN_REGIONS: RegionDef[] = [
  { id: 1, adjective: "Piemontese", minLat: 44.06, maxLat: 46.46, minLng: 6.62, maxLng: 9.21 },
  { id: 2, adjective: "Valdostano", minLat: 45.46, maxLat: 45.99, minLng: 6.80, maxLng: 7.94 },
  { id: 3, adjective: "Lombardo", minLat: 44.68, maxLat: 46.63, minLng: 8.49, maxLng: 11.42 },
  { id: 4, adjective: "Trentino", minLat: 45.67, maxLat: 47.09, minLng: 10.38, maxLng: 12.48 },
  { id: 5, adjective: "Veneto", minLat: 44.79, maxLat: 46.68, minLng: 10.62, maxLng: 13.10 },
  { id: 6, adjective: "Friulano", minLat: 45.58, maxLat: 46.65, minLng: 12.33, maxLng: 13.91 },
  { id: 7, adjective: "Ligure", minLat: 43.77, maxLat: 44.68, minLng: 7.49, maxLng: 10.07 },
  { id: 8, adjective: "Emiliano-Romagnolo", minLat: 43.73, maxLat: 45.14, minLng: 9.19, maxLng: 12.75 },
  { id: 9, adjective: "Toscano", minLat: 42.23, maxLat: 44.47, minLng: 9.68, maxLng: 12.37 },
  { id: 10, adjective: "Umbro", minLat: 42.36, maxLat: 43.61, minLng: 11.89, maxLng: 13.26 },
  { id: 11, adjective: "Marchigiano", minLat: 42.68, maxLat: 43.97, minLng: 12.18, maxLng: 13.92 },
  { id: 12, adjective: "Laziale", minLat: 41.19, maxLat: 42.83, minLng: 11.44, maxLng: 14.02 },
  { id: 13, adjective: "Abruzzese", minLat: 41.68, maxLat: 42.89, minLng: 13.01, maxLng: 14.78 },
  { id: 14, adjective: "Molisano", minLat: 41.36, maxLat: 42.06, minLng: 13.94, maxLng: 15.16 },
  { id: 15, adjective: "Campano", minLat: 39.99, maxLat: 41.50, minLng: 13.76, maxLng: 15.80 },
  { id: 16, adjective: "Pugliese", minLat: 39.78, maxLat: 42.23, minLng: 14.96, maxLng: 18.52 },
  { id: 17, adjective: "Lucano", minLat: 39.89, maxLat: 41.14, minLng: 15.33, maxLng: 16.86 },
  { id: 18, adjective: "Calabrese", minLat: 37.91, maxLat: 40.14, minLng: 15.62, maxLng: 17.21 },
  { id: 19, adjective: "Siciliano", minLat: 36.64, maxLat: 38.81, minLng: 11.92, maxLng: 15.65 },
  { id: 20, adjective: "Sardo", minLat: 38.85, maxLat: 41.31, minLng: 8.13, maxLng: 9.83 }
];

const MODIFIERS: Record<number, string> = {
  0: "",
  1: "Palato d'Oro",
  2: "Onnivoro Curioso",
  3: "Esploratore Seriale"
};

function detectRegionId(lat: number, lng: number): number {
  const match = ITALIAN_REGIONS.find(
    (r) => lat >= r.minLat && lat <= r.maxLat && lng >= r.minLng && lng <= r.maxLng
  );
  return match ? match.id : 99; // 99 = Internazionale / Estero
}

export interface ComputedProfile {
  archetypeId: number;
  modifierId: number;
  geoId: number;
  title: string;
  emoji: string;
  palette: { primary: string; bg: string };
}

/**
 * Calcola istantaneamente "Che Mangiatore Sei?" dai locali inseriti
 */
export function computeGastronomicProfile(places: Place[]): ComputedProfile {
  if (places.length === 0) {
    return {
      archetypeId: 0,
      modifierId: 0,
      geoId: 0,
      title: "Esploratore in cerca di tavola",
      emoji: "🍽️",
      palette: { primary: "#facc15", bg: "#141416" }
    };
  }

  // 1. Categoria dominante
  const catCounts = new Map<number, number>();
  let totalRating = 0;
  places.forEach((p) => {
    catCounts.set(p.catId, (catCounts.get(p.catId) || 0) + 1);
    totalRating += p.rating;
  });

  let dominantCatId = 1;
  let maxCatCount = 0;
  catCounts.forEach((count, catId) => {
    if (count > maxCatCount) {
      maxCatCount = count;
      dominantCatId = catId;
    }
  });

  const category = FOOD_CATEGORIES.find((c) => c.id === dominantCatId) || FOOD_CATEGORIES[1];

  // 2. Modificatore comportamentale
  let modifierId = 0;
  const avgRating = totalRating / places.length;
  if (catCounts.size >= 4) {
    modifierId = 2; // Onnivoro Curioso
  } else if (places.length >= 6 && avgRating >= 4.7) {
    modifierId = 1; // Palato d'Oro
  } else if (places.length >= 10) {
    modifierId = 3; // Esploratore Seriale
  }

  // 3. Regione geografica dominante o "Itinerante"
  const geoCounts = new Map<number, number>();
  places.forEach((p) => {
    const rId = detectRegionId(p.lat, p.lng);
    geoCounts.set(rId, (geoCounts.get(rId) || 0) + 1);
  });

  let dominantGeoId = 0;
  let maxGeoCount = 0;
  geoCounts.forEach((count, gId) => {
    if (count > maxGeoCount) {
      maxGeoCount = count;
      dominantGeoId = gId;
    }
  });

  const geoRatio = maxGeoCount / places.length;
  let geoLabel = "";

  if (geoCounts.size >= 3 && geoRatio < 0.5) {
    dominantGeoId = 50; // Itinerante
    geoLabel = "Itinerante";
  } else if (dominantGeoId === 99) {
    geoLabel = "Senza Confini";
  } else {
    const reg = ITALIAN_REGIONS.find((r) => r.id === dominantGeoId);
    geoLabel = reg ? reg.adjective : "";
  }

  const baseNoun = modifierId === 2 ? MODIFIERS[2] : category.archetypeNoun;
  const extraMod = modifierId === 1 || modifierId === 3 ? ` (${MODIFIERS[modifierId]})` : "";
  const fullTitle = `${baseNoun} ${geoLabel}${extraMod}`.trim();

  return {
    archetypeId: dominantCatId,
    modifierId,
    geoId: dominantGeoId,
    title: fullTitle,
    emoji: category.emoji,
    palette: category.palette
  };
}

