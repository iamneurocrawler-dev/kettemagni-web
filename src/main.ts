// src/main.ts
import "./style.css";
import { encodeMapToHash, decodeHashToMap } from "./core/codec";
import type { KettemagniMap, Place } from "./core/codec";
import { FOOD_CATEGORIES, computeGastronomicProfile } from "./core/profiler";
import { renderSocialCardBlob } from "./core/socialCard";
import { scanBlueskyFoodServer, resolveBlueskyMedia } from "./core/blueskyImporter";
import type { BlueskyPostCandidate } from "./core/blueskyImporter";


import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);




let currentMap: KettemagniMap = {
  version: 1,
  title: "I miei posti del cuore",
  profile: { archetypeId: 0, modifierId: 0, geoId: 0 },
  places: []
};

let pendingPlace: {
  name: string;
  lat: number;
  lng: number;
  catId: number;
  rating: number;
  mediaRefs?: string[];
} | null = null;

let pendingMediaRefs: string[] = [];
const markers: maplibregl.Marker[] = [];

const styleHost = "tiles.openfreemap.org";
const map = new maplibregl.Map({
  container: "map",
  style: `https://${styleHost}/styles/liberty`,
  center: [12.4964, 41.9028],
  zoom: 5.5
});

const titleInput = document.getElementById("map-title") as HTMLInputElement;
const profileBadge = document.getElementById("profile-badge") as HTMLDivElement;
const searchInput = document.getElementById("place-search") as HTMLInputElement;
const resultsList = document.getElementById("search-results") as HTMLUListElement;
const placesList = document.getElementById("places-list") as HTMLUListElement;
const byteCounter = document.getElementById("byte-counter") as HTMLDivElement;
const copyBtn = document.getElementById("copy-link-btn") as HTMLButtonElement;
const qrCardBtn = document.getElementById("qr-card-btn") as HTMLButtonElement;

const qaCard = document.getElementById("quick-add-card") as HTMLElement;
const qaPlaceName = document.getElementById("qa-place-name") as HTMLElement;
const qaCategories = document.getElementById("qa-categories") as HTMLDivElement;
const qaRatings = document.getElementById("qa-ratings") as HTMLDivElement;
const qaNote = document.getElementById("qa-note") as HTMLInputElement;
const qaSave = document.getElementById("qa-save") as HTMLButtonElement;
const qaCancel = document.getElementById("qa-cancel") as HTMLButtonElement;

function resetBskySearchBar() {
  pendingMediaRefs = [];
  searchInput.placeholder = "Cerca locale o clicca mappa...";
  searchInput.style.borderColor = "#3f3f46";
}

function openQuickAdd(name: string, lat: number, lng: number, defaultNote = "") {
  pendingPlace = {
    name,
    lat,
    lng,
    catId: 1,
    rating: 5,
    mediaRefs: [...pendingMediaRefs]
  };
  const hasPhotos = pendingPlace.mediaRefs && pendingPlace.mediaRefs.length > 0;
  qaPlaceName.textContent = hasPhotos ? `🦋 ${name} (${pendingPlace.mediaRefs!.length} foto)` : name;
  qaNote.value = defaultNote.slice(0, 80);
  renderQuickAddPills();
  renderQuickAddMediaPreview();
  qaCard.classList.remove("hidden");
  qaNote.focus();
}

function closeQuickAdd() {
  pendingPlace = null;
  qaCard.classList.add("hidden");
  resetBskySearchBar();
}

