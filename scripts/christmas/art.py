# The Christmas theme's decorations (owner's references of 2026-12-01), as vector files in frontend/public/season.
# Run: python3 scripts/christmas/art.py
import math, os, random
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/public/season/')
def save(name, w, h, body, defs='', extra=''):
    open(f'{OUT}{name}.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"{extra}>{"<defs>"+defs+"</defs>" if defs else ""}{body}</svg>\n')
def lin(i, *stops, v=True): return f'<linearGradient id="{i}" x1="0" y1="0" x2="{0 if v else 1}" y2="{1 if v else 0}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + '</linearGradient>'
def rad(i, cx, cy, r, *stops): return f'<radialGradient id="{i}" cx="{cx}" cy="{cy}" r="{r}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + '</radialGradient>'
RED = [(0, '#EE4A3B'), (.55, '#D5281F'), (1, '#A81812')]

# hat: 120 x 100, the fur band along the bottom
def fur(points, r, fill='#FFFDFB', shade='#EADFDA'):
    s = ''.join(f'<circle cx="{x}" cy="{y+1.6}" r="{r}" fill="{shade}"/>' for x, y in points)
    return s + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"/>' for x, y in points)
band = [(14 + i * 9.1, 79 - 5 * math.sin(i / 9 * math.pi)) for i in range(10)]
hat = f'<path d="M14 80C12 44 34 14 64 13c26-1 42 20 47 48-8-9-17-14-27-15 8 9 12 20 12 32Z" fill="url(#r)"/><path d="M84 46c-11-12-25-17-41-14 17 1 32 12 53 46 0-13-4-24-12-32Z" fill="#8E130E" opacity=".4"/><path d="M27 62C30 42 42 27 58 23" stroke="#FF8B7C" stroke-width="5" stroke-linecap="round" fill="none" opacity=".55"/>' + fur(band, 10.5) + f'<circle cx="110" cy="65" r="11.500" fill="#EADFDA"/><circle cx="109.500" cy="63.500" r="11" fill="#FFFDFB"/>'
save('hat', 124, 96, hat, lin('r', *RED))

# snowflake, one colour (recoloured through CSS opacity)
def flake(c, sw=5): 
    return f'<g stroke="{c}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" fill="none">' + ''.join(f'<g transform="rotate({a} 50 50)"><path d="M50 50V6M50 18 40 9M50 18 60 9M50 33 36 22M50 33 64 22"/></g>' for a in range(0, 360, 60)) + '</g>'
save('flake', 100, 100, flake('#E5BFA5')); save('flake-grey', 100, 100, flake('#DDD3CE')); save('flake-white', 100, 100, flake('#FFFFFF'))

tile = ''.join(f'<g transform="translate({x} {y}) scale({k})" opacity=".28">{flake("#E5BFA5", 6)}</g>' for x, y, k in [(16, 30, .2), (150, 12, .13), (208, 104, .24), (80, 130, .14), (24, 206, .24), (140, 214, .16)])
save('flakes-tile', 260, 260, tile)
save('spark', 40, 40, '<path d="M20 2c2 11 5 15 18 18-13 3-16 7-18 18-2-11-5-15-18-18 13-3 16-7 18-18Z" fill="#F58B2E"/>')

