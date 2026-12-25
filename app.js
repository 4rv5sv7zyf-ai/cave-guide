/* Cave Diver Guide: region homepage, region pages, world map, all caves, "near me" and cave pages.
   Pages are chosen by the part of the address after #: (none) home, #florida and other regions,
   #map, #caves, #near, #cave-22. */
{
  const $ = id => document.getElementById(id);
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/g, "l").replace(/ø/g, "o").replace(/ß/g, "ss").toLowerCase();
  const num = x => x.toLocaleString("en");
  const view = $("view");

  // Regions: address, value of "area" in the data, short name, one line of text.
  const REGIONS = [
    ["mexico", "Mexico & Central America", "Mexico & Central America", "Jungle cenotes that open into long decorated cave systems."],
    ["florida", "USA: Florida", "Florida", "Clear springs under cypress trees, with fast limestone tunnels."],
    ["caribbean", "Bahamas, Caribbean & South America", "Caribbean & South America", "Island caves full of white crystal, and deep pools in Brazil."],
    ["westeurope", "Western Europe", "Western Europe", "River caves at the foot of cliffs, and the classic French sumps."],
    ["easteurope", "Central, Eastern & Northern Europe", "Central, East & North Europe", "Flooded mines, very deep springs and cold clear water."],
    ["northamerica", "USA (other) & Canada", "USA & Canada", "Cold springs, mountain sumps and flooded mines outside Florida."],
    ["africa", "Middle East & Africa", "Middle East & Africa", "Small cracks in dry land that open into huge deep lakes."],
    ["asia", "Asia", "Asia", "Sinkholes and river caves between limestone towers."],
    ["australia", "Australia, NZ & Pacific", "Australia & Pacific", "Giant clear tunnels under the desert plain."]
  ].map(([id, area, name, text]) => ({ id, area, name, text }));

  // Dive status labels from the table, with a colour and a plain meaning.
  const STATUS = [
    ["Open: self-guided", "#35c07a", "Divable with the right training."],
    ["Open: operator / guide / fee", "#4b9bff", "Divable. Book a guide or pay entry."],
    ["Restricted: permit needed", "#f2b01e", "Divable, but needs pre-approval."],
    ["Very hard: expedition only", "#f07a3a", "Approval is hard to get."],
    ["Closed: research teams only", "#e0574a", "Closed to normal divers."],
    ["Closed", "#b3261e", "No diving allowed."],
    ["Not divable", "#7d7d7d", "Dry or not a dive site."],
    ["Unclear: check first", "#b08be8", "Reported closed or changing."],
    ["Unknown: ask local divers", "#94a9af", "No access rules found."]
  ];
  const colorOf = s => (STATUS.find(x => x[0] === s) || [0, "#94a9af"])[1];
  const statusTag = c => `<span class="st"><i style="background:${colorOf(c.status)}"></i>${esc(c.status || "Status unknown")}</span>`;
  const rough = c => /nearby|town|area/i.test(c.precision || "");
  const place = c => [c.region, c.country].filter(Boolean).join(", ");
  const depthOf = c => typeof c.depth === "number" ? c.depth + " m" : c.depth || "";
  const regionOf = c => REGIONS.find(r => r.area === c.area);
  const inRegion = r => caves.filter(c => c.area === r.area);

  let caves = [], photos = {}, me = null, meAccuracy = 0, maps = [], route = null, pendingSearch = "";
  const listState = {}; // filters and scroll position per page, so "back" returns to the same place

  // ---------- distance ----------
  const km = (a, b) => {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const fmtKm = d => d < 10 ? d.toFixed(1) + " km" : num(Math.round(d)) + " km";

  // ---------- our own chosen photos (data/photos.json) ----------
  const LICENCE = { "CC BY 2.0": "by/2.0", "CC BY 3.0": "by/3.0", "CC BY-SA 2.5": "by-sa/2.5", "CC BY-SA 3.0": "by-sa/3.0", "CC BY-SA 4.0": "by-sa/4.0" };
  const img = (p, cls = "", lazy = true) => `<img class="${cls}" src="img/photos/${p.f}.jpg" srcset="img/photos/${p.f}-s.jpg 560w, img/photos/${p.f}.jpg 1000w" sizes="${cls === "bg" ? "100vw" : "(max-width:640px) 50vw, 420px"}" alt="${esc(p.alt)}"${lazy ? ' loading="lazy"' : ""}${p.pos ? ` style="object-position:${p.pos}"` : ""}>`;
  const licence = p => LICENCE[p.lic] ? `<a href="https://creativecommons.org/licenses/${LICENCE[p.lic]}/" target="_blank" rel="noopener">${esc(p.lic)}</a>` : esc(p.lic);
  const credit = p => `<span><a href="${esc(p.page)}" target="_blank" rel="noopener">Photo: ${esc(p.by)}</a>, ${licence(p)}</span>`;
  const figure = (p, title) => `<figure class="ph">${img(p)}<figcaption><b>${title || esc(p.cave)}</b>${credit(p)}</figcaption></figure>`;

  // ---------- maps ----------
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const pinIcon = c => L.divIcon({ className: "", html: rough(c) ? `<div class="pin rough" style="border-color:${colorOf(c.status)}"></div>` : `<div class="pin" style="background:${colorOf(c.status)}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });

  function makeMap(node, opts = {}) {
    if (!window.L) { node.innerHTML = '<p class="loading">The map could not load. Check your internet connection and reload.</p>'; return null; }
    const map = L.map(node, { worldCopyJump: true, scrollWheelZoom: opts.wheel !== false }).setView([20, 10], node.clientWidth < 600 ? 1 : 2);
    const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    const sat = L.tileLayer(ESRI, { maxZoom: 19, attribution: "Imagery &copy; Esri" });
    L.control.layers({ "Map": street, "Satellite": sat }, null, { position: "topright" }).addTo(map);
    const cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45 }).addTo(map);
    if (me) L.layerGroup([
      L.circle([me.lat, me.lng], { radius: Math.max(meAccuracy, 50), color: "#2a7fff", weight: 1, fillOpacity: .08 }),
      L.marker([me.lat, me.lng], { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), title: "You are here", zIndexOffset: 1000 }).bindPopup("You are here")
    ]).addTo(map);
    maps.push(map);
    return {
      map,
      show(list, fit) {
        cluster.clearLayers();
        const pts = list.filter(c => c.lat != null);
        cluster.addLayers(pts.map(c => L.marker([c.lat, c.lng], { icon: pinIcon(c), title: c.name }).bindPopup(() =>
          `<b>${esc(c.name)}</b>${esc(place(c))}<br>${statusTag(c)}${rough(c) ? "<br><i>Approximate point: nearby town or area</i>" : ""}${me ? `<br>${fmtKm(km(me, c))} from you` : ""}<br><a class="btn" href="#cave-${c.id}">Open this cave</a>`)));
        if (!fit) return;
        const b = pts.map(c => [c.lat, c.lng]);
        if (fit === "me" && me) b.push([me.lat, me.lng]);
        if (b.length) map.fitBounds(b, { padding: [40, 40], maxZoom: 11, animate: false });
      }
    };
  }
  // Small picture-like world map on the homepage: no controls, the whole box is a link.
  function previewMap(node) {
    if (!window.L) return;
    const map = L.map(node, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, preferCanvas: true, zoomSnap: .25 });
    map.attributionControl.setPrefix(false);
    map.fitBounds([[-42, -120], [62, 165]], { animate: false });
    L.tileLayer(ESRI, { attribution: "Imagery &copy; Esri" }).addTo(map);
    caves.filter(c => c.lat != null).forEach(c => L.circleMarker([c.lat, c.lng], { radius: 4, fillColor: "#ffb020", fillOpacity: 1, color: "#1d1300", weight: 1, interactive: false }).addTo(map));
    maps.push(map);
  }
  const mapNote = `<p class="note">Solid dots are exact or likely cave points. Dashed white dots only mark the nearby town or area.</p>`;

  // ---------- cave lists with filters ----------
  const card = (c, right) => `<li><a class="card" href="#cave-${c.id}"><b>${esc(c.name)}</b><small>${esc(place(c))}</small><footer>${statusTag(c)}<em>${esc(right ?? (typeof c.depth === "number" ? Math.round(c.depth) + " m" : ""))}</em></footer></a></li>`;
  const uniq = (list, k) => [...new Set(list.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const options = (first, list) => `<option value="">${first}</option>` + list.map(v => Array.isArray(v) ? `<option value="${esc(v[0])}">${esc(v[1])}</option>` : `<option>${esc(v)}</option>`).join("");

  // o.region: show a region filter. o.near: sort by distance. o.noList: only drive the map. o.onChange(list)
  function listUI(node, base, o = {}) {
    const STEP = 24, s = listState[route] = Object.assign({ q: "", region: "", country: "", status: "", radius: "250", max: STEP }, listState[route]);
    if (o.q) Object.assign(s, { q: o.q, region: "", country: "", status: "", max: STEP });
    node.innerHTML = `<div class="filters">
      <label class="wide">Search<input data-k="q" type="search" placeholder="Cave, country or region" autocomplete="off"></label>
      ${o.near ? `<label>Distance<select data-k="radius"><option value="50">Within 50 km</option><option value="100">Within 100 km</option><option value="250">Within 250 km</option><option value="500">Within 500 km</option><option value="1000">Within 1,000 km</option><option value="0">Nearest 50, any distance</option></select></label>` : ""}
      ${o.region ? `<label>Region<select data-k="region">${options("All regions", REGIONS.map(r => [r.area, r.name]))}</select></label>` : ""}
      ${uniq(base, "country").length > 1 ? `<label>Country<select data-k="country">${options("All countries", uniq(base, "country"))}</select></label>` : ""}
      <label>Dive status<select data-k="status">${options("Any status", STATUS.map(x => x[0]).filter(x => base.some(c => c.status === x)))}</select></label></div>
      <p class="count" role="status"></p>${o.noList ? "" : `<ol class="cards"></ol><button class="btn alt more" type="button" hidden>Show more caves</button>`}`;
    const count = node.querySelector(".count"), ol = node.querySelector("ol"), more = node.querySelector(".more"), fields = all("[data-k]", node);
    let list = [];
    const run = () => {
      const q = fold(s.q.trim());
      list = base.filter(c => (!q || c._text.includes(q)) && (!s.region || c.area === s.region) && (!s.country || c.country === s.country) && (!s.status || c.status === s.status));
      if (o.near) {
        const r = +s.radius, byDist = list.filter(c => c.lat != null).map(c => (c._d = km(me, c), c)).sort((a, b) => a._d - b._d);
        const inR = r ? byDist.filter(c => c._d <= r) : byDist.slice(0, 50), none = !inR.length;
        list = none ? byDist.slice(0, 10) : inR;
        count.textContent = !list.length ? "No mapped caves match. Try other filters."
          : none ? `No mapped caves within ${num(r)} km. These are the ${list.length} closest to you.`
          : `${num(list.length)} cave${list.length === 1 ? "" : "s"} ${r ? "within " + num(r) + " km" : "nearest to you"}, closest first.`;
      } else {
        const on = list.filter(c => c.lat != null).length;
        count.textContent = list.length ? `${num(list.length)} cave${list.length === 1 ? "" : "s"}, ${num(on)} with a map point${on < list.length && o.noList ? ". Find the others under All caves." : ""}` : "No caves match. Try another word or remove a filter.";
      }
      if (ol) { ol.innerHTML = list.slice(0, s.max).map(c => card(c, o.near ? fmtKm(c._d) : null)).join(""); more.hidden = list.length <= s.max; }
    };
    const changed = () => { s.max = STEP; run(); o.onChange && o.onChange(list); };
    let t;
    fields.forEach(f => { f.value = s[f.dataset.k]; f.addEventListener("input", () => { s[f.dataset.k] = f.value; clearTimeout(t); f.type === "search" ? t = setTimeout(changed, 150) : changed(); }); });
    if (more) more.onclick = () => { const from = s.max; s.max += STEP; run(); ol.children[from]?.querySelector("a").focus({ preventScroll: true }); };
    run();
    return { get list() { return list; }, state: s, setCountry(v) { s.country = v; const f = node.querySelector("[data-k=country]"); if (f) f.value = v; changed(); }, changed };
  }

  // ---------- photos (Wikimedia Commons, free licences, loaded in the visitor's browser) ----------
  const COMMONS = "https://commons.wikimedia.org/w/api.php";
  const photoCache = new Map();
  const GENERIC = new Set(["cave", "caves", "cavern", "cenote", "cenotes", "sistema", "system", "spring", "springs", "source", "blue", "hole", "the", "of", "de", "la", "el", "del", "grotta", "grotte", "cueva", "gruta", "lake", "sink", "sinkhole", "pit", "well", "fontaine", "resurgence", "and", "y"]);
  const BAD = /\b(map|karte|carte|mapa|logo|flag|coat of arms|diagram|locator|location|chart|plan|svg)\b/i;
  const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html || ""); return (d.textContent || "").replace(/\s+/g, " ").trim(); };
  const distinctive = name => String(name).toLowerCase().replace(/\(.*?\)/g, " ").split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !GENERIC.has(w));

  function commons(params) {
    const q = new URLSearchParams(Object.assign({ action: "query", format: "json", origin: "*", prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: "640", iiextmetadatafilter: "Artist|LicenseShortName|ObjectName" }, params));
    return fetch(COMMONS + "?" + q).then(r => r.ok ? r.json() : {}).then(j => Object.values((j.query && j.query.pages) || {}));
  }
  function toPhoto(pg) {
    const ii = pg.imageinfo && pg.imageinfo[0];
    if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime) || BAD.test(pg.title)) return null;
    const m = ii.extmetadata || {};
    return { title: pg.title, thumb: ii.thumburl || ii.url, page: ii.descriptionurl, artist: plain(m.Artist && m.Artist.value), license: plain(m.LicenseShortName && m.LicenseShortName.value), caption: plain(m.ObjectName && m.ObjectName.value) || pg.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "") };
  }
  // photo named on the cave's Wikidata item (used by Wikipedia in every language)
  const WD = "https://www.wikidata.org/w/api.php";
  const CAVEWORD = /cave|cavern|cenote|grot|cueva|gruta|höhle|spring|source|resurgen|sinkhole|karst|mine|quarry|well|pit|abyss|blue hole|lake|polje|swallow/i;
  async function wikidataPhotos(c, words) {
    const name = String(c.name).replace(/\(.*?\)/g, "").trim();
    const q = p => fetch(WD + "?" + new URLSearchParams(Object.assign({ format: "json", origin: "*" }, p))).then(r => r.ok ? r.json() : {});
    const hits = ((await q({ action: "wbsearchentities", search: name, language: "en", uselang: "en", limit: "7", type: "item" })).search || []);
    if (!hits.length) return [];
    const ents = (await q({ action: "wbgetentities", ids: hits.map(h => h.id).join("|"), props: "claims|descriptions|labels", languages: "en" })).entities || {};
    const files = [];
    for (const h of hits) {
      const e = ents[h.id]; if (!e || !e.claims || !e.claims.P18) continue;
      const desc = (e.descriptions && e.descriptions.en && e.descriptions.en.value) || "";
      const label = ((e.labels && e.labels.en && e.labels.en.value) || h.label || "").toLowerCase();
      const pos = e.claims.P625 && e.claims.P625[0].mainsnak.datavalue && e.claims.P625[0].mainsnak.datavalue.value;
      let ok;
      if (pos && c.lat != null) ok = km({ lat: pos.latitude, lng: pos.longitude }, c) < 25;
      else ok = CAVEWORD.test(desc + " " + label) && (words.length === 0 || words.some(w => label.includes(w))) && (!c.country || !desc || desc.toLowerCase().includes(String(c.country).toLowerCase()) || !/ in /.test(desc));
      if (!ok) continue;
      for (const cl of e.claims.P18.slice(0, 3)) { const f = cl.mainsnak.datavalue && cl.mainsnak.datavalue.value; if (f) files.push("File:" + f); }
      if (files.length >= 3) break;
    }
    return files.length ? commons({ titles: files.join("|") }) : [];
  }

  async function findPhotos(c) {
    if (photoCache.has(c.id)) return photoCache.get(c.id);
    const name = String(c.name).replace(/\(.*?\)/g, "").trim();
    const words = distinctive(c.name);
    const jobs = [];
    // 1) files that name this cave (and its country, to avoid caves with the same name elsewhere)
    jobs.push(commons({ generator: "search", gsrnamespace: "6", gsrlimit: "12", gsrsearch: `"${name}" ${c.country || ""} filetype:bitmap` }));
    // 2) photos taken at the cave's exact map point
    const exact = c.lat != null && !/town|nearby|approx/i.test(c.precision || "");
    if (exact) jobs.push(commons({ generator: "geosearch", ggsnamespace: "6", ggslimit: "15", ggsradius: "400", ggscoord: `${c.lat}|${c.lng}` }));
    const wd = wikidataPhotos(c, words).catch(() => []);
    const [byName, byPlace = []] = await Promise.all(jobs.map(j => j.catch(() => [])));
    const byItem = await wd;
    let found = byName;
    if (!found.length && words.length >= 1 && name.split(/\s+/).length >= 2) {
      found = await commons({ generator: "search", gsrnamespace: "6", gsrlimit: "8", gsrsearch: `"${name}" filetype:bitmap` }).catch(() => []);
    }
    // near the point, keep files whose name mentions the cave or caving words, to skip unrelated buildings
    const near = byPlace.filter(pg => { const t = pg.title.toLowerCase(); return words.some(w => t.includes(w)) || /cave|cenote|grot|cueva|gruta|höhle|spring|dive|diving|pool|sink|hole|quelle|source/.test(t); });
    const seen = new Set(), out = [];
    for (const pg of [...byItem, ...found.sort((a, b) => (a.index || 0) - (b.index || 0)), ...near]) {
      if (seen.has(pg.title)) continue; seen.add(pg.title);
      const ph = toPhoto(pg); if (ph) out.push(ph);
      if (out.length >= 8) break;
    }
    photoCache.set(c.id, out);
    return out;
  }
  // Photos on a cave page: the big one beside the name, the rest in a strip.
  async function showPhotos(c) {
    const hero = $("cavePhoto"), box = $("morePhotos");
    const own = Object.values(photos).flat().find(p => (p.ids || []).includes(c.id));
    let list = [];
    try { list = await findPhotos(c); } catch (e) { list = []; }
    if (box !== $("morePhotos")) return; // another page was opened meanwhile
    const live = p => `<figure class="ph"><img src="${esc(p.thumb)}" alt="${esc(p.caption)}" loading="lazy"><figcaption><b>${esc(p.caption)}</b><a href="${esc(p.page)}" target="_blank" rel="noopener">Photo: ${esc(p.artist || "Unknown author")}${p.license ? ", " + esc(p.license) : ""}</a></figcaption></figure>`;
    let sat = "";
    if (c.lat != null) {
      const town = /town|nearby/i.test(c.precision || ""), d = town ? 0.03 : 0.004, dx = d / Math.max(Math.cos(c.lat * Math.PI / 180), 0.2);
      const src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?${new URLSearchParams({ bbox: [c.lng - dx * 1.33, c.lat - d, c.lng + dx * 1.33, c.lat + d].map(v => v.toFixed(5)).join(","), bboxSR: "4326", imageSR: "3857", size: "640,480", format: "jpg", f: "image" })}`;
      sat = `<figure class="ph sat"><img src="${esc(src)}" alt="Satellite view of the ${esc(c.name)} area" loading="lazy"><i class="spot"></i><figcaption><b>${town ? "The area" : "The site"} from above</b><a href="https://www.google.com/maps/@?api=1&amp;map_action=map&amp;center=${c.lat},${c.lng}&amp;zoom=17&amp;basemap=satellite" target="_blank" rel="noopener">Satellite image: Esri, Maxar</a></figcaption></figure>`;
    }
    if (own) list = list.filter(p => fold(decodeURIComponent(own.page.split("File:")[1])).replace(/_/g, " ") !== fold(p.title.replace(/^File:/, "")));
    else {
      const region = regionOf(c), rp = region && photos[region.id] && photos[region.id][0];
      if (list.length) hero.innerHTML = live(list.shift());
      else if (sat) { hero.innerHTML = sat; sat = ""; }
      else hero.innerHTML = rp ? figure(rp, "No photo of this cave yet. Shown: " + esc(rp.cave)) : "";
    }
    const strip = list.map(live).join("") + sat;
    const more = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent([c.name, c.country].filter(Boolean).join(" "))}`;
    const send = `https://github.com/4rv5sv7zyf-ai/cave-guide/issues/new?${new URLSearchParams({ title: "Photo for " + c.name, body: `Cave: ${c.name} (${place(c)})\n\nAttach your photo below (drag it in, or tap to add). Please say who took it and confirm you allow it to be shown on the guide with your name.\n` })}`;
    box.innerHTML = `<h2>Photos</h2>${strip ? `<div class="gal" role="region" tabindex="0" aria-label="Photos of this cave">${strip}</div>` : ""}
      <p class="note">Photos come from Wikimedia Commons and Wikidata under free licences. Most are found automatically, so a few may show nearby places. <a href="${esc(more)}" target="_blank" rel="noopener">More photos on Google Images</a> · <a href="${esc(send)}" target="_blank" rel="noopener">Send us your photo</a></p>`;
  }

  // ---------- cave survey map ----------
  function caveMap(c) {
    const send = `https://github.com/4rv5sv7zyf-ai/cave-guide/issues/new?${new URLSearchParams({ title: "Cave map for " + c.name, body: `Cave: ${c.name} (${[c.region, c.country].filter(Boolean).join(", ")})\n\nLink to the published survey map, or attach it below. Please say who drew it and whether it may be shown on the guide.\n` })}`;
    const sendLink = `<a href="${esc(send)}" target="_blank" rel="noopener">Send us a map</a>`;
    if (!c.mapUrl || !/^https?:\/\//.test(c.mapUrl)) return `<h2>Cave map</h2><p class="note">No map found yet. Know of a published survey map? ${sendLink}</p>`;
    const file = /^yes/i.test(c.mapShow || "") && (c.mapUrl.match(/\/File:([^?#]+)$/) || [])[1];
    const credit = [c.mapBy && !/^not stated/i.test(c.mapBy) ? "By " + c.mapBy : null, c.mapLicence && !/^not stated/i.test(c.mapLicence) ? c.mapLicence : null].filter(Boolean).join(" · ");
    let html = `<h2>Cave map</h2>`;
    if (file) {
      const page = "https://commons.wikimedia.org/wiki/File:" + file;
      const img = "https://commons.wikimedia.org/wiki/Special:FilePath/" + file + "?width=900";
      html += `<figure class="cmap"><a href="${esc(page)}" target="_blank" rel="noopener"><img src="${esc(img)}" alt="Survey map of ${esc(c.name)}" loading="lazy"></a><figcaption>${esc(credit || "Wikimedia Commons")}</figcaption></figure>
        <div class="links"><a class="btn alt" href="${esc(page)}" target="_blank" rel="noopener">Open the full map</a></div>`;
    } else {
      html += `<div class="links"><a class="btn alt" href="${esc(c.mapUrl)}" target="_blank" rel="noopener">Open the published cave map</a></div>`;
      if (credit) html += `<p class="note">${esc(credit)}</p>`;
    }
    const checked = /checked/i.test(c.mapCheck || "");
    html += `<p class="note"><span class="mapcheck${checked ? " ok" : ""}">${esc(c.mapCheck || "Not checked")}</span> ${checked ? "" : "This link has not been opened by us yet, so it may not lead straight to the map. "}${file ? "" : "The map belongs to its makers, so we link to it instead of copying it. "}${c.mapNote ? esc(c.mapNote) : ""}</p>`;
    return html;
  }

  // ---------- pages ----------
  const crumb = r => `<p class="crumb"><a href="#">All regions</a>${r ? ` / <a href="#${r.id}">${r.name}</a>` : ""}</p>`;

  function homePage() {
    const deepest = caves.filter(c => typeof c.depth === "number" && /^Checked/.test(c.confidence || "")).sort((a, b) => b.depth - a.depth).slice(0, 8);
    view.innerHTML = `<section class="hero">${img(photos.hero[0], "bg", false)}<div class="wrap"><h1 tabindex="-1">Find your next cave dive</h1>
        <p>${num(caves.length)} underwater caves and flooded mines in ${uniq(caves, "country").length} countries, for certified cave divers.</p>
        <form class="find" role="search"><input type="search" aria-label="Search caves" placeholder="Cave or country" autocomplete="off"><button class="btn">Search</button></form>
        <p><a class="btn alt" href="#near" data-locate>Caves near me</a></p></div></section>
      <section class="wrap sec"><h2>Choose a region</h2><div class="squares">${REGIONS.map(r => `<a class="sq" href="#${r.id}">${img(photos[r.id][0], "", false)}<div><b>${r.name}</b><span>${inRegion(r).length} caves</span></div></a>`).join("")}<a class="sq world" href="#caves"><div><b>All caves</b><span>See the full list of ${num(caves.length)} caves</span></div></a></div></section>
      <section class="band"><div class="wrap sec maplink"><a href="#map" aria-label="Open the world map"><div id="preview" class="map"></div></a><div><h2>Or start from the map</h2><p class="sub">${num(caves.filter(c => c.lat != null).length)} caves have a map point so far.</p><p><a class="btn" href="#map">Open the world map</a></p></div></div></section>
      <section class="wrap sec"><h2>The deepest caves we have checked</h2><ol class="cards">${deepest.map(c => card(c)).join("")}</ol></section>`;
    previewMap($("preview"));
    view.querySelector(".find").addEventListener("submit", e => { e.preventDefault(); pendingSearch = e.target.querySelector("input").value.trim(); go("caves"); });
    return "";
  }

  function regionPage(r) {
    const list = inRegion(r), byCountry = Object.entries(list.reduce((a, c) => (a[c.country] = (a[c.country] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
    const pics = photos[r.id];
    view.innerHTML = `<section class="rhead"><div>${crumb()}<h1 tabindex="-1">${r.name}</h1><p>${r.text}</p>
        ${byCountry.length > 1 ? `<div class="chips" role="group" aria-label="Countries">${byCountry.slice(0, 8).map(([c, k]) => `<button type="button" aria-pressed="false" data-c="${esc(c)}">${esc(c)} ${k}</button>`).join("")}</div>` : ""}</div>${figure(pics[0])}</section>
      ${pics.length > 1 ? `<section class="wrap sec tight"><h2>Photos from this region</h2><div class="gal" role="region" tabindex="0" aria-label="Photos from this region">${pics.slice(1).map(p => figure(p)).join("")}</div></section>` : ""}
      <section class="wrap sec"><div class="tabs"><button type="button" id="asList">Cave list</button><button type="button" id="asMap">Map of this region</button></div>
        <div id="list"></div><div id="mapBox" hidden><div class="map big" id="map"></div>${mapNote}</div></section>`;
    let m;
    const chips = all(".chips button"), ui = listUI($("list"), list, { onChange(l) { mark(); if (m) m.show(l, true); } });
    const mark = () => chips.forEach(b => b.setAttribute("aria-pressed", b.dataset.c === ui.state.country));
    const tab = map => {
      ui.state.map = map;
      $("asMap").setAttribute("aria-pressed", map); $("asList").setAttribute("aria-pressed", !map);
      $("mapBox").hidden = !map; all("#list .cards, #list .more").forEach(x => x.classList.toggle("off", map));
      if (map && !m) { m = makeMap($("map")); if (m) m.show(ui.list, true); }
    };
    $("asMap").onclick = () => tab(true); $("asList").onclick = () => tab(false);
    chips.forEach(b => b.onclick = () => ui.setCountry(b.dataset.c === ui.state.country ? "" : b.dataset.c));
    mark(); tab(!!ui.state.map);
    return r.name;
  }

  function mapPage() {
    view.innerHTML = `<section class="wrap sec"><h1 tabindex="-1">World map</h1><div id="list"></div><div id="map" class="map big"></div>${mapNote}</section>`;
    const m = makeMap($("map"));
    const ui = listUI($("list"), caves, { region: true, noList: true, onChange(l) { m && m.show(l, true); } });
    if (m) m.show(ui.list, ui.list.length < caves.length);
    return "World map";
  }

  function cavesPage() {
    view.innerHTML = `<section class="wrap sec"><h1 tabindex="-1">All caves</h1><div id="list"></div></section>`;
    listUI($("list"), caves, { region: true, q: pendingSearch }); pendingSearch = "";
    return "All caves";
  }

  function nearPage() {
    view.innerHTML = `<section class="wrap sec"><h1 tabindex="-1">Caves near me</h1>${me ? `<div id="list"></div>`
      : `<p class="sub">Share your location to list the caves closest to you. Your location stays in your browser.</p><p><button class="btn" type="button" id="locateBtn">Show caves near me</button></p>`}
      <p class="note" id="locateMsg" role="status"></p></section>`;
    if (!me) { $("locateBtn").onclick = () => locate(); return "Caves near me"; }
    $("list").insertAdjacentHTML("beforebegin", `<div id="map" class="map mid"></div>`);
    const m = makeMap($("map")), ui = listUI($("list"), caves, { near: true, onChange(l) { m && m.show(l, "me"); } });
    if (m) m.show(ui.list, "me");
    return "Caves near me";
  }

  function cavePage(c) {
    const r = regionOf(c), own = Object.values(photos).flat().find(p => (p.ids || []).includes(c.id));
    const known = v => v != null && v !== "" && !/^unknown\.?$/i.test(v);
    const fact = (k, v) => known(v) ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : "";
    const part = (title, rows) => { const b = rows.filter(x => known(x[1])).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join(""); return b ? `<section><h2>${title}</h2><dl>${b}</dl></section>` : ""; };
    const gmaps = c.maps || (c.lat != null ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : null);
    const srcs = String(c.source || "").split(/\s+/).filter(u => /^https?:\/\//.test(u));
    view.innerHTML = `<section class="rhead"><div>${crumb(r)}<h1 tabindex="-1">${esc(c.name)}</h1><p>${esc(place(c))}</p><p>${statusTag(c)}</p>
        <dl class="facts">${fact("Max depth", depthOf(c))}${fact("Water", known(c.temp) ? (/[°C]/.test(c.temp) ? c.temp : c.temp + " °C") : "")}<div id="dist" hidden><dt>Distance</dt><dd></dd></div></dl>
        <div class="links">${gmaps ? `<a class="btn" href="${esc(gmaps)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ""}<a class="btn alt" id="dir" hidden target="_blank" rel="noopener">Directions from me</a></div>
        </div><div id="cavePhoto" class="slot">${own ? figure(own) : `<p class="loading">Looking for photos…</p>`}</div></section>
      <section class="wrap sec"><div class="info">
          ${part("Plan the dive", [["Certification needed", c.cert], ["Access and operators", c.access], ["Best season", c.season], ["Risks and accident history", c.risks]])}
          ${part("The cave", [["Type", c.type], ["Length", c.length], ["Visibility", c.vis], ["Notable features", c.features], ["Passage shape", c.shape], ["Crystal decoration (speleothems)", c.decor]])}
          ${part("Geology and life", [["Rock type", c.rock], ["How it formed", c.formed], ["Biodiversity", c.bio]])}</div>
        <div class="block" id="morePhotos"></div>
        <div class="block">${caveMap(c)}</div>
        <div class="block"><h2>Where it is</h2>${c.lat != null ? `<p class="note">Map point: ${esc(c.precision || "not rated")}.</p><div id="map" class="map mid"></div>` : `<p class="note">No exact map point yet. The Google Maps link searches by name and area.</p>`}</div>
        ${srcs.length ? `<div class="block"><h2>Sources</h2><ul class="src">${srcs.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></li>`).join("")}</ul></div>` : ""}
        <p class="note block">Figures confidence: ${esc(String(c.confidence || "not rated").replace(/\.$/, ""))}. Always confirm access and conditions locally before you dive.</p></section>`;
    if (c.lat != null) {
      const m = makeMap($("map"), { wheel: false });
      if (m) { m.show(caves); m.map.setView([c.lat, c.lng], rough(c) ? 10 : 13, { animate: false }); L.circleMarker([c.lat, c.lng], { radius: 17, fill: false, color: "#e8502e", weight: 4, interactive: false }).addTo(m.map); }
    }
    showDistance(c); showPhotos(c);
    return c.name;
  }
  function showDistance(c) {
    if (!me || c.lat == null || !$("dist")) return;
    $("dist").hidden = $("dir").hidden = false;
    $("dist").querySelector("dd").textContent = fmtKm(km(me, c));
    $("dir").href = `https://www.google.com/maps/dir/?api=1&origin=${me.lat},${me.lng}&destination=${c.lat},${c.lng}`;
  }

  // ---------- location ----------
  function locate() {
    const say = t => { const m = $("locateMsg"); if (m) m.textContent = t; };
    if (!navigator.geolocation) return say("Your browser cannot share its location.");
    say("Finding your location…");
    navigator.geolocation.getCurrentPosition(p => {
      me = { lat: p.coords.latitude, lng: p.coords.longitude }; meAccuracy = p.coords.accuracy;
      try { sessionStorage.setItem("caveguide-loc-ok", "1"); } catch (e) {}
      if (route === "near") render(false);
      const c = caveOf(route); if (c) showDistance(c);
    }, err => say(err.code === 1 ? "Location was not shared. You can allow it in your browser settings, or browse all caves." : "Could not find your location. Try again, or browse all caves."),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }

  // ---------- which page to show ----------
  const caveOf = r => { const m = /^cave-(\d+)$/.exec(r || ""); return m && caves.find(c => c.id === +m[1]); };
  const go = r => { fromLink = true; if (location.hash.slice(1) === r) render(); else location.hash = r; };
  let fromLink = false;
  function render(move = true) {
    if (route !== null && move) (listState[route] = listState[route] || {}).y = lastY;
    route = location.hash.slice(1);
    maps.forEach(m => m.remove()); maps = [];
    const region = REGIONS.find(r => r.id === route), c = caveOf(route);
    if (fromLink && !c && listState[route]) delete listState[route]; // a fresh visit starts clean; "back" keeps filters
    let title;
    if (region) title = regionPage(region);
    else if (c) title = cavePage(c);
    else if (route === "map") title = mapPage();
    else if (route === "caves") title = cavesPage();
    else if (route === "near") title = nearPage();
    else { route = ""; title = homePage(); }
    document.title = title ? `${title} · Cave Diver Guide` : HOME_TITLE;
    all(".head nav a").forEach(a => { const on = a.getAttribute("href") === "#" + (["map", "caves", "near"].includes(route) ? route : ""); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
    if (move) {
      scrollTo(0, fromLink ? 0 : (listState[route] || {}).y || 0);
      if (fromLink) view.querySelector("h1").focus({ preventScroll: true });
    }
    fromLink = false;
  }
  const HOME_TITLE = document.title;
  let lastY = 0;
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || !caves.length || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); lastY = scrollY;
    if ("locate" in a.dataset && !me) { go("near"); locate(); return; }
    const r = a.getAttribute("href").slice(1);
    if (!r && location.hash.length <= 1) return scrollTo(0, 0);
    go(r);
  });
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { lastY = scrollY; ticking = false; }); } }, { passive: true });
  let ticking = false;

  // ---------- start ----------
  $("legend").innerHTML = STATUS.map(([s, c, m]) => `<li><i style="background:${c}"></i><span><b>${esc(s)}</b>: ${esc(m)}</span></li>`).join("");
  if (location.hash.length > 1) view.innerHTML = '<p class="loading">Loading caves…</p>';
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const load = f => fetch(f, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  Promise.all([load("data/caves.json"), load("data/photos.json")]).then(([data, ph]) => {
    photos = ph;
    caves = data.map(c => (c._text = fold([c.name, c.country, c.region, c.area, c.type, c.features].join(" ").replace(/[-–]/g, " ") + " " + [c.name, c.region].join(" ")), c));
    $("credits").innerHTML = Object.values(photos).flat().map(p => `<li>${esc(p.cave)}. ${credit(p)}</li>`).join("");
    addEventListener("hashchange", () => render());
    render();
    try { if (sessionStorage.getItem("caveguide-loc-ok")) locate(); } catch (e) {}
  }).catch(e => {
    console.error(e);
    view.innerHTML = '<p class="loading">The cave list could not load. Please reload the page.</p>';
  });
}