function renderQuickAddMediaPreview() {
  let previewContainer = document.getElementById("qa-media-preview");
  if (!previewContainer) {
    previewContainer = document.createElement("div");
    previewContainer.id = "qa-media-preview";
    previewContainer.style.cssText = "display:flex;gap:6px;overflow-x:auto;margin:6px 0;padding-bottom:4px;";
    qaNote.parentNode?.insertBefore(previewContainer, qaNote);
  }
  previewContainer.innerHTML = "";
  const refs = pendingPlace ? (pendingPlace.mediaRefs || []) : pendingMediaRefs;
  if (refs.length === 0) return;

  refs.forEach((ref, idx) => {
    const thumbBox = document.createElement("div");
    thumbBox.style.cssText = "position:relative;flex-shrink:0;width:50px;height:50px;border-radius:6px;overflow:hidden;border:1px solid #3f3f46;";
    
    const img = document.createElement("img");
    const foundPost = loadedBskyPosts.find(p => p.mediaRef === ref);
    img.src = foundPost ? foundPost.thumbUrl : "https://placehold.co/50x50?text=Foto";
    img.referrerPolicy = "no-referrer";
    img.style.cssText = "width:100%;height:100%;object-fit:cover;";
    thumbBox.appendChild(img);

    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.textContent = "✕";
    rmBtn.style.cssText = "position:absolute;top:1px;right:1px;background:rgba(0,0,0,0.7);color:#fff;border:none;border-radius:50%;width:18px;height:18px;font-size:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;";
    rmBtn.addEventListener("click", () => {
      if (pendingPlace) {
        pendingPlace.mediaRefs = pendingPlace.mediaRefs?.filter((_, i) => i !== idx);
        qaPlaceName.textContent = `🦋 ${pendingPlace.name} (${pendingPlace.mediaRefs?.length || 0} foto)`;
      } else {
        pendingMediaRefs = pendingMediaRefs.filter((_, i) => i !== idx);
      }
      renderQuickAddMediaPreview();
    });
    thumbBox.appendChild(rmBtn);
    previewContainer.appendChild(thumbBox);
  });
}

function renderQuickAddPills() {
  if (!pendingPlace) return;

  qaCategories.innerHTML = "";
  FOOD_CATEGORIES.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-btn ${pendingPlace?.catId === cat.id ? "active" : ""}`;
    btn.textContent = `${cat.emoji} ${cat.label.split("&")[0].trim()}`;
    btn.addEventListener("click", () => {
      if (pendingPlace) {
        pendingPlace.catId = cat.id;
        renderQuickAddPills();
      }
    });
    qaCategories.appendChild(btn);
  });

  qaRatings.innerHTML = "";
  [1, 2, 3, 4, 5].forEach((star) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-btn ${pendingPlace?.rating === star ? "active" : ""}`;
    btn.textContent = `${"★".repeat(star)}`;
    btn.addEventListener("click", () => {
      if (pendingPlace) {
        pendingPlace.rating = star;
        renderQuickAddPills();
      }
    });
    qaRatings.appendChild(btn);
  });
}

qaSave.addEventListener("click", () => {
  if (!pendingPlace) return;
  const newPlace: Place = {
    name: pendingPlace.name,
    lat: pendingPlace.lat,
    lng: pendingPlace.lng,
    catId: pendingPlace.catId,
    rating: pendingPlace.rating,
    note: qaNote.value.trim(),
    mediaRefs: pendingPlace.mediaRefs && pendingPlace.mediaRefs.length > 0 ? pendingPlace.mediaRefs : undefined,
    mediaRef: pendingPlace.mediaRefs && pendingPlace.mediaRefs.length > 0 ? pendingPlace.mediaRefs[0] : undefined
  };
  currentMap.places.push(newPlace);
  closeQuickAdd();
  syncStateAndUI();
});

qaCancel.addEventListener("click", closeQuickAdd);



