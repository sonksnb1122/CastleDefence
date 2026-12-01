"""
Pictures of the tower Info window (prefabs/popups/TowerInfo) in assets/resources/sprites/ui:
- info_tile: the user's "20250420manaSoul9SlicesE-Sheet.png" (96 x 96, 9-slice borders 24), a little greyer;
- info_tag / info_badge: 9-slice frames of "Tiny RPG - Dragon Regalia GUI" by Gabriel 'tiopalada' Lima (CC0),
  recolored (9SlicesE and HeaderB in light grey so the code can tint them);
- stat_*.png: 16 x 16 stat icons drawn here (damage, speed, range, explosion, crit, critdmg, shield, heal, aura, target).
Usage: python make_info_ui.py <unzipped Dragon Regalia GUI folder> <project assets dir> <manaSoul9SlicesE png>
New pictures then need a meta: python tools/prefab/new_ui_meta.py <assets> <names...> (9-slice borders: see ui_frames.json).
"""
import os, sys
from PIL import Image, ImageDraw
import math
OUT=(19,21,73,255)
def outline(im):
    w,h=im.size; src=im.copy(); px=src.load(); o=im.load()
    for y in range(h):
        for x in range(w):
            if px[x,y][3]: continue
            for dx,dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
                X,Y=x+dx,y+dy
                if 0<=X<w and 0<=Y<h and px[X,Y][3]: o[x,y]=OUT; break
    return im
def grid(rows, pal):
    im=Image.new('RGBA',(16,16),(0,0,0,0)); p=im.load()
    oy=(16-len(rows))//2
    for y,r in enumerate(rows):
        ox=(16-len(r))//2
        for x,c in enumerate(r):
            if c in pal: p[ox+x,oy+y]=pal[c]
    return im
S={'a':(170,185,210,255),'b':(240,244,250,255),'c':(205,140,55,255),'d':(140,90,40,255),'y':(255,214,72,255),'Y':(255,245,170,255),
   'r':(222,70,70,255),'R':(255,150,140,255),'g':(110,210,120,255),'G':(190,250,190,255),'p':(170,120,230,255),'P':(225,200,255,255),
   'o':(245,150,50,255),'O':(255,220,120,255),'s':(120,170,220,255),'S':(200,230,255,255),'w':(235,235,240,255)}
