"""Draws banner.svg, the picture at the top of the README. Loose, broken fibers grow in and
straighten, then a signal runs along each one and leaves its color behind wherever the fiber
crosses a letter, until the fibers spell the name. Run it from anywhere: python3 build-banner.py (needs fonttools)."""
import math, os, random, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.boundsPen import BoundsPen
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
    """The outline of the word, and the left and right edge of each letter."""
    units = sum(widths[cmap[ord(c)]][0] for c in text) + 10 * (len(text) - 1)
    s = width / units
    base, out, edges = middle + 0.35 * s * 1000, [], []
    for c in text:
        place = (s, 0, 0, -s, x, base)
        pen, box = SVGPathPen(glyphs, lambda v: f"{v:.1f}"), BoundsPen(glyphs)
        glyphs[cmap[ord(c)]].draw(TransformPen(pen, place))
        glyphs[cmap[ord(c)]].draw(TransformPen(box, place))
        out.append(pen.getCommands())
        edges.append((box.bounds[0] - 2, box.bounds[2] + 2))
        top, bottom = box.bounds[1], box.bounds[3]
        x += (widths[cmap[ord(c)]][0] + 10) * s
    return "".join(out), edges, (top, bottom)

WORD, LETTERS, (TOP, BOTTOM) = name("NEUROVA", 900, 300, 200)
SPEED = 560                    # how fast a signal runs along its fiber, in pixels a second
SPARK, REST = 54, 3000         # the signal is a dash this long, with nothing else for this far

random.seed(5)
thin, sparks, lit = [], [], []
GAP = 8.5
for i in range(int(H / GAP) + 1):
    waves = [(random.uniform(-1, 1), random.uniform(.006, .02), random.uniform(0, 6.3)) for _ in range(3)]
    def y(x):
        loose = 26 * max(0, 1 - x / 620) ** 2.2
        return i * GAP + 3 + loose * sum(a * math.sin(x * f + p) for a, f, p in waves)
    def along(xs):
        return "M" + "L".join(f"{x:.4g} {y(x):.1f}" for x in xs)
    d = along(range(0, W + 1, 16))

    # Broken on the left, whole by the middle.
    dashes, x = [], 0
    while x < 520:
        on, off = random.uniform(10, 60) + x * .35, max(1, random.uniform(6, 40) * (1 - x / 560))
        dashes += [round(on), round(off)]
        x += on + off
    dashes += [LONG, LONG]
    end = sum(dashes)

    # Every fiber runs in from the left at its own pace, crooked, and straightens as it lands.
    start, takes = random.uniform(0, .6), random.uniform(2, 2.8)
    crooked = f"--y:{random.uniform(-34, 34):.0f}px;--r:{random.uniform(-7, 7):.1f}deg"
    thin.append(f'<path d="{d}" stroke-dasharray="{" ".join(map(str, dashes))}" '
                f'style="--a:{end - LONG};{crooked};animation-delay:{start:.2f}s;animation-duration:{takes:.2f}s"/>')

    if not any(TOP - 8 < y(x) < BOTTOM + 8 for a, b in LETTERS for x in (a, (a + b) / 2, b)):
        continue
    leaves = random.uniform(1.5, 2.7)
    sparks.append(f'<path d="{d}" style="animation-delay:{leaves:.2f}s"/>')
    for a, b in LETTERS:
        xs = [a] + [x for x in range(0, W + 1, 16) if a < x < b] + [b]
        reached, crossed = leaves + a / SPEED, (b - a) / SPEED
        lit.append(f'<path pathLength="1" d="{along(xs)}" style="animation-duration:{crossed:.2f}s,1.3s;'
                   f'animation-delay:{reached:.2f}s,{reached + crossed + .15:.2f}s"/>')

svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Neurova">
<style>
.f path{{animation:grow both cubic-bezier(.3,.15,.15,1)}}
.s path{{stroke-dasharray:{SPARK} {REST};stroke-dashoffset:{SPARK + REST + SPARK};animation:run {(W + SPARK) / SPEED:.2f}s linear}}
.n path{{stroke-dasharray:1;animation:color linear both,swell cubic-bezier(.3,0,.2,1) both}}
@keyframes grow{{from{{stroke-dashoffset:var(--a);transform:translateY(var(--y)) rotate(var(--r))}}to{{stroke-dashoffset:0;transform:none}}}}
@keyframes run{{from{{stroke-dashoffset:{SPARK + REST + SPARK}}}to{{stroke-dashoffset:{SPARK + REST - W}}}}}
@keyframes color{{from{{stroke-dashoffset:1}}to{{stroke-dashoffset:0}}}}
@keyframes swell{{from{{stroke-width:1.9}}to{{stroke-width:6.4}}}}
@media(prefers-reduced-motion:reduce){{path{{animation:none!important}}}}
</style>
<clipPath id="n"><path d="{WORD}"/></clipPath>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<g class="f" fill="none" stroke="{FIBER}" stroke-width="1.1">{"".join(thin)}</g>
<g class="s" fill="none" stroke="{NAME}" stroke-width="1.9">{"".join(sparks)}</g>
<g clip-path="url(#n)"><g class="n" fill="none" stroke="{NAME}" stroke-width="6.4">{"".join(lit)}</g></g>
</svg>
"""
open("banner.svg", "w").write(svg)
print(len(svg) // 1024, "KB")
