"""Turns the art embedded in Black Knight 1.x into the small AVIF files in ../assets.
usage: python convert-art.py <folder of extracted 1.x images> <out folder>
Only needed if the art itself changes. Crops empty margins, patches holes, lifts the darkest sprites, shrinks, encodes."""
import sys, os
from collections import deque
from multiprocessing import Pool
from PIL import Image, ImageEnhance, ImageFilter
SRC, OUT = sys.argv[1:3]
# out name: (source file, longest side, gamma <1 = brighter)
S, M = 640, 360
ART = {
 'hero_staff':(7,S,.80),'hero_sword':(8,S,.80),'hero_bow':(9,S,.80),'hero_greatsword':(11,S,.80),'hero_gauntlets':(12,S,.80),
 'giant_rat':(13,S,.85),'skeleton_sentry':(14,S,.95),'zombie_crawler':(15,S,.85),'bonewitch':(16,S,.85),'tomb_guardian':(17,S,.95),'floor1_boss':(18,S,.82),
 'goblin_scrapper':(19,S,.95),'goblin_shaman':(20,S,.9),'goblin_assassin':(21,S,.82),'hobgoblin_warchief':(22,S,.95),'floor2_boss':(23,S,.8),
 'ashen_colossus':(24,S,1),'cinder_golem':(25,S,1),'floor3_boss':(26,S,.88),
 'spore_shrieker':(27,S,1),'fungal_crawler':(28,S,1),'mycelid_priest':(29,S,.88),'fungal_queen':(30,S,.85),'floor4_boss':(31,S,.85),
 'rift_stalker':(32,S,.8),'void_wraith':(33,S,.92),'nullborn':(34,S,.72),'floor5_boss':(36,S,.95),
 'demon_champion':(37,S,.72),'hellbound':(38,S,.78),'floor6_boss':(39,S,.78),'infernal_knight':(40,S,.75),'demon_guard':(41,S,.78),
 'ember_wraith':(42,S,.88),'ashen_knight':(43,S,.85),'merchant':(44,S,.85),'unchained_beast':(60,S,.85),'cloaked_stranger':(61,S,.72),
 'living_tome':(69,S,.75),'demon_lord':(71,S,.9),'forge':(68,M,.85),
 'shrine_hellfire':(63,M,.82),'shrine_poison':(64,M,.82),'shrine_shadow':(65,M,.75),'shrine_lightning':(66,M,.82),
 'm_weeping_altar':(45,M,.85),'m_shadowed_library':(46,M,.95),'m_poison_well':(47,M,.9),'m_demon_bargain':(48,M,.88),'m_dark_mirror':(49,M,.8),
 'm_soul_fragment':(50,M,1),'m_blood_fountain':(51,M,.95),'m_chained_beast':(52,M,.88),'m_prisoner':(53,M,.6),'m_forgotten_cache':(54,M,.85),
 'm_cursed_idol':(55,M,1),'m_ancient_shrine':(56,M,.85),'m_dead_traveller':(57,M,.9),'m_ritual_circle':(58,M,.9),'m_alchemist_lab':(59,M,.88),
}
BG = {'bg1':(0,.60),'bg2':(1,.50),'bg3':(2,.58),'bg4':(3,.55),'bg5':(4,.50),'bg6':(5,.55),'bg6b':(6,.58),'bg_vault':(62,.52),'bg_library':(70,.55)}
HOLES = {'m_soul_fragment':(235,252,255),'shrine_hellfire':(255,250,190),'m_demon_bargain':(60,24,16),'m_ritual_circle':None}
def find(n):
    return next(os.path.join(SRC, f) for f in os.listdir(SRC) if f.startswith(f'a{n:03d}.'))
def lift(im, g):
    if g == 1: return im
    lut = [round(255*(i/255)**g) for i in range(256)]
    r, gr, b, a = im.split(); return Image.merge('RGBA', (r.point(lut), gr.point(lut), b.point(lut), a))
def depink(im):                       # leftover chroma-key fringe
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and r > 90 and b > 80 and g < min(r, b)*.75 and r+b-2*g > 90: px[x, y] = (0, 0, 0, 0)
    return im
def unground(im):                     # the white floor smear painted under the Warchief
    px = im.load(); top = round(im.height*.925)
    for y in range(top, im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and min(r, g, b) > 125 and max(r, g, b)-min(r, g, b) < 40: px[x, y] = (0, 0, 0, 0)
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
def fill_holes(im, col):              # transparent pixels not reachable from the border
    w, h = im.size; a = im.getchannel('A').load(); seen = bytearray(w*h); q = deque()
    for x in range(w): q.extend(((x, 0), (x, h-1)))
    for y in range(h): q.extend(((0, y), (w-1, y)))
    while q:
        x, y = q.popleft()
        if 0 <= x < w and 0 <= y < h and not seen[y*w+x] and a[x, y] < 128:
            seen[y*w+x] = 1; q.extend(((x+1, y), (x-1, y), (x, y+1), (x, y-1)))
    base = Image.new('RGBA', im.size, (0, 0, 0, 0)); p = base.load()
    for y in range(h):
        for x in range(w):
            if a[x, y] < 250 and not seen[y*w+x]: p[x, y] = col+(255,)
    return Image.alpha_composite(base, im)
def sprite(job):
    name, (n, side, g) = job
    im = Image.open(find(n)).convert('RGBA')
    if name in ('m_soul_fragment', 'm_cursed_idol'): im = depink(im)
    if im.width > 1100: im = im.resize((im.width//2, im.height//2), Image.BOX)   # averages away the noise baked into the 1920px art
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    if HOLES.get(name): im = fill_holes(im, HOLES[name])
    if name == 'hobgoblin_warchief': im = unground(im)
    k = side/max(im.size)
    if k < 1: im = im.resize((round(im.width*k), round(im.height*k)), Image.LANCZOS)
    im = lift(im, g); f = f'{OUT}/{name}.avif'; im.save(f, quality=58, speed=5); return name, im.size, os.path.getsize(f)
def back(job):
    name, (n, g) = job
    im = lift(Image.open(find(n)).convert('RGBA'), g).convert('RGB'); im = ImageEnhance.Color(im).enhance(1.12)
    f = f'{OUT}/{name}.avif'; im.save(f, quality=52, speed=5); return name, im.size, os.path.getsize(f)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with Pool(5) as p: res = p.map(sprite, ART.items(), 1) + p.map(back, BG.items(), 1)
    for r in res: print(*r)
    print('total KB', sum(r[2] for r in res)//1024)
