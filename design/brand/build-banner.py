"""Draws banner.svg, the picture at the top of the README. Fibers drift loose in the wind,
then settle into lines. Each one carries its colors with it the whole time, and once they are
all in place the orange stretches spell the name. Then the wind takes them again.

A picture on GitHub cannot tell when somebody scrolls to it, so it opens on the wind and goes
round for good: whoever arrives late sees it the next time.

Run it from anywhere: python3 build-banner.py (needs fonttools)."""
import math, os, random, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen

os.chdir(os.path.dirname(os.path.abspath(__file__)))
FONT = "SpaceGrotesk-VF.ttf"   # not committed, fetched when it is missing
if not os.path.exists(FONT):
    urllib.request.urlretrieve("https://github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf", FONT)

W, H = 1280, 400
PAPER, FIBER, NAME = "#fbf7ee", "#2f6e63", "#d2603a"
FIBERS, GAP = 65, 6.2
LOOSE, THICK = 1.7, 4.9        # width of the orange in the wind, and in the finished name
STEP = 0.5                     # seconds between two drawn positions; the browser fills in
WIND, SETTLED, LEAVES, ROUND = 5.5, 11, 21, 24   # seconds: when each part of the round ends
NODES = [-180 + 109 * k for k in range(16)]      # past both edges, so the ends stay out of sight

# ---------- the name, as outlines a point can be tested against ----------
def outlines(text, width, x, middle):
    font = instancer.instantiateVariableFont(TTFont(FONT), {"wght": 700})
    cmap, glyphs, widths = font.getBestCmap(), font.getGlyphSet(), font["hmtx"]
    s = width / (sum(widths[cmap[ord(c)]][0] for c in text) + 10 * (len(text) - 1))
    shapes = []
    for c in text:
        pen = DecomposingRecordingPen(glyphs)
        glyphs[cmap[ord(c)]].draw(TransformPen(pen, (s, 0, 0, -s, x, middle + 350 * s)))
        for move, points in pen.value:
            if move == "moveTo": shape = [points[0]]
            elif move == "lineTo": shape.append(points[0])
            elif move == "curveTo":
                a, (b, c1, d) = shape[-1], points
                shape += [tuple((1-t)**3*a[n] + 3*(1-t)**2*t*b[n] + 3*(1-t)*t*t*c1[n] + t**3*d[n] for n in (0, 1)) for t in [k / 12 for k in range(1, 13)]]
            elif move == "qCurveTo":
                off = list(points[:-1])
                for k, b in enumerate(off):
                    a = shape[-1]
                    d = points[-1] if k == len(off) - 1 else tuple((b[n] + off[k + 1][n]) / 2 for n in (0, 1))
                    shape += [tuple((1-t)**2*a[n] + 2*(1-t)*t*b[n] + t*t*d[n] for n in (0, 1)) for t in [q / 12 for q in range(1, 13)]]
            else: shapes.append(shape)
        x += (widths[cmap[ord(c)]][0] + 10) * s
    return shapes

SHAPES = outlines("NEUROVA", 900, 300, 200)