async function syncStateAndUI() {
  currentMap.title = titleInput.value || "Kettemagni Map";

  const computed = computeGastronomicProfile(currentMap.places);
  currentMap.profile = {
    archetypeId: computed.archetypeId,
    modifierId: computed.modifierId,
    geoId: computed.geoId
  };

  const badgeIcon = document.getElementById("profile-badge-icon");
  const badgeTitle = document.getElementById("profile-badge-title");
  if (badgeIcon) badgeIcon.textContent = computed.emoji;
  if (badgeTitle) badgeTitle.textContent = computed.title;
  profileBadge.style.borderColor = computed.palette.primary;
  profileBadge.style.color = computed.palette.primary;
  qrCardBtn.style.backgroundColor = computed.palette.primary;

  const hash = await encodeMapToHash(currentMap);
  window.history.replaceState(null, "", `#${hash}`);
  const domain = "kettemagni.it";
  const fullLength = `https://${domain}/#${hash}`.length;
  byteCounter.textContent = `Impronta: ${fullLength} caratteri (${currentMap.places.length} locali)`;

  placesList.innerHTML = "";
  currentMap.places.forEach((p, idx) => {
    const cat = FOOD_CATEGORIES.find((c) => c.id === p.catId) || FOOD_CATEGORIES[1];
    const photoCount = (p.mediaRefs && p.mediaRefs.length > 0) ? p.mediaRefs.length : (p.mediaRef ? 1 : 0);
    const badgeText = photoCount > 1 ? `🦋x${photoCount}` : (photoCount === 1 ? "🦋" : "");
    const li = document.createElement("li");
    li.className = "place-card";
    li.innerHTML = `
      <div>
        <h3>${cat.emoji} ${p.name} <span style="color:#facc15;font-size:0.75rem">${"★".repeat(p.rating)}</span> ${badgeText}</h3>
        <p>${p.note || "Nessuna nota"}</p>
      </div>
      <button class="remove-btn" data-idx="${idx}">✕</button>
    `;
    li.querySelector(".remove-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      currentMap.places.splice(idx, 1);
      syncStateAndUI();
    });
    li.addEventListener("click", () => map.flyTo({ center: [p.lng, p.lat], zoom: 15 }));
    placesList.appendChild(li);
  });

  markers.forEach((m) => m.remove());
  markers.length = 0;

  if (currentMap.places.length > 0) {
    const bounds = new maplibregl.LngLatBounds();
    currentMap.places.forEach((p) => {
      const cat = FOOD_CATEGORIES.find((c) => c.id === p.catId) || FOOD_CATEGORIES[1];

      const el = document.createElement("div");
      el.className = "km-marker";
      el.style.borderColor = computed.palette.primary;
      el.innerHTML = `<span>${cat.emoji}</span><span>${p.name}</span>`;

      const navHost = "https://google.com";
      const navUrl = `https://${navHost}/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.lat},${p.lng}`)}`;
      const mediaContainerId = `media-${p.lat}-${p.lng}`.replace(/\./g, "_");

      const popup = new maplibregl.Popup({ offset: 18, closeButton: true }).setHTML(`
        <div style="min-width:180px;max-width:240px">
          <strong style="font-size:0.95rem;color:${computed.palette.primary}">${cat.emoji} ${p.name}</strong>
          <div style="color:#facc15;margin:3px 0">${"★".repeat(p.rating)}</div>
          <p style="color:#d4d4d8;margin-bottom:6px">${p.note || "Nessuna nota"}</p>
          <div id="${mediaContainerId}"></div>
          <a href="${navUrl}" target="_blank" rel="noopener" style="color:${computed.palette.primary};font-weight:600;text-decoration:none;font-size:0.78rem">📍 Apri su Maps →</a>
        </div>
      `);

      popup.on("open", async () => {
        const refs = (p.mediaRefs && p.mediaRefs.length > 0) ? p.mediaRefs : (p.mediaRef ? [p.mediaRef] : []);
        if (refs.length === 0) return;
        const container = document.getElementById(mediaContainerId);
        if (!container || container.dataset.loaded) return;
        container.dataset.loaded = "1";
        container.innerHTML = `<small style="color:#71717a">Caricamento foto Bluesky...</small>`;

        const resolvedImages: { imageUrl: string; postUrl: string }[] = [];
        for (const ref of refs) {
          const media = await resolveBlueskyMedia(ref);
          if (media && media.images.length > 0) {
            resolvedImages.push({ imageUrl: media.images[0], postUrl: media.postUrl });
          }
        }

        if (resolvedImages.length > 0) {
          container.innerHTML = "";
          if (resolvedImages.length === 1) {
            const link = document.createElement("a");
            link.href = resolvedImages[0].postUrl;
            link.target = "_blank";
            link.rel = "noopener";

            const thumb = document.createElement("img");
            thumb.src = resolvedImages[0].imageUrl;
            thumb.referrerPolicy = "no-referrer";
            thumb.alt = p.name;
            thumb.style.cssText = "width:100%;height:110px;object-fit:cover;border-radius:6px;margin:4px 0 6px;display:block;";

            link.appendChild(thumb);
            container.appendChild(link);
          } else {
            const gallery = document.createElement("div");
            gallery.style.cssText = "display:flex;gap:6px;overflow-x:auto;margin:4px 0 6px;padding-bottom:4px;scroll-snap-type:x mandatory;";
            resolvedImages.forEach((imgObj) => {
              const link = document.createElement("a");
              link.href = imgObj.postUrl;
              link.target = "_blank";
              link.rel = "noopener";
              link.style.cssText = "flex-shrink:0;scroll-snap-align:start;";

              const thumb = document.createElement("img");
              thumb.src = imgObj.imageUrl;
              thumb.referrerPolicy = "no-referrer";
              thumb.alt = p.name;
              thumb.style.cssText = "width:110px;height:110px;object-fit:cover;border-radius:6px;display:block;";

              link.appendChild(thumb);
              gallery.appendChild(link);
            });
            container.appendChild(gallery);
          }
        } else {
          container.innerHTML = "";
        }
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([p.lng, p.lat])
        .setPopup(popup)
        .addTo(map);

      el.addEventListener("mouseenter", () => {
        if (!popup.isOpen()) marker.togglePopup();
      });

      markers.push(marker);
      bounds.extend([p.lng, p.lat]);
    });
    map.fitBounds(bounds, { padding: 70, maxZoom: 14 });
  }
}

let searchTimeout: number;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimeout);
  const q = searchInput.value.trim();
  if (q.length < 3) {
    resultsList.innerHTML = "";
    return;
  }

  resultsList.innerHTML = `<li style="color:#a1a1aa">Ricerca in corso...</li>`;

  searchTimeout = window.setTimeout(async () => {
    try {
      const photonHost = "photon.komoot.io";
      const res = await fetch(`https://${photonHost}/api/?q=${encodeURIComponent(q)}&limit=5`);
      if (!res.ok) throw new Error("Photon non disponibile");
      const data = await res.json();

      resultsList.innerHTML = "";
      if (!data.features || data.features.length === 0) {
        resultsList.innerHTML = `<li style="color:#a1a1aa">Nessun luogo trovato</li>`;
        return;
      }

      data.features.forEach((f: any) => {
        const name = f.properties.name || q;
        const city = f.properties.city || f.properties.county || f.properties.country || "";
        const [lng, lat] = f.geometry.coordinates;

        const li = document.createElement("li");
        li.textContent = `${name} ${city ? `(${city})` : ""}`;
        li.addEventListener("click", () => {
          searchInput.value = "";
          resultsList.innerHTML = "";
          openQuickAdd(name, lat, lng);
        });
        resultsList.appendChild(li);
      });
    } catch (err) {
      console.error("Errore ricerca:", err);
      resultsList.innerHTML = `<li style="color:#ef4444">Errore di rete nella ricerca</li>`;
    }
  }, 350);
});

