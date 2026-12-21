/* World cave diving guide: map, "near me" list, search and cave details. */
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
    const q = $("q").value.trim().toLowerCase();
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

  function openDetail(c) {
    $("dTitle").textContent = c.name;
    $("dWhere").textContent = [c.region, c.country, c.area].filter(Boolean).join(" · ");
    const dist = me && c.lat != null ? fmtKm(km(me, c)) + " away" : null;
    const gmaps = c.maps || (c.lat != null ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : null);
    const dir = me && c.lat != null ? `https://www.google.com/maps/dir/?api=1&origin=${me.lat},${me.lng}&destination=${c.lat},${c.lng}` : null;
    const srcs = String(c.source || "").split(/\s+/).filter(u => /^https?:\/\//.test(u));
    $("dBody").innerHTML = `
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
      ${section("Planning the dive", [["Certification needed", c.cert], ["Access and operators", c.access], ["Best season", c.season], ["Risks and accident history", c.risks]])}
      ${section("The cave", [["Type", c.type], ["Length", c.length], ["Visibility", c.vis], ["Notable features", c.features], ["Passage shape", c.shape], ["Crystal decoration (speleothems)", c.decor]])}
      ${section("Geology and life", [["Rock type", c.rock], ["How it formed", c.formed], ["Biodiversity", c.bio]])}
      ${srcs.length ? `<h3>Sources</h3><ul class="src">${srcs.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></li>`).join("")}</ul>` : ""}
      <p class="note">Figures confidence: ${esc(c.confidence || "not rated")}. Always confirm access and conditions locally before you dive.</p>`;
    $("detail").hidden = false;
    $("dClose").focus();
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
    caves = data.map(c => (c._text = [c.name, c.country, c.region, c.area, c.type, c.features].join(" ").toLowerCase(), c));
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