def in_name(x, y):
    turns = 0
    for shape in SHAPES:
        for (ax, ay), (bx, by) in zip(shape, shape[1:] + shape[:1]):
            if (ay <= y) != (by <= y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
                turns += 1 if by > ay else -1
    return turns != 0

# ---------- one fiber at one moment ----------
random.seed(11)
def waves(count, size, longest, shortest):
    """Waves that run to the right and are back where they began after one round."""
    return [(size * random.uniform(.5, 1), 2 * math.pi / random.uniform(shortest, longest),
             2 * math.pi * random.randint(4, 7) / ROUND, random.uniform(0, 6.28)) for _ in range(count)]
def at(some, x, t):
    return sum(a * math.sin(k * x - w * t + p) for a, k, w, p in some)

WISPS = [dict(y=40 + 80 * n, path=waves(2, 62, 1500, 800), fan=waves(1, 1, 1100, 600)) for n in range(5)]

def ease(v):
    v = min(1, max(0, v))
    return v * v * v * (v * (6 * v - 15) + 10)

class Fiber:
    def __init__(self, i):
        self.rest = i * GAP + 1.6
        self.fray = [(random.uniform(-1, 1), random.uniform(.006, .02), random.uniform(0, 6.3)) for _ in range(3)]
        self.wisp = WISPS[min(4, max(0, round(i / FIBERS * 5 - .5 + random.gauss(0, .75))))]
        self.place = random.uniform(-1, 1)
        self.own, self.slide = waves(2, 9, 620, 300), waves(1, 70, 2600, 1500)
        self.late, self.early = random.uniform(0, 1.5), random.uniform(0, .7)

    def settled(self, x):
        loose = 24 * max(0, 1 - x / 560) ** 2.4 if x < 560 else 0
        return self.rest + min(loose, 40) * sum(a * math.sin(x * f + p) for a, f, p in self.fray)

    def nodes(self, t):
        out = []
        for x in NODES:
            far = min(1, max(0, x / W))
            if t < SETTLED: hold = ease((t - WIND - self.late - .9 * far) / 3.1)
            elif t <= LEAVES: hold = 1
            else: hold = 1 - ease((t - LEAVES - self.early * .8 - .3 * far) / 2.1)
            free = 1 - hold
            fan = 58 * (.22 + .78 * (.5 + .5 * at(self.wisp["fan"], x, t)))
            windy = self.wisp["y"] + at(self.wisp["path"], x, t) + self.place * fan + at(self.own, x, t)
            y = self.settled(x)
            out.append((x + free * at(self.slide, x, t), y + free * (windy - y)))
        return out

def curve(p):
    """Smooth pieces through the nodes: start, two handles, end."""
    q = [p[0]] + p + [p[-1]]
    return [(q[k], tuple(q[k][n] + (q[k+1][n] - q[k-1][n]) / 6 for n in (0, 1)),
             tuple(q[k+1][n] - (q[k+2][n] - q[k][n]) / 6 for n in (0, 1)), q[k+1]) for k in range(1, len(p))]

def written(p):
    """The path in whole half-pixels, each piece measured from the end of the last."""
    r = lambda v: round(v * 2)
    pieces = curve(p)
    x, y = r(p[0][0]), r(p[0][1])
    out = f"M{x} {y}"
    for a, b, c, d in pieces:
        out += "c" + " ".join(str(v) for v in (r(b[0]) - x, r(b[1]) - y, r(c[0]) - x, r(c[1]) - y, r(d[0]) - x, r(d[1]) - y))
        x, y = r(d[0]), r(d[1])
    return out.replace(" -", "-")

def dashes(runs):
    """Dash lengths that draw only these stretches."""
    out, end = [0], 0
    for a, b in runs:
        out += [a - end, b - a]
        end = b
    return " ".join(f"{v:.1f}".removesuffix(".0") for v in out + [9999])

# ---------- the picture ----------
moments = [k * STEP for k in range(round(SETTLED / STEP) + 1)] + [LEAVES + k * STEP for k in range(round((ROUND - LEAVES) / STEP) + 1)]
times = ";".join(f"{t / ROUND:.4f}".rstrip("0").rstrip(".") for t in moments)
moving, still, green, orange = [], [], [], []
for i in range(FIBERS):
    f = Fiber(i)
    drawn = [written(f.nodes(t)) for t in moments]
    rest = f.nodes(SETTLED)

    # Walk along the settled fiber to find where it crosses the name.
    length, last, runs, inside = 0, None, [], False
    for a, b, c, d in curve(rest):
        for k in range(110):
            t = k / 110
            point = tuple((1-t)**3*a[n] + 3*(1-t)**2*t*b[n] + 3*(1-t)*t*t*c[n] + t**3*d[n] for n in (0, 1))
            if last: length += math.dist(last, point)
            last = point
            if in_name(*point) != inside:
                inside = not inside
                runs.append([length, length]) if inside else runs[-1].__setitem__(1, length)
    # The green is broken on the left and whole by the middle.
    whole, at_ = [], 0
    while at_ < 700:
        on, off = random.uniform(10, 60) + at_ * .35, max(1, random.uniform(6, 34) * (1 - at_ / 740))
        whole.append((at_, at_ + on)); at_ += on + off
    whole.append((at_, length + 9))

    final = written(rest)
    moving.append(f'<path id="f{i}" pathLength="{length:.0f}" d="{final}"><animate attributeName="d" dur="{ROUND}s" repeatCount="indefinite" keyTimes="{times}" values="{";".join(drawn)}"/></path>')
    still.append(f'<path id="s{i}" pathLength="{length:.0f}" d="{final}"/>')
    green.append(f'<use href="#f{i}" stroke-dasharray="{dashes(whole)}" stroke-opacity="{random.uniform(.55, 1):.2f}"/>')
    if runs: orange.append(f'<use href="#f{i}" stroke-dasharray="{dashes(runs)}"/>')

def layers(swell=""):
    return (f'<g fill="none" transform="scale(.5)"><g stroke="{FIBER}" stroke-width="2.1">{"".join(green)}</g>'
            f'<g stroke="{NAME}" stroke-width="{THICK * 2}">{swell}{"".join(orange)}</g></g>')
swell = (f'<animate attributeName="stroke-width" dur="{ROUND}s" repeatCount="indefinite" calcMode="spline" '
         f'keyTimes="0;{(WIND + 1.6) / ROUND:.4f};{SETTLED / ROUND:.4f};{LEAVES / ROUND:.4f};{(LEAVES + 2) / ROUND:.4f};1" '
         f'keySplines="0 0 1 1;.4 0 .2 1;0 0 1 1;.4 0 .2 1;0 0 1 1" values="{LOOSE*2};{LOOSE*2};{THICK*2};{THICK*2};{LOOSE*2};{LOOSE*2}"/>')
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Neurova">
<style>.still{{display:none}}@media(prefers-reduced-motion:reduce){{.still{{display:inline}}.wind{{display:none}}}}</style>
<defs>{"".join(moving)}{"".join(still)}</defs>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<g class="wind">{layers(swell)}</g>
<g class="still">{layers().replace('href="#f', 'href="#s')}</g>
</svg>
"""
open("banner.svg", "w").write(svg)
print(len(svg) // 1024, "KB")