map.on("click", (e) => {
  const name = prompt("Nome del locale in questo punto:");
  if (!name || !name.trim()) return;
  openQuickAdd(name.trim(), e.lngLat.lat, e.lngLat.lng);
});

titleInput.addEventListener("input", syncStateAndUI);

copyBtn.addEventListener("click", async () => {
  const domain = "kettemagni.it";
  const hash = window.location.hash || "";
  const fullUrl = `https://${domain}/${hash}`;

  try {
    await navigator.clipboard.writeText(fullUrl);
  } catch {
    const tempInput = document.createElement("input");
    tempInput.value = fullUrl;
    document.body.appendChild(tempInput);
    tempInput.select();
    document.execCommand("copy");
    document.body.removeChild(tempInput);
  }

  copyBtn.textContent = "Link Impronta Copiato! ✓";
  setTimeout(() => (copyBtn.textContent = "🔗 Copia Link"), 2000);
});


const qrModal = document.getElementById("qr-modal") as HTMLDivElement;
const qrModalClose = document.getElementById("qr-modal-close") as HTMLButtonElement;
const qrPreviewContainer = document.getElementById("qr-preview-container") as HTMLDivElement;
const downloadCardBtn = document.getElementById("download-card-btn") as HTMLButtonElement;
const shareCardBtn = document.getElementById("share-card-btn") as HTMLButtonElement;
let latestCardBlob: Blob | null = null;

qrCardBtn.addEventListener("click", async () => {
  if (currentMap.places.length === 0) {
    alert("Aggiungi almeno un locale prima di generare l'impronta!");
    return;
  }

  qrModal.classList.remove("hidden");
  qrPreviewContainer.innerHTML = `<p style="color:#a1a1aa">Generazione impronta in corso...</p>`;

  try {
    const domain = "kettemagni.it";
    const fullUrl = `https://${domain}/${window.location.hash}`;
    const computed = computeGastronomicProfile(currentMap.places);

    latestCardBlob = await renderSocialCardBlob(currentMap, computed, fullUrl);
    const previewUrl = URL.createObjectURL(latestCardBlob);
    qrPreviewContainer.innerHTML = "";
    const previewImg = document.createElement("img");
    previewImg.src = previewUrl;
    previewImg.alt = "Impronta Kettemagni";
    qrPreviewContainer.appendChild(previewImg);
  } catch (err) {
    console.error("Errore generazione card:", err);
    qrPreviewContainer.innerHTML = `<p style="color:#ef4444">Errore nella generazione della card</p>`;
  }
});