icons={
'damage':["...........bb",
          "..........bab",
          ".........bab.",
          "........bab..",
          ".......bab...",
          "......bab....",
          ".c...bab.....",
          "..c.bab......",
          "...cab.......",
          "...dc........",
          "..d..c.......",
          ".d...........",
          "d............"],
'speed':[".....YYY",
         "....Yyy.",
         "...Yyy..",
         "..Yyy...",
         ".Yyyyyy.",
         "....yy..",
         "...yy...",
         "..yy....",
         ".yy.....",
         "y......."],
'range':["....rrrrr....",
         "..rr.....rr..",
         ".r....r....r.",
         ".r..rrrrr..r.",
         "r..rr...rr..r",
         "r..r..R..r..r",
         "r.rr.RRR.rr.r",
         "r..r..R..r..r",
         "r..rr...rr..r",
         ".r..rrrrr..r.",
         ".r....r....r.",
         "..rr.....rr..",
         "....rrrrr...."],
'explosion':["......O......",
             "..o...O...o..",
             "...o.OOO.o...",
             "....OOOOO....",
             "...OOyyyOO...",
             ".OOOyYYYyOOO.",
             "OOOOyYYYyOOOO",
             ".OOOyYYYyOOO.",
             "...OOyyyOO...",
             "....OOOOO....",
             "...o.OOO.o...",
             "..o...O...o..",
             "......O......"],
'crit':["......w......",
        "......w......",
        "....wwwww....",
        "...w..w..w...",
        "..w...w...w..",
        "..w.......w..",
        "wwwww.r.wwwww",
        "..w.......w..",
        "..w...w...w..",
        "...w..w..w...",
        "....wwwww....",
        "......w......",
        "......w......"],
'critdmg':["......R......",
           ".....RR......",
           ".....rRR.....",
           "....rrRR.....",
           "....rrrRR....",
           "...rrrrrRR...",
           "..rrrrrrrRR..",
           "..rrrrrrrrR..",
           "..rrrrrrrrr..",
           "..rrrrrrrrr..",
           "...rrrrrrr...",
           "....rrrrr...."],
'shield':["sssssssssss",
          "sSSSSsssss s".replace(' ','s')[:11],
          "sSSsssssss s".replace(' ','s')[:11],
          "sSssssssssss"[:11],
          "sSssssssssss"[:11],
          "sSssssssssss"[:11],
          ".sssssssss.",
          ".sssssssss.",
          "..sssssss..",
          "...sssss...",
          "....sss....",
          ".....s....."],
'heal':["....ggg....",
        "....gGg....",
        "....gGg....",
        "gggggGggggg",
        "gGGGGGGGGGg",
        "gggggGggggg",
        "....gGg....",
        "....gGg....",
        "....ggg...."],
'aura':["......y......",
        "..y...y...y..",
        "...y.....y...",
        ".....YYY.....",
        "....YyyyY....",
        "yy.YyyyyyY.yy",
        "...YyyyyyY...",
        "....YyyyY....",
        ".....YYY.....",
        "...y.....y...",
        "..y...y...y..",
        "......y......"],
'target':["....ppppp....",
          "..pp.....pp..",
          ".p...PPP...p.",
          ".p..P...P..p.",
          "p..P.....P..p",
          "p..P..p..P..p",
          "p..P.ppp.P..p",
          "p..P..p..P..p",
          "p..P.....P..p",
          ".p..P...P..p.",
          ".p...PPP...p.",
          "..pp.....pp..",
          "....ppppp...."],
}

def recolor(src, dst, m):
    im = Image.open(src).convert('RGBA'); p = im.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            c = p[x, y]
            if c[3] and c[:3] in m: p[x, y] = m[c[:3]] + (c[3],)
    im.save(dst)

if __name__ == '__main__':
    pack, assets = sys.argv[1], sys.argv[2]
    ui = os.path.join(assets, 'resources/sprites/ui')
    src = lambda n: os.path.join(pack, '2024' + n)
    # info_tile: the picture made a little greyer and darker (35% toward grey, x0.86) so white text stands out;
    # the dark outline (17, 19, 67) is kept.
    tile = Image.open(sys.argv[3]).convert('RGBA'); px = tile.load()
    for y in range(tile.size[1]):
        for x in range(tile.size[0]):
            r, g, b, a = px[x, y]
            if a == 0 or (r, g, b) == (17, 19, 67): continue
            l = 0.299 * r + 0.587 * g + 0.114 * b
            px[x, y] = tuple(int((c * 0.65 + l * 0.35) * 0.86) for c in (r, g, b)) + (a,)
    tile.save(os.path.join(ui, 'info_tile.png'))
    recolor(src('0707dragon9SlicesE.png'), os.path.join(ui, 'info_tag.png'),
            {(242, 184, 190): (255, 255, 255), (215, 145, 169): (225, 225, 225), (191, 91, 86): (170, 170, 170), (77, 71, 131): (120, 120, 130)})
    recolor(src('0707dragonHeaderB.png'), os.path.join(ui, 'info_badge.png'),
            {(168, 227, 208): (255, 255, 255), (132, 189, 194): (225, 225, 225), (115, 144, 174): (195, 195, 195), (107, 105, 155): (150, 150, 155), (77, 71, 131): (115, 115, 125)})
    for k, rows in icons.items():
        outline(grid(rows, S)).save(os.path.join(ui, 'stat_' + k + '.png'))
    print('ok')
