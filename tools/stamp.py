"""Put a version on the style.css and app.js links, taken from the file contents.

Usage: python3 -I tools/stamp.py

Browsers keep style.css and app.js for a while. Without a version, a visitor can
get a new page with old files, which breaks the layout. Run this after every
change to style.css or app.js, and commit the changed pages with it.
"""
import hashlib, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

for page in ("index.html", "about.html"):
    path = os.path.join(ROOT, page)
    html = open(path, encoding="utf-8").read()
    for name in ("style.css", "app.js"):
        digest = hashlib.sha256(open(os.path.join(ROOT, name), "rb").read()).hexdigest()[:10]
        html = re.sub(r'"%s(\?v=\w+)?"' % re.escape(name), '"%s?v=%s"' % (name, digest), html)
    open(path, "w", encoding="utf-8").write(html)
    print(page, re.findall(r'(?:style\.css|app\.js)\?v=\w+', html))
