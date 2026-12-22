/* Cave Diver Guide: map, "near me" list, search and cave details. */
{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  // Dive status labels from the table, with a colour and a plain meaning.
  const STATUS = [
    ["Open: self-guided", "#1f9d55", "Divable with the right training."],
    ["Open: operator / guide / fee", "#2f80ed", "Divable. Book a guide or pay entry."],
    ["Restricted: permit needed", "#e0a100", "Divable, but needs pre-approval."],
    ["Very hard: expedition only", "#e2611b", "Approval is hard to get."],
    ["Closed: research teams only", "#b3261e", "Closed to normal divers."],
    ["Closed", "#7a1712", "No diving allowed."],
    ["Not divable", "#6b6b6b", "Dry or not a dive site."],
    ["Unclear: check first", "#8e5bd0", "Reported closed or changing."],
    ["Unknown: ask local divers", "#8a9ba0", "No access rules found."],
  ];
  const rough = c => /nearby|town|area/i.test(c.precision || "");
  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/g, "l").replace(/ø/g, "o").replace(/ß/g, "ss").toLowerCase();
  const colorOf = s => (STATUS.find(x => x[0] === s) || [0, "#8a9ba0"])[1];

  let caves = [], fallback = false, me = null, mode = "all", shown = 60, map, cluster, meLayer;

  // ---------- distance ----------
  const km = (a, b) => {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const fmtKm = d => d < 10 ? d.toFixed(1) + " km" : Math.round(d).toLocaleString() + " km";

  // ---------- map ----------
  function initMap() {
    if (!window.L) { $("noMapNote").hidden = false; $("noMapNote").textContent = "The map could not load. Check your internet connection and reload."; return; }
    map = L.map("map", { worldCopyJump: true, zoomControl: true }).setView([20, 10], 2);
    const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Imagery &copy; Esri"
    });
    L.control.layers({ "Map": street, "Satellite": sat }, null, { position: "topright" }).addTo(map);
    cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45 });
    map.addLayer(cluster);
  }

  function drawMarkers(list) {
    if (!cluster) return;
    cluster.clearLayers();
    const markers = list.filter(c => c.lat != null).map(c => {
      const icon = L.divIcon({ className: "", html: rough(c) ? `<div class="pin rough" style="border-color:${colorOf(c.status)}"></div>` : `<div class="pin" style="background:${colorOf(c.status)}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
      const m = L.marker([c.lat, c.lng], { icon, title: c.name });
      m.bindPopup(() => {
        const d = document.createElement("div");
        d.innerHTML = `<b>${esc(c.name)}</b>${esc([c.region, c.country].filter(Boolean).join(", "))}<br><span style="color:${colorOf(c.status)};font-weight:700">${esc(c.status || "")}</span>${rough(c) ? "<br><i>Approximate point: nearby town or area</i>" : ""}${me ? `<br>${fmtKm(km(me, c))} from you` : ""}<br>`;
        const b = document.createElement("button");
        b.type = "button"; b.textContent = "Open details";
        b.addEventListener("click", () => openDetail(c));
        d.appendChild(b);
        return d;
      });
      c._marker = m;
      return m;
    });
    cluster.addLayers(markers);
    const missing = list.length - markers.length;
    const note = $("noMapNote");
    if (missing && list.length) {
      note.hidden = false;
      note.textContent = markers.length
        ? `${missing.toLocaleString()} of these caves have no map point yet. They are still in the list.`
        : "Map points for the caves are being added. Until then, use the list to browse every cave.";
    } else note.hidden = true;
  }

  // ---------- filters ----------
  function fillSelect(sel, values) {
    sel.insertAdjacentHTML("beforeend", values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join(""));
  }

  function filtered() {
    fallback = false;
    const q = fold($("q").value.trim());
    const st = $("fStatus").value, ar = $("fArea").value, co = $("fCountry").value;
    let list = caves.filter(c =>
      (!st || c.status === st) && (!ar || c.area === ar) && (!co || c.country === co) &&
      (!q || c._text.includes(q)));
    if (mode === "near" && me) {
      const r = +$("fRadius").value;
      list = list.filter(c => c.lat != null).map(c => (c._d = km(me, c), c)).sort((a, b) => a._d - b._d);
      const inR = r ? list.filter(c => c._d <= r) : list.slice(0, 50);
      fallback = !inR.length && list.length > 0;
      list = fallback ? list.slice(0, 10) : inR;
    }
    return list;
  }

  function render(fit) {
    const list = filtered();
    shown = Math.max(shown, 60);
    const ul = $("list");
    if (mode === "near" && !me) {
      ul.innerHTML = "";
      $("count").textContent = "Share your location to list the caves closest to you.";
      $("locateBox").hidden = false;
      drawMarkers(caves);
      return;
    }
    const r = +$("fRadius").value;
    $("count").textContent = mode === "near"
      ? (fallback ? `No mapped caves within ${r.toLocaleString()} km. These are the 10 closest to you.` : list.length ? `${list.length} cave${list.length > 1 ? "s" : ""} ${r ? "within " + r.toLocaleString() + " km" : "nearest to you"}, closest first.` : `No mapped caves within ${r.toLocaleString()} km. Try a bigger distance.`)
      : `${list.length.toLocaleString()} cave${list.length === 1 ? "" : "s"}`;
    ul.innerHTML = list.slice(0, shown).map(c => `<li><button class="item" type="button" data-id="${c.id}">
      <span class="dot" style="background:${colorOf(c.status)}"></span>
      <span><b>${esc(c.name)}</b><small>${esc([c.region, c.country].filter(Boolean).join(", "))}</small><small>${esc(c.status || "")}${c.depth != null ? " · " + esc(typeof c.depth === "number" ? c.depth + " m deep" : c.depth) : ""}</small></span>
      <span class="km">${mode === "near" ? fmtKm(c._d) : (c.lat == null ? '<span class="nopin">no map point</span>' : "")}</span>
    </button></li>`).join("") +
      (list.length > shown ? `<li><button class="ghost more" type="button" id="moreBtn">Show more (${(list.length - shown).toLocaleString()} left)</button></li>` : "");
    drawMarkers(list);
    if (fit && map) {
      const pts = list.filter(c => c.lat != null).map(c => [c.lat, c.lng]);
      if (me && mode === "near") pts.push([me.lat, me.lng]);
      if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 11 });
    }
  }

  // ---------- details ----------
  const fact = (label, v) => v == null || v === "" ? "" : `<div><span>${label}</span><strong>${esc(v)}</strong></div>`;
  const section = (title, rows) => {
    const body = rows.filter(([, v]) => v != null && v !== "").map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
    return body ? `<h3>${title}</h3><dl>${body}</dl>` : "";
  };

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
  async function showPhotos(c) {
    const box = $("dPhotos"); if (!box) return;
    const more = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent([c.name, c.country].filter(Boolean).join(" "))}`;
    const moreLink = `<a class="morephotos" href="${esc(more)}" target="_blank" rel="noopener">More photos on Google Images</a>`;
    box.innerHTML = `<p class="note">Looking for photos…</p>`;
    let list = [];
    try { list = await findPhotos(c); } catch (e) { list = []; }
    if (box !== $("dPhotos") || box.dataset.id !== String(c.id)) return; // another cave was opened meanwhile
    const send = `https://github.com/4rv5sv7zyf-ai/cave-guide/issues/new?${new URLSearchParams({ title: "Photo for " + c.name, body: `Cave: ${c.name} (${[c.region, c.country].filter(Boolean).join(", ")})\n\nAttach your photo below (drag it in, or tap to add). Please say who took it and confirm you allow it to be shown on the guide with your name.\n` })}`;
    const sendLink = `<a class="morephotos" href="${esc(send)}" target="_blank" rel="noopener">Send us your photo</a>`;
    const fig = p => `<figure><a href="${esc(p.page)}" target="_blank" rel="noopener"><img src="${esc(p.thumb)}" alt="${esc(p.caption)}" loading="lazy"></a><figcaption>${esc(p.artist || "Unknown author")}${p.license ? " · " + esc(p.license) : ""}</figcaption></figure>`;
    let sat = "";
    if (c.lat != null) {
      const d = /town|nearby/i.test(c.precision || "") ? 0.03 : 0.004, dx = d / Math.max(Math.cos(c.lat * Math.PI / 180), 0.2);
      const img = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?${new URLSearchParams({ bbox: [c.lng - dx * 1.33, c.lat - d, c.lng + dx * 1.33, c.lat + d].map(v => v.toFixed(5)).join(","), bboxSR: "4326", imageSR: "3857", size: "640,480", format: "jpg", f: "image" })}`;
      const link = `https://www.google.com/maps/@?api=1&map_action=map&center=${c.lat},${c.lng}&zoom=17&basemap=satellite`;
      sat = `<figure class="sat"><a href="${esc(link)}" target="_blank" rel="noopener"><img src="${esc(img)}" alt="Satellite view of the ${esc(c.name)} area" loading="lazy"><span class="pin"></span></a><figcaption>Satellite view of the ${/town|nearby/i.test(c.precision || "") ? "area" : "site"} · Esri, Maxar</figcaption></figure>`;
    }
    box.innerHTML = list.length
      ? `<div class="strip">${list.map(fig).join("")}${sat}</div>
         <p class="note">Free-licence photos from Wikimedia Commons and Wikidata, found automatically; a few may show nearby places. Tap a photo for its source and licence. ${moreLink} · ${sendLink}</p>`
      : sat
        ? `<div class="strip">${sat}</div><p class="note">No free-licence cave photo yet, so this shows the site from above. ${moreLink} · ${sendLink}</p>`
        : `<div class="nophoto"><span>No photo yet</span></div><p class="note">No free-licence photo or map point yet. ${moreLink} · ${sendLink}</p>`;
  }

  // ---------- cave survey map ----------
  function caveMap(c) {
    const send = `https://github.com/4rv5sv7zyf-ai/cave-guide/issues/new?${new URLSearchParams({ title: "Cave map for " + c.name, body: `Cave: ${c.name} (${[c.region, c.country].filter(Boolean).join(", ")})\n\nLink to the published survey map, or attach it below. Please say who drew it and whether it may be shown on the guide.\n` })}`;
    const sendLink = `<a href="${esc(send)}" target="_blank" rel="noopener">Send us a map</a>`;
    if (!c.mapUrl || !/^https?:\/\//.test(c.mapUrl)) return `<h3>Cave map</h3><p class="note">No map found yet. Know of a published survey map? ${sendLink}</p>`;
    const file = /^yes/i.test(c.mapShow || "") && (c.mapUrl.match(/\/File:([^?#]+)$/) || [])[1];
    const credit = [c.mapBy && !/^not stated/i.test(c.mapBy) ? "By " + c.mapBy : null, c.mapLicence && !/^not stated/i.test(c.mapLicence) ? c.mapLicence : null].filter(Boolean).join(" · ");
    let html = `<h3>Cave map</h3>`;
    if (file) {
      const page = "https://commons.wikimedia.org/wiki/File:" + file;
      const img = "https://commons.wikimedia.org/wiki/Special:FilePath/" + file + "?width=900";
      html += `<figure class="cmap"><a href="${esc(page)}" target="_blank" rel="noopener"><img src="${esc(img)}" alt="Survey map of ${esc(c.name)}" loading="lazy"></a><figcaption>${esc(credit || "Wikimedia Commons")}</figcaption></figure>
        <div class="links"><a class="alt" href="${esc(page)}" target="_blank" rel="noopener">Open the full map</a></div>`;
    } else {
      html += `<div class="links"><a class="alt" href="${esc(c.mapUrl)}" target="_blank" rel="noopener">Open the published cave map</a></div>`;
      if (credit) html += `<p class="note">${esc(credit)}</p>`;
    }
    const checked = /checked/i.test(c.mapCheck || "");
    html += `<p class="note"><span class="mapcheck${checked ? " ok" : ""}">${esc(c.mapCheck || "Not checked")}</span> ${checked ? "" : "This link has not been opened by us yet, so it may not lead straight to the map. "}${file ? "" : "The map belongs to its makers, so we link to it instead of copying it. "}${c.mapNote ? esc(c.mapNote) : ""}</p>`;
    return html;
  }

  function openDetail(c) {
    $("dTitle").textContent = c.name;
    $("dWhere").textContent = [c.region, c.country, c.area].filter(Boolean).join(" · ");
    const dist = me && c.lat != null ? fmtKm(km(me, c)) + " away" : null;
    const gmaps = c.maps || (c.lat != null ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : null);
    const dir = me && c.lat != null ? `https://www.google.com/maps/dir/?api=1&origin=${me.lat},${me.lng}&destination=${c.lat},${c.lng}` : null;
    const srcs = String(c.source || "").split(/\s+/).filter(u => /^https?:\/\//.test(u));
    $("dBody").innerHTML = `
      <div class="photos" id="dPhotos" data-id="${c.id}"></div>
      <span class="badge" style="background:${colorOf(c.status)}">${esc(c.status || "Status unknown")}</span>
      <div class="facts">
        ${fact("Max depth", typeof c.depth === "number" ? c.depth + " m" : c.depth)}
        ${fact("Water", c.temp ? c.temp + " °C" : null)}
        ${fact("Distance", dist)}
      </div>
      <div class="links">
        ${gmaps ? `<a href="${esc(gmaps)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ""}
        ${dir ? `<a class="alt" href="${esc(dir)}" target="_blank" rel="noopener">Directions from me</a>` : ""}
      </div>
      ${c.lat == null ? `<p class="note">No exact map point yet. The Google Maps link searches by name and area.</p>` : c.precision ? `<p class="note">Map point: ${esc(c.precision)}.</p>` : ""}
      ${caveMap(c)}
      ${section("Planning the dive", [["Certification needed", c.cert], ["Access and operators", c.access], ["Best season", c.season], ["Risks and accident history", c.risks]])}
      ${section("The cave", [["Type", c.type], ["Length", c.length], ["Visibility", c.vis], ["Notable features", c.features], ["Passage shape", c.shape], ["Crystal decoration (speleothems)", c.decor]])}
      ${section("Geology and life", [["Rock type", c.rock], ["How it formed", c.formed], ["Biodiversity", c.bio]])}
      ${srcs.length ? `<h3>Sources</h3><ul class="src">${srcs.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></li>`).join("")}</ul>` : ""}
      <p class="note">Figures confidence: ${esc(c.confidence || "not rated")}. Always confirm access and conditions locally before you dive.</p>`;
    $("detail").hidden = false;
    $("dClose").focus();
    showPhotos(c);
    if (map && c.lat != null && c._marker) {
      map.setView([c.lat, c.lng], Math.max(map.getZoom(), 10));
    }
    try { history.replaceState(null, "", "#cave-" + c.id); } catch (e) {}
  }
  function closeDetail() {
    $("detail").hidden = true;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  }

  // ---------- location ----------
  function locate() {
    const msg = $("locateMsg");
    if (!navigator.geolocation) { msg.textContent = "Your browser cannot share its location."; return; }
    msg.textContent = "Finding your location…";
    navigator.geolocation.getCurrentPosition(p => {
      me = { lat: p.coords.latitude, lng: p.coords.longitude };
      try { sessionStorage.setItem("caveguide-loc-ok", "1"); } catch (e) {}
      $("locateBox").hidden = true;
      if (map) {
        if (meLayer) meLayer.remove();
        meLayer = L.layerGroup([
          L.circle([me.lat, me.lng], { radius: Math.max(p.coords.accuracy, 50), color: "#2a7fff", weight: 1, fillOpacity: .08 }),
          L.marker([me.lat, me.lng], { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), title: "You are here", zIndexOffset: 1000 }).bindPopup("You are here")
        ]).addTo(map);
      }
      setMode("near", true);
    }, err => {
      msg.textContent = err.code === 1
        ? "Location was not shared. You can allow it in your browser settings, or browse all caves."
        : "Could not find your location. Try again, or browse all caves.";
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }

  function setMode(m, fit) {
    mode = m; shown = 60;
    $("tabNear").setAttribute("aria-selected", m === "near");
    $("tabAll").setAttribute("aria-selected", m === "all");
    $("radiusWrap").hidden = m !== "near";
    if (m === "near" && !me) { $("locateBox").hidden = false; }
    render(fit);
  }

  // ---------- events ----------
  $("locateBtn").addEventListener("click", locate);
  $("locateNo").addEventListener("click", () => { $("locateBox").hidden = true; if (mode === "near") setMode("all"); });
  $("tabNear").addEventListener("click", () => me ? setMode("near", true) : (setMode("near"), locate()));
  $("tabAll").addEventListener("click", () => setMode("all", true));
  for (const id of ["fStatus", "fArea", "fCountry", "fRadius"]) $(id).addEventListener("change", () => { shown = 60; render(true); });
  let t;
  $("q").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { shown = 60; render(false); }, 150); });
  $("searchForm").addEventListener("submit", e => { e.preventDefault(); render(true); });
  $("list").addEventListener("click", e => {
    if (e.target.closest("#moreBtn")) { shown += 100; render(false); return; }
    const b = e.target.closest(".item");
    if (b) openDetail(caves.find(c => c.id === +b.dataset.id));
  });
  $("dClose").addEventListener("click", closeDetail);
  addEventListener("keydown", e => { if (e.key === "Escape" && !$("detail").hidden) closeDetail(); });

  // ---------- start ----------
  $("legend").innerHTML = STATUS.map(([s, c, m]) => `<li><i style="background:${c}"></i><span><b>${esc(s)}</b>: ${esc(m)}</span></li>`).join("");
  initMap();
  fetch("data/caves.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(data => {
    caves = data.map(c => (c._text = [c.name, c.country, c.region, c.area, c.type, c.features].join(" ").replace(/[-–]/g, " ") + " " + [c.name, c.region].join(" "), c._text = fold(c._text), c));
    const uniq = k => [...new Set(caves.map(c => c[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    fillSelect($("fStatus"), STATUS.map(s => s[0]).filter(s => caves.some(c => c.status === s)));
    fillSelect($("fArea"), uniq("area"));
    fillSelect($("fCountry"), uniq("country"));
    const countries = uniq("country").length;
    $("tagline").textContent = `${caves.length.toLocaleString()} diving caves in ${countries} countries. Find the ones near you.`;
    render(false);
    const m = location.hash.match(/^#cave-(\d+)$/);
    if (m) { const c = caves.find(x => x.id === +m[1]); if (c) openDetail(c); }
    try { if (sessionStorage.getItem("caveguide-loc-ok")) locate(); } catch (e) {}
  }).catch(() => {
    $("tagline").textContent = "The cave list could not load. Please reload the page.";
  });
}