# trees: tiers of scalloped boughs, light from the upper left
def tree(name, snowy=0.35, deco=True, seed=4, star='#F7B733'):
    rnd = random.Random(seed); W, H = 200, 270; s = ''
    s += '<path d="M88 232h24l4 30H84Z" fill="#6B3A20"/>'
    tiers = [(24, 78, 32), (52, 116, 46), (84, 156, 60), (118, 198, 76), (150, 240, 90)]
    for k, (top, bottom, half) in reversed(list(enumerate(tiers))):
        n = 5 + k * 2; pts = []; step = 2 * half / n
        d = f'M100 {top}C{100+half*.35:.0f} {top+(bottom-top)*.4:.0f} {100+half*.7:.0f} {bottom-14} {100+half} {bottom-6}'
        for i in range(n):
            x0 = 100 + half - i * step; x1 = x0 - step
            d += f'Q{(x0+x1)/2+2:.1f} {bottom+10+rnd.random()*4:.1f} {x1:.1f} {bottom-6:.1f}'; pts.append(((x0 + x1) / 2, bottom - 1))
        d += f'C{100-half*.7:.0f} {bottom-14} {100-half*.35:.0f} {top+(bottom-top)*.4:.0f} 100 {top}Z'
        s += f'<path d="{d}" fill="url(#g{k%2})"/>'
        s += f'<path d="M100 {top}C{100+half*.35:.0f} {top+(bottom-top)*.4:.0f} {100+half*.7:.0f} {bottom-14} {100+half} {bottom-6}Q{100+half*.6:.0f} {bottom+8} {100+half*.3:.0f} {bottom}Q{100+half*.2:.0f} {bottom-30} 100 {top}Z" fill="#0E2E20" opacity=".26"/>'
        for x, y in pts:                                                           # needles
            s += f'<path d="M{x:.0f} {y-13:.0f}q-3 7-7 10M{x+3:.0f} {y-15:.0f}q1 8 5 12" stroke="#69A06C" stroke-width="1.800" fill="none" opacity=".55" stroke-linecap="round"/>'
        if snowy:                                                                  # snow lying on the boughs
            for side in (-1, 1):
                if rnd.random() < .45 + snowy:
                    a = half * (.36 + rnd.random() * .12); b = half * .96; y = bottom - 9
                    ya = top + (bottom - top) * .62
                    s += f'<path d="M{100+side*a:.0f} {ya:.0f}C{100+side*half*.68:.0f} {y-14:.0f} {100+side*b*.9:.0f} {y-5:.0f} {100+side*b:.0f} {y:.0f}c{-side*5} 7 {-side*10} 1 {-side*14} 5c{-side*5} 5 {-side*11}-3 {-side*15} 1c{-side*3} 3 {-side*8}-5 {-side*6}-10Z" fill="#fff"/><path d="M{100+side*b:.0f} {y:.0f}c{-side*5} 7 {-side*10} 1 {-side*14} 5c{-side*5} 5 {-side*11}-3 {-side*15} 1" stroke="#D3E2E6" stroke-width="2" fill="none"/>'
    if snowy > .6: s += '<path d="M100 14C92 34 86 50 78 62c8 6 12-2 18 4 6 5 10-4 24-4C112 50 106 34 100 14Z" fill="#fff"/><path d="M78 62c8 6 12-2 18 4 6 5 10-4 24-4" stroke="#D3E2E6" stroke-width="2" fill="none"/>'
    if deco:
        for x, y, c in [(96, 66, 'r'), (84, 98, 'y'), (112, 106, 'r'), (70, 140, 'r'), (104, 146, 'y'), (132, 142, 'r'), (58, 184, 'y'), (90, 186, 'r'), (124, 188, 'y'), (150, 182, 'r'), (40, 226, 'r'), (74, 230, 'y'), (108, 228, 'r'), (142, 230, 'y'), (164, 226, 'r')]:
            s += f'<circle cx="{x}" cy="{y}" r="5" fill="url(#{c})"/>'
        s += f'<path d="m100 2 6 13 14 2-10 10 2.500 14-12.500-7-12.500 7L90 27 80 17l14-2Z" fill="{star}" stroke="#E39A1B" stroke-width="1"/>'
    save(name, W, H, s, lin('g0', (0, '#4F8A5B'), (1, '#22513A')) + lin('g1', (0, '#457F54'), (1, '#1D4834')) + rad('r', .35, .3, .8, (0, '#FF7A66'), (.5, '#D9291F'), (1, '#8F130D')) + rad('y', .35, .3, .8, (0, '#FFE9A8'), (.5, '#F2B63A'), (1, '#B97814')))
tree('tree', .35); tree('tree-snow', .9, deco=False, seed=9); tree('tree-small', .5, seed=12, star='#FFFFFF')

# presents: front with a lit left side, a lid, ribbon and a full bow
def gift(name, a, b, c, ribbon, rs):
    s = f'<ellipse cx="66" cy="116" rx="56" ry="6" fill="#B98F7B" opacity=".28"/>'
    s += f'<path d="M14 52h104v54q0 8-8 8H22q-8 0-8-8Z" fill="url(#f)"/><path d="M84 52h34v54q0 8-8 8H84Z" fill="{c}" opacity=".35"/><path d="M8 36q0-6 6-6h104q6 0 6 6v14q0 6-6 6H14q-6 0-6-6Z" fill="url(#l)"/><path d="M14 56h104v6H14Z" fill="{c}" opacity=".3"/>'
    s += f'<path d="M54 30h24v84H54Z" fill="url(#k)"/><path d="M54 56h24v6H54Z" fill="{rs}" opacity=".4"/>'
    s += f'<path d="M64 30C40 34 20 26 24 12 28-2 54 6 66 28Z" fill="url(#k)"/><path d="M68 30c24 4 44-4 40-18C104-2 78 6 66 28Z" fill="url(#k)"/><path d="M62 27C48 26 34 22 35 15c1-6 16-2 27 12ZM70 27c14-1 28-5 27-12-1-6-16-2-27 12Z" fill="{rs}" opacity=".45"/><path d="M60 30 46 48l11 1 6 9 6-26ZM72 30l14 18-11 1-6 9-6-26Z" fill="url(#k)"/><rect x="57" y="20" width="18" height="15" rx="6" fill="{ribbon}"/><rect x="57" y="29" width="18" height="6" rx="3" fill="{rs}" opacity=".4"/>'
    s += f'<path d="M16 37q0-3 4-3h26" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".35"/>'
    save(name, 132, 124, s, lin('f', (0, a), (1, b), v=False) + lin('l', (0, a), (1, b)) + lin('k', (0, ribbon), (1, rs)))
