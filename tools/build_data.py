"""Turn the project's cave rows file into data/caves.json for the website.

Usage: python3 -I tools/build_data.py <rows.json> data/caves.json

Rows are lists in the table's column order (v4 = 24 columns). If a later file
adds latitude, longitude and location precision as extra columns at the end,
they are picked up automatically, and so are the six cave survey map
columns that follow them (v10+). Map point corrections in
tools/location_fixes.json (keyed by site name) are applied on top.
"""
import json, os, sys

FIXES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "location_fixes.json")

COLS = ["name", "status", "maps", "country", "region", "area", "type", "rock",
        "shape", "decor", "formed", "bio", "depth", "length", "temp", "vis",
        "cert", "season", "access", "features", "risks", "confidence",
        "shapeBasis", "source"]

def num(v):
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None

def main(src, dst):
    rows = json.load(open(src, encoding="utf-8"))
    fixes = json.load(open(FIXES, encoding="utf-8")) if os.path.exists(FIXES) else {}
    out = []
    for i, r in enumerate(rows):
        c = {k: r[j] for j, k in enumerate(COLS) if j < len(r) and r[j] not in (None, "")}
        extra = r[len(COLS):]
        lat, lng = (num(extra[0]), num(extra[1])) if len(extra) >= 2 else (None, None)
        if lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180:
            c["lat"], c["lng"] = round(lat, 5), round(lng, 5)
            if len(extra) >= 3 and extra[2]:
                c["precision"] = str(extra[2])
        # cave survey map columns (v10+): link, maker, licence, may-show-image, check, note
        m = extra[3:9] if len(extra) >= 9 else []
        # links found by search only (never opened) are held back until checked
        if m and m[0] and not str(m[4]).lower().startswith("found by search"):
            for k, v in zip(["mapUrl", "mapBy", "mapLicence", "mapShow", "mapCheck", "mapNote"], m):
                if v not in (None, ""):
                    c[k] = str(v)
        if c.get("name") in fixes:
            lat, lng, prec = fixes[c["name"]]
            c["lat"], c["lng"], c["precision"] = round(lat, 5), round(lng, 5), prec
        if "depth" in c:
            d = num(c["depth"])
            c["depth"] = d if d is not None else c["depth"]
        c["id"] = i + 1
        out.append(c)
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    located = sum(1 for c in out if "lat" in c)
    print(f"{len(out)} caves, {located} with coordinates -> {dst}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