qrModalClose.addEventListener("click", () => qrModal.classList.add("hidden"));

downloadCardBtn.addEventListener("click", () => {
  if (!latestCardBlob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(latestCardBlob);
  a.download = "kettemagni-impronta.png";
  a.click();
});

shareCardBtn.addEventListener("click", async () => {
  if (!latestCardBlob) return;
  const computed = computeGastronomicProfile(currentMap.places);
  const cleanHash = (window.location.hash || "").replace(/^#/, "");
  const apiHost = "api.kettemagni.it";
  const shareUrl = `https://${apiHost}/s?d=${encodeURIComponent(cleanHash)}`;

  // Copia anche la card PNG negli appunti come extra comodo
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": latestCardBlob })]);
  } catch {
    // Ignora se non supportato
  }

  const bskyHost = "bsky.app";
  const postText = encodeURIComponent(
    `Sono un ${computed.emoji} ${computed.title}!\nGuarda la mia impronta gastronomica su @kettemagni.it:\n${shareUrl}`
  );
  window.open(`https://${bskyHost}/intent/compose?text=${postText}`, "_blank");
});


const bskyOpenBtn = document.getElementById("bsky-open-btn") as HTMLButtonElement;
const bskyModal = document.getElementById("bsky-modal") as HTMLDivElement;
const bskyModalClose = document.getElementById("bsky-modal-close") as HTMLButtonElement;
const bskyHandleInput = document.getElementById("bsky-handle-input") as HTMLInputElement;
const bskyFetchBtn = document.getElementById("bsky-fetch-btn") as HTMLButtonElement;
const bskySensitivity = document.getElementById("bsky-sensitivity") as HTMLSelectElement;
const bskyStatus = document.getElementById("bsky-status") as HTMLDivElement;
const bskyLocalFilter = document.getElementById("bsky-local-filter") as HTMLInputElement;
const bskyGrid = document.getElementById("bsky-grid") as HTMLDivElement;
const bskyPagination = document.getElementById("bsky-pagination") as HTMLDivElement;
const bskyPrevPage = document.getElementById("bsky-prev-page") as HTMLButtonElement;
const bskyNextPage = document.getElementById("bsky-next-page") as HTMLButtonElement;
const bskyPageInfo = document.getElementById("bsky-page-info") as HTMLSpanElement;

const bskyFooterAction = document.getElementById("bsky-footer-action") as HTMLDivElement;
const bskyConfirmBtn = document.getElementById("bsky-confirm-btn") as HTMLButtonElement;

let loadedBskyPosts: BlueskyPostCandidate[] = [];
let currentBskyPage = 1;
const BSKY_PAGE_SIZE = 9;

function renderBskyGrid() {
  const q = bskyLocalFilter.value.trim().toLowerCase();
  const filtered = q
    ? loadedBskyPosts.filter((p) => `${p.text} ${p.detectedLabel || ""}`.toLowerCase().includes(q))
    : loadedBskyPosts;

  bskyGrid.innerHTML = "";
  if (filtered.length === 0) {
    bskyPagination.classList.add("hidden");
    bskyGrid.innerHTML = `<p style="grid-column:1/-1;font-size:0.82rem;color:#a1a1aa;">Nessuna foto corrispondente.</p>`;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / BSKY_PAGE_SIZE));
  if (currentBskyPage > totalPages) currentBskyPage = totalPages;

  const start = (currentBskyPage - 1) * BSKY_PAGE_SIZE;
  const pageItems = filtered.slice(start, start + BSKY_PAGE_SIZE);

  pageItems.forEach((post) => {
    const cell = document.createElement("div");
    cell.className = "bsky-grid-cell";
    const isSelected = pendingMediaRefs.includes(post.mediaRef);
    if (isSelected) {
      cell.style.borderColor = "#0284c7";
      cell.style.boxShadow = "0 0 0 2px #0284c7";
    }
    cell.title = `${post.text || "Foto Bluesky"}${post.detectedLabel ? ` (${post.detectedLabel} ${post.foodScore}%)` : ""}`;

    const img = document.createElement("img");
    img.src = post.thumbUrl;
    img.referrerPolicy = "no-referrer";
    img.alt = "Piatto Bluesky";
    cell.appendChild(img);

    if (post.foodScore) {
      const badge = document.createElement("span");
      badge.className = "bsky-grid-date";
      badge.textContent = `🍽️ ${post.foodScore}%`;
      cell.appendChild(badge);
    }

    if (isSelected) {
      const checkBadge = document.createElement("span");
      checkBadge.style.cssText = "position:absolute;top:4px;left:4px;background:#0284c7;color:#fff;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:bold;";
      checkBadge.textContent = "✓";
      cell.appendChild(checkBadge);
    }

    cell.addEventListener("click", () => {
      const idx = pendingMediaRefs.indexOf(post.mediaRef);
      if (idx >= 0) {
        pendingMediaRefs.splice(idx, 1);
      } else {
        pendingMediaRefs.push(post.mediaRef);
      }
      renderBskyGrid();

      if (pendingPlace) {
        pendingPlace.mediaRefs = [...pendingMediaRefs];
        qaPlaceName.textContent = `🦋 ${pendingPlace.name} (${pendingPlace.mediaRefs.length} foto)`;
        renderQuickAddMediaPreview();
      } else if (pendingMediaRefs.length > 0) {
        searchInput.placeholder = `🦋 Selezionate ${pendingMediaRefs.length} foto • Cerca il locale o clicca sulla mappa...`;
        searchInput.style.borderColor = "#0284c7";
      } else {
        resetBskySearchBar();
      }
    });

    bskyGrid.appendChild(cell);
  });

  bskyPagination.classList.toggle("hidden", totalPages <= 1);
  bskyPageInfo.textContent = `Pagina ${currentBskyPage} di ${totalPages} (${filtered.length} foto)`;
  bskyPrevPage.disabled = currentBskyPage <= 1;
  bskyNextPage.disabled = currentBskyPage >= totalPages;

  if (pendingMediaRefs.length > 0) {
    bskyFooterAction.classList.remove("hidden");
    bskyConfirmBtn.textContent = `Usa foto selezionate (${pendingMediaRefs.length})`;
  } else {
    bskyFooterAction.classList.add("hidden");
  }
}