gift('gift-red', '#F0563F', '#C9281B', '#7E120B', '#FFE3B5', '#E5AE6E')
gift('gift-green-bow', '#E8473A', '#C1231A', '#7E120B', '#3E8F58', '#1F5F3A')
gift('gift-blue', '#4F86A0', '#2F6079', '#173B4E', '#FFD08A', '#E39B45')
gift('gift-gold', '#FFC487', '#F0954A', '#A65617', '#E3382B', '#A81812')

# wreath, holly, ornament, stocking, scroll
def leaf(x, y, r, s=1, c='url(#h)'): return f'<g transform="translate({x} {y}) rotate({r}) scale({s})"><path d="M0 0c3-7 7-5 8-9 4 3 7 0 10-3 1 5 6 4 9 4-1 4 2 6 5 8-3 2-6 4-5 8-3 0-8-1-9 4-3-3-6-6-10-3-1-4-5-2-8-9Z" fill="{c}" stroke="#1F4D33" stroke-width="1"/><path d="M3 0h25" stroke="#8DBB83" stroke-width="1.200"/></g>'
H = lin('h', (0, '#5B9A62'), (1, '#23553A')); B = rad('b', .35, .3, .8, (0, '#FF8A76'), (.5, '#D9291F'), (1, '#8F130D'))
berries = lambda pts, r=5: ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#b)"/>' for x, y in pts)
save('holly', 100, 72, leaf(48, 40, 200, 1.35) + leaf(52, 36, -32, 1.4) + leaf(50, 44, 24, 1.15) + berries([(46, 40), (56, 44), (52, 33)], 7), H + B)
w = ''.join(f'<ellipse cx="{50+30*math.cos(t):.1f}" cy="{52+30*math.sin(t):.1f}" rx="12" ry="7.500" transform="rotate({math.degrees(t)+60:.0f} {50+30*math.cos(t):.1f} {52+30*math.sin(t):.1f})" fill="url(#h)"/>' for t in [i * math.pi / 11 for i in range(22)])
save('wreath', 100, 100, w + berries([(22, 40), (78, 44), (30, 76), (70, 78), (50, 82)], 5) + '<path d="M50 22C34 12 24 12 24 22s14 12 26 2c12 10 26 8 26-2S66 12 50 22Z" fill="#D9291F"/><path d="m48 24-10 18 9-2 4 8 4-8 8 2-9-18Z" fill="#B81C14"/><circle cx="50" cy="23" r="5" fill="#EE4A3B"/>', H + B)
save('ornament', 80, 100, '<path d="M40 22V10" stroke="#B97814" stroke-width="3"/><circle cx="40" cy="60" r="32" fill="url(#o)"/><path d="M9 52q31 14 62 0v9q-31 14-62 0Z" fill="#FFD08A"/><path d="M14 74q26 11 52 0l-3 6q-23 9-46 0Z" fill="#FFD08A" opacity=".8"/><rect x="32" y="20" width="16" height="11" rx="3" fill="#F2B63A"/><path d="M20 48q3-12 14-15" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".5"/>' + leaf(40, 24, -150, 1) + leaf(40, 24, -25, 1) + berries([(40, 22), (47, 26)], 5), rad('o', .35, .3, .85, (0, '#FF7F5E'), (.5, '#DC3526'), (1, '#8F130D')) + H + B)
save('stocking', 80, 114, '<g transform="translate(0 14)"><path d="M30 30h34v34c0 8 2 10 2 16 0 12-12 16-26 16-20 0-36-4-36-18 0-12 14-12 22-18 4-4 4-10 4-30Z" fill="url(#r)"/><path d="M52 34v30c0 14-4 24-18 30 18 0 32-3 32-14 0-6-2-8-2-16V34Z" fill="#8E130E" opacity=".25"/><path d="M7 72c-6 14 6 22 20 24 4-10-4-24-20-24Z" fill="#FFD08A"/>' + fur([(27 + i * 8.2, 28) for i in range(6)], 8) + leaf(46, 18, -60, .9) + leaf(46, 18, -125, .9) + berries([(46, 17), (54, 19)], 5) + '</g>', lin('r', *RED) + H + B)
save('scroll', 90, 100, '<path d="M18 12h52q10 0 10 9t-8 9v46q0 14-12 14H24q10-2 10-14V30H14q-8-2-8-9t12-9Z" fill="url(#p)" stroke="#D69B67" stroke-width="2"/><path d="M6 21q0 9 10 9h18q-6-4-6-9t-10-9T6 21Z" fill="#E9B988"/><path d="M34 76q0 14-10 14h36q-14-2-12-14Z" fill="#E9B988"/><path d="M42 42h24M42 54h24M42 66h16" stroke="#C88C58" stroke-width="4" stroke-linecap="round"/>', lin('p', (0, '#FFF0DA'), (1, '#F8D9B4')))

