"""Draws banner.svg, the picture at the top of the README. Long fibers ride past on the wind,
rippling as they go and each carrying its own colors, then slow down and settle into lines, and
the orange stretches come to rest as the name. It plays once and stays.

A picture on GitHub cannot tell when somebody scrolls to it, so it opens on several seconds of
wind. Sliding along is one glide the browser draws itself. The rippling is written down every
STEP seconds, close enough together that the browser's straight line between two of them is
never a pixel out.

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
LOOSE, THICK = 1.8, 4.9        # width of the orange in the wind, and in the finished name
ROUND = 13.5                   # seconds until everything lies still
CALM = 6                       # seconds of wind before the fibers begin to settle
TRAVEL = 2500                  # how far a fiber flies before it reaches its place
STEP = .25                     # seconds between two written ripples
REACH = 160                    # a point on the curve this often, in pixels
PIECE = 1000                   # a fiber is cut this often, so what is out of sight can lie still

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

# ---------- the shape of a fiber, in the wind and at rest ----------
random.seed(23)
def wave(size, shortest, longest, slowest, fastest):
    """One ripple. Some overtake the fiber and some fall behind it, so no shape lasts."""
    return (size * random.uniform(.75, 1), 2 * math.pi / random.uniform(shortest, longest),
            random.uniform(slowest, fastest) * random.choice((-1, 1)), random.uniform(0, 6.28))
def at(some, x, t):
    return sum(a * math.sin(k * x - w * t + p) for a, k, w, p in some)

# Fibers fly in five loose strands that swell, thin out and cross one another.
STRANDS = [dict(y=45 + 78 * n, far=random.uniform(-220, 220), fan=[wave(1, 900, 1700, .5, .9)],
                path=[wave(52, 1300, 2100, .8, 1.2), wave(38, 850, 1250, 1, 1.5), wave(16, 5000, 9000, .8, 1.1)]) for n in range(5)]

def ease(v):
    v = min(1, max(0, v))
    return v * v * v * (v * (6 * v - 15) + 10)

FLIGHT = (.34, .46, .46, 1)    # how a fiber slows down: steady for a while, then a long glide
def flown(part):
    """How much of its way a fiber has covered after this part of its flight."""
    x1, y1, x2, y2 = FLIGHT
    low, high = 0, 1
    for _ in range(40):
        t = (low + high) / 2
        if 3 * (1-t)**2 * t * x1 + 3 * (1-t) * t*t * x2 + t**3 < part: low = t
        else: high = t
    return 3 * (1-t)**2 * t * y1 + 3 * (1-t) * t*t * y2 + t**3

class Fiber:
    def __init__(self, i):
        self.rest = i * GAP + 1.6
        self.fray = [(random.uniform(-1, 1), random.uniform(.006, .02), random.uniform(0, 6.3)) for _ in range(3)]
        self.strand = STRANDS[min(4, max(0, round(i / FIBERS * 5 - .5 + random.gauss(0, .75))))]
        self.place = random.uniform(-1, 1)
        self.own = [wave(7, 650, 1100, .9, 1.7), wave(6, 1100, 1900, .6, 1.2)]
        self.travel = TRAVEL + self.strand["far"] + random.uniform(-110, 110)
        self.end = 1280 + self.travel + 40
        self.lands = random.uniform(ROUND - 1.3, ROUND)
        self.calms = CALM + random.uniform(0, 1.3)

    def settled(self, x):
        loose = 24 * (1 - x / 560) ** 2.4 if x < 560 else 0
        return self.rest + min(loose, 40) * sum(a * math.sin(x * f + p) for a, f, p in self.fray)

    def shift(self, t):
        return -self.travel * (1 - flown(min(1, t / self.lands)))

    def height(self, x, t):
        # It quiets from the left to the right, and goes on rippling, less and less, until it lies still.
        quiet = ease((t - self.calms - 1.1 * min(1, max(0, x / W))) / (self.lands - self.calms - 1.1))
        if quiet == 1: return self.settled(x)
        fan = 58 * (.2 + .8 * (.5 + .5 * at(self.strand["fan"], x, t)))
        windy = self.strand["y"] + at(self.strand["path"], x, t) + self.place * fan + at(self.own, x, t)
        return windy + quiet * (self.settled(x) - windy)

    def written(self, height, runs):
        """These stretches of the fiber, in whole quarter-pixels, bending exactly as the shape does."""
        out, r = "", lambda v: round(v * 4)
        slope = lambda x: (height(x + .5) - height(x - .5))
        for a, b in runs:
            steps = max(1, math.ceil((b - a) / (REACH if a > 560 else 48)))
            xs = [a + (b - a) * k / steps for k in range(steps + 1)]
            x, y = r(a), r(height(a))
            out += f"M{x} {y}"
            for u, v in zip(xs, xs[1:]):
                third = (v - u) / 3
                nx, ny = r(v), r(height(v))
                if v - u < 100:      # one handle is enough for a short piece
                    middle = 2 * height((u + v) / 2) - (height(u) + height(v)) / 2
                    out += "q" + " ".join(str(n) for n in (r((u + v) / 2) - x, r(middle) - y, nx - x, ny - y))
                    x, y = nx, ny
                    continue
                out += "c" + " ".join(str(n) for n in (r(u + third) - x, r(height(u) + slope(u) * third) - y,
                                                       r(v - third) - x, r(height(v) - slope(v) * third) - y, nx - x, ny - y))
                x, y = nx, ny
        return out.replace(" -", "-")

def within(runs, low, high):
    """The parts of these stretches that lie between low and high."""
    return [(max(a, low), min(b, high)) for a, b in runs if a < high and b > low]

# ---------- the picture ----------
still_green, still_orange, flying = [], [], []
for i in range(FIBERS):
    f = Fiber(i)

    # Orange where the settled fiber crosses the name, and here and there on the part that flies past.
    name, inside, x = [], False, 280.0
    while x < 1230:
        if in_name(x, f.settled(x)) != inside:
            inside = not inside
            name.append([x, x]) if inside else name[-1].__setitem__(1, x)
        x += .5
    passing, x = [], 1280 + random.uniform(60, 900)
    while x < f.end - 400:
        length = random.uniform(70, 330)
        if random.random() < .5: passing.append((x, x + length))
        x += length + random.uniform(260, 1100)

    # The green is broken on the left, whole across the name, and long in the part that flies past.
    green, x = [], -20.0
    while x < 680:
        on, off = random.uniform(10, 60) + max(0, x) * .35, max(1, random.uniform(6, 34) * (1 - x / 740))
        green.append((x, x + on)); x += on + off
    first = x
    x = 1280 + random.uniform(0, 700)
    green.append((first, x))
    while x < f.end:
        x += random.uniform(12, 70)
        on = random.uniform(500, 1500)
        green.append((x, min(f.end, x + on))); x += on

    faint = f'stroke-opacity="{random.uniform(.55, 1):.2f}"'
    ticks = [k * STEP for k in range(round(ROUND / STEP) + 1)]
    where = [f.shift(t) for t in ticks]
    def path(runs, look=""):
        out = ""
        for low in range(-40, int(f.end), PIECE):
            piece = within(runs, low, low + PIECE)
            seen = [k for k, x in enumerate(where) if low + x < W + 10 and low + PIECE + x > -10]
            if not piece or not seen: continue
            first, last = max(0, seen[0] - 1), min(len(ticks) - 1, seen[-1] + 1)
            drawn = [f.written(lambda x: f.height(x, ticks[k]), piece) for k in range(first, last + 1)]
            out += (f'<path {look} d="{drawn[0]}"><animate attributeName="d" begin="{ticks[first]}s" dur="{ticks[last] - ticks[first]}s" '
                    f'fill="freeze" values="{";".join(drawn)}"/></path>')
        return out
    fly = (f'<animateTransform attributeName="transform" type="translate" dur="{f.lands:.2f}s" fill="freeze" calcMode="spline" '
           f'keyTimes="0;1" keySplines="{" ".join(map(str, FLIGHT))}" values="{-f.travel * 4:.0f} 0;0 0"/>')
    bits = path(green, faint) + (f'<g class="n">{path(name + passing)}</g>' if name or passing else "")
    flying.append((bool(name), f"<g>{fly}{bits}</g>"))
    near = [(a, min(b, 1320)) for a, b in green if a < 1300]
    still_green.append(f'<path {faint} d="{f.written(f.settled, near)}"/>')
    if name: still_orange.append(f'<path d="{f.written(f.settled, name)}"/>')

# Fibers that carry a piece of the name are drawn last, so no green line crosses it.
flying = "".join(g for _, g in sorted(flying, key=lambda pair: pair[0]))
swell = (f'<animate attributeName="stroke-width" begin="{CALM + 1.5}s" dur="{ROUND - .8 - CALM - 1.5:.2f}s" fill="freeze" calcMode="spline" '
         f'keyTimes="0;1" keySplines=".45 0 .3 1" values="{LOOSE * 4};{THICK * 4}"/>')
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Neurova">
<style>.still{{display:none}}@media(prefers-reduced-motion:reduce){{.still{{display:inline}}.wind{{display:none}}}}</style>
<rect width="{W}" height="{H}" fill="{PAPER}"/>
<g class="wind" fill="none" transform="scale(.25)" stroke="{FIBER}" stroke-width="4.2">{flying.replace('<g class="n">', f'<g stroke="{NAME}" stroke-width="{LOOSE * 4}">{swell}')}</g>
<g class="still" fill="none" transform="scale(.25)" stroke="{FIBER}" stroke-width="4.2">{"".join(still_green)}<g stroke="{NAME}" stroke-width="{THICK * 4}">{"".join(still_orange)}</g></g>
</svg>
"""
open("banner.svg", "w").write(svg)
print(len(svg) // 1024, "KB")