bskyConfirmBtn.addEventListener("click", () => {
  bskyModal.classList.add("hidden");
  if (pendingPlace) {
    pendingPlace.mediaRefs = [...pendingMediaRefs];
    qaPlaceName.textContent = `🦋 ${pendingPlace.name} (${pendingPlace.mediaRefs.length} foto)`;
    renderQuickAddMediaPreview();
  } else if (pendingMediaRefs.length > 0) {
    searchInput.placeholder = `🦋 Selezionate ${pendingMediaRefs.length} foto • Cerca il locale o clicca sulla mappa...`;
    searchInput.style.borderColor = "#0284c7";
    searchInput.focus();
  }
});

bskyOpenBtn.addEventListener("click", () => bskyModal.classList.remove("hidden"));
bskyModalClose.addEventListener("click", () => bskyModal.classList.add("hidden"));

bskyFetchBtn.addEventListener("click", async () => {
  const handle = bskyHandleInput.value.trim();
  if (!handle) return;

  bskyStatus.textContent = "⏳ Analisi visiva dei tuoi post in corso sul server...";
  bskyGrid.innerHTML = "";
  bskyLocalFilter.classList.add("hidden");
  bskyPagination.classList.add("hidden");
  currentBskyPage = 1;

  try {
    const threshold = parseFloat(bskySensitivity.value || "0.08");
    const result = await scanBlueskyFoodServer(handle, 300, threshold);
    loadedBskyPosts = result.posts;

    bskyStatus.textContent = `✅ Scansionati ${result.totalScanned} post • Trovate ${result.foodCount} foto di cibo!`;
    if (loadedBskyPosts.length > 0) {
      bskyLocalFilter.classList.remove("hidden");
    }
    renderBskyGrid();
  } catch (err: any) {
    bskyStatus.textContent = "";
    bskyGrid.innerHTML = `<p style="grid-column:1/-1;font-size:0.82rem;color:#ef4444">${err.message}</p>`;
  }
});

bskyPrevPage.addEventListener("click", () => {
  if (currentBskyPage > 1) {
    currentBskyPage--;
    renderBskyGrid();
  }
});

bskyNextPage.addEventListener("click", () => {
  currentBskyPage++;
  renderBskyGrid();
});

bskyLocalFilter.addEventListener("input", () => {
  currentBskyPage = 1;
  renderBskyGrid();
});

async function init() {
  if (window.location.hash.startsWith("#v1:")) {
    const decoded = await decodeHashToMap(window.location.hash);
    if (decoded) {
      currentMap = decoded;
      titleInput.value = currentMap.title;
    }
  }
  await syncStateAndUI();
}

init();

