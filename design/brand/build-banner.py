"""Draws banner.svg, the picture at the top of the README: loose, broken fibers that come
together as the name. Run it from anywhere: python3 build-banner.py (needs fonttools)."""
import math, os, random, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

os.chdir(os.path.dirname(os.path.abspath(__file__)))
FONT = "SpaceGrotesk-VF.ttf"   # not committed, fetched when it is missing
if not os.path.exists(FONT):
    urllib.request.urlretrieve("https://github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf", FONT)

W, H = 1280, 400
PAPER, FIBER, NAME = "#fbf7ee", "#2f6e63", "#d2603a"
LONG = 1500                    # longer than any fiber, so one dash of it covers the lot

font = instancer.instantiateVariableFont(TTFont(FONT), {"wght": 700})
cmap, glyphs, widths = font.getBestCmap(), font.getGlyphSet(), font["hmtx"]

def name(text, width, x, middle):
    units = sum(widths[cmap[ord(c)]][0] for c in text) + 10 * (len(text) - 1)
    s = width / units
    base, out = middle + 0.35 * s * 1000, []
    for c in text:
        pen = SVGPathPen(glyphs, lambda v: f"{v:.1f}")
        glyphs[cmap[ord(c)]].draw(TransformPen(pen, (s, 0, 0, -s, x, base)))
        out.append(pen.getCommands())
        x += (widths[cmap[ord(c)]][0] + 10) * s
    return "".join(out)

random.seed(5)
thin, thick = [], []
GAP = 8.5
for i in range(int(H / GAP) + 1):
    waves = [(random.uniform(-1, 1), random.uniform(.006, .02), random.uniform(0, 6.3)) for _ in range(3)]
    points = []
    for x in range(0, W + 1, 16):
        loose = 26 * max(0, 1 - x / 620) ** 2.2
        points.append(f"{x} {i * GAP + 3 + loose * sum(a * math.sin(x * f + p) for a, f, p in waves):.1f}")
    d = "M" + "L".join(points)

    # Broken on the left, whole by the middle.
    dashes, x = [], 0
    while x < 520:
        on, off = random.uniform(10, 60) + x * .35, max(1, random.uniform(6, 40) * (1 - x / 560))
        dashes += [round(on), round(off)]
        x += on + off
    dashes += [LONG, LONG]
    end = sum(dashes)

    # Every fiber runs in from the left at its own pace, crooked, and straightens as it lands.
    start, takes = random.uniform(0, .8), random.uniform(2.4, 3.6)
    crooked = f"--y:{random.uniform(-34, 34):.0f}px;--r:{random.uniform(-7, 7):.1f}deg"
    thin.append(f'<path d="{d}" stroke-dasharray="{" ".join(map(str, dashes))}" '
                f'style="--a:{end - LONG};{crooked};animation-delay:{start:.2f}s;animation-duration:{takes:.2f}s"/>')
    thick.append(f'<path d="{d}" stroke-dasharray="{LONG} {LONG}" '
                 f'style="--a:{LONG};{crooked};animation-delay:{start + .9:.2f}s;animation-duration:{takes:.2f}s"/>')

svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Neurova">
<style>
.f path{{animation:run both cubic-bezier(.3,.15,.15,1)}}
@keyframes run{{from{{stroke-dashoffset:var(--a);transform:translateY(var(--y)) rotate(var(--r))}}to{{stroke-dashoffset:0;transform:none}}}}
@media(prefers-reduced-motion:reduce){{.f path{{animation:none}}}}
</style>
<clipPath id="n"><path d="{name("NEUROVA", 900, 300, 200)}"/></clipPath>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<g class="f" fill="none" stroke="{FIBER}" stroke-width="1.1">{"".join(thin)}</g>
<g clip-path="url(#n)"><g class="f" fill="none" stroke="{NAME}" stroke-width="6.4">{"".join(thick)}</g></g>
</svg>
"""
open("banner.svg", "w").write(svg)
print(len(svg) // 1024, "KB")