# lights: one swag, repeats sideways
cs = ['#F2A93B', '#DB3527', '#5F8F99', '#F3EFE2', '#DB3527', '#F2A93B', '#5F8F99']
s = '<path d="M0 8q110 52 220 0" fill="none" stroke="#2F5B3E" stroke-width="3"/>'
for i in range(7):
    t = (i + .5) / 7; x = 220 * t; y = 8 + 52 * 2 * t * (1 - t)
    s += f'<g transform="translate({x:.1f} {y:.1f}) rotate({(t-.5)*-22:.0f})"><rect x="-4" y="0" width="8" height="7" rx="2" fill="#2F5B3E"/><path d="M-6 7h12c2 8-2 17-6 19-4-2-8-11-6-19Z" fill="{cs[i]}"/><path d="M-2.500 10q-1.500 5 0 9" stroke="#fff" stroke-width="1.800" stroke-linecap="round" fill="none" opacity=".7"/></g>'
save('lights', 220, 66, s)

# snow: the cap on the banner (stretched sideways), and the ground
rnd = random.Random(3)
def snowcap(name, W, H, n, seed):
    r = random.Random(seed); x = 0; top = f'M0 {H*.5:.0f}'
    top += f'C{W*.06:.0f} {H*.05:.0f} {W*.14:.0f} {H*.3:.0f} {W*.22:.0f} {H*.2:.0f}S{W*.4:.0f} {H*.34:.0f} {W*.5:.0f} {H*.2:.0f}S{W*.68:.0f} {H*.02:.0f} {W*.78:.0f} {H*.22:.0f}S{W*.95:.0f} {H*.06:.0f} {W} {H*.5:.0f}'
    d = ''; xs = [W - i * W / n for i in range(n + 1)]
    for i in range(n):
        dep = H * (.48 + .5 * (r.random() if i % 2 else .15)); d += f'C{xs[i]-W/n*.35:.0f} {dep:.0f} {xs[i+1]+W/n*.35:.0f} {dep:.0f} {xs[i+1]:.0f} {H*(.44+.1*r.random()):.0f}'
    save(name, W, H, f'<path d="{top}{d}Z" fill="#E7D6D3" transform="translate(0 2)"/><path d="{top}{d}Z" fill="url(#s)"/>', lin('s', (0, '#FFFFFF'), (1, '#FBF3F1')), ' preserveAspectRatio="none"')
snowcap('snowcap', 1000, 40, 11, 5)
save('ground', 1400, 120, '<path d="M0 62C160 20 300 66 470 50S780 18 940 46s300-14 460 10v64H0Z" fill="#F1E4E1"/><path d="M0 84c180-34 330 10 520-2s330-32 500-6 250-12 380 2v42H0Z" fill="#FBF4F2"/><path d="M0 104c220-22 460 8 700-4s480-10 700 4v16H0Z" fill="#fff"/>', '', ' preserveAspectRatio="none"')
# landing hills: warm drifts on the right, snow rising at both sides
save('hills', 1440, 800, '<path d="M1440 50C1380 70 1370 150 1330 220S1230 330 1200 420s-40 110-70 160h310Z" fill="url(#a)"/><path d="M1440 230c-60 20-80 90-130 150s-110 90-160 160h290Z" fill="url(#b)"/><path d="M0 560c140-50 260-10 360 60s180 80 300 90v90H0Z" fill="url(#c)" opacity=".75"/><path d="M1440 400c-110 0-190 60-270 120s-180 130-380 190v90h650Z" fill="url(#d)"/><path d="M0 720c120-40 260-30 380 10s260 60 420 50 420-60 640-30v50H0Z" fill="url(#e)"/><path d="M0 764c180-34 340-10 520 6s480 8 920-22v52H0Z" fill="#fff"/>',
  lin('a', (0, '#FBE3D4'), (1, '#FDF1E9')) + lin('b', (0, '#F9D6BF'), (1, '#FCEBE0')) + lin('c', (0, '#FFFFFF'), (1, '#FBEFE8')) + lin('d', (0, '#FFFFFF'), (1, '#FAF1F0')) + lin('e', (0, '#FFFFFF'), (1, '#F6EEF1')), ' preserveAspectRatio="none"')
print('art saved', len(os.listdir(OUT)))
