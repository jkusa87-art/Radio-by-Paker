"""Ikona i animacja Radio by Paker (rysowane wektorowo, przezroczyste tło).
Uruchom: python3 art/icon.py  ->  art/icon.png, art/icon-anim.webp, art/icon.ico, art/installer/*.bmp"""
import cairocffi as cairo, math, os
OUT = os.path.dirname(os.path.abspath(__file__))
S = 512
ORANGE = (0.94, 0.54, 0.14)

def rrect(c, x, y, w, h, r):
    c.new_sub_path(); c.arc(x+w-r, y+r, r, -math.pi/2, 0); c.arc(x+w-r, y+h-r, r, 0, math.pi/2)
    c.arc(x+r, y+h-r, r, math.pi/2, math.pi); c.arc(x+r, y+r, r, math.pi, 1.5*math.pi); c.close_path()

def glow(c, draw, color, width, layers=((14, .10), (8, .18), (4, .35))):
    for w, a in layers:
        c.set_source_rgba(*color, a); c.set_line_width(width + w); draw(); c.stroke()
    c.set_source_rgb(*color); c.set_line_width(width); draw(); c.stroke()

def bicep(c, x, y, s, color, a=1.0):
    """Znak Paker: napięty biceps (kontur)."""
    c.save(); c.translate(x, y); c.scale(s, s)
    def p():
        c.move_to(28, 30); c.curve_to(10, 34, -14, 34, -24, 26)
        c.curve_to(-36, 16, -40, -8, -34, -22)
        c.curve_to(-32, -32, -24, -38, -16, -36)
        c.curve_to(-6, -34, -4, -26, -10, -22)
        c.curve_to(-16, -18, -18, -10, -16, -2)
        c.curve_to(-8, -18, 18, -22, 30, -6)
        c.curve_to(38, 4, 38, 22, 28, 30)
        c.close_path()
        c.move_to(-26, -26); c.curve_to(-22, -24, -18, -26, -16, -30)
    c.set_line_join(cairo.LINE_JOIN_ROUND); c.set_line_cap(cairo.LINE_CAP_ROUND)
    glow(c, p, color, 4.2, ((10, .12*a), (5, .25*a)))
    c.restore()

def frame(t=None):
    """t=None: ikona statyczna; t w [0,1): klatka animacji (fale z anteny, pulsujący głośnik, wskazówka skali)."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(surf)
    ph = 0.0 if t is None else t
    # cień
    c.save(); c.translate(256, 470); c.scale(1, .12); c.arc(0, 0, 210, 0, 2*math.pi); c.restore()
    g = cairo.RadialGradient(256, 470, 0, 256, 470, 210); g.add_color_stop_rgba(0, 0, 0, 0, .35); g.add_color_stop_rgba(1, 0, 0, 0, 0); c.set_source(g); c.fill()
    # antena
    ax, ay = 372, 92
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.set_source_rgb(.55, .58, .64); c.set_line_width(7); c.move_to(330, 196); c.line_to(ax, ay); c.stroke()
    # fale sygnału z końca anteny
    for k in range(3):
        a = (1.0 - k*0.2) if t is None else 0.2 + 0.8*max(0.0, math.sin(math.pi*((ph*2 - k*0.3) % 1.0)))
        r = 26 + k*24
        for a0, a1 in ((200, 260), (-80, -20)):
            def arcs(r=r, a0=a0, a1=a1):
                c.new_sub_path(); c.arc(ax, ay, r, math.radians(a0), math.radians(a1))
            glow(c, arcs, ORANGE, 6, ((10, .10*a), (5, .22*a)))
            c.set_source_rgba(*ORANGE, a); c.set_line_width(6); arcs(); c.stroke()
    g = cairo.RadialGradient(ax, ay, 0, ax, ay, 18); g.add_color_stop_rgba(0, 1, .9, .7, 1); g.add_color_stop_rgba(.45, *ORANGE, .9); g.add_color_stop_rgba(1, *ORANGE, 0)
    c.set_source(g); c.arc(ax, ay, 18, 0, 2*math.pi); c.fill()
    # obudowa radia
    mx, my, mw, mh = 36, 190, 440, 260
    rrect(c, mx, my+8, mw, mh, 40); c.set_source_rgba(0, 0, 0, .35); c.fill()
    rrect(c, mx, my, mw, mh, 40)
    g = cairo.LinearGradient(0, my, 0, my+mh); g.add_color_stop_rgb(0, .26, .28, .33); g.add_color_stop_rgb(1, .10, .11, .14); c.set_source(g); c.fill()
    rrect(c, mx+2, my+2, mw-4, mh-4, 38); c.set_source_rgba(1, 1, 1, .10); c.set_line_width(2); c.stroke()
    # uchwyt
    c.set_source_rgba(.32, .34, .40, 1); c.set_line_width(14)
    c.new_sub_path(); c.arc(256, my+4, 110, math.radians(200), math.radians(340)); c.stroke()
    # głośnik (lewa strona) – pulsuje w rytm
    cx, cy, R = mx+128, my+132, 92
    pulse = 1.0 if t is None else 0.94 + 0.06*abs(math.sin(2*math.pi*ph*2))
    c.arc(cx, cy, R, 0, 2*math.pi)
    g = cairo.RadialGradient(cx, cy, 10, cx, cy, R); g.add_color_stop_rgb(0, .07, .16, .30); g.add_color_stop_rgb(1, .03, .07, .15); c.set_source(g); c.fill()
    def ring(): c.new_sub_path(); c.arc(cx, cy, R, 0, 2*math.pi)
    glow(c, ring, ORANGE, 5, ((10, .10), (5, .22)))
    c.save(); c.arc(cx, cy, R-8, 0, 2*math.pi); c.clip()
    for yy in range(-R, R, 16):
        for xx in range(-R, R, 16):
            if xx*xx + yy*yy < (R-14)**2:
                c.arc(cx+xx+8, cy+yy+8, 3.2, 0, 2*math.pi); c.set_source_rgba(.35, .70, 1, .35); c.fill()
    c.restore()
    c.save(); c.translate(cx, cy); c.scale(pulse, pulse)
    c.arc(0, 0, 34, 0, 2*math.pi); c.set_source_rgba(.04, .06, .10, .85); c.fill()
    def cone(): c.new_sub_path(); c.arc(0, 0, 34, 0, 2*math.pi)
    glow(c, cone, ORANGE, 4, ((8, .12), (4, .25)))
    c.arc(0, 0, 10, 0, 2*math.pi); c.set_source_rgb(*ORANGE); c.fill()
    c.restore()
    # skala stacji (prawa strona)
    dx, dy, dw, dh = mx+250, my+46, 160, 70
    rrect(c, dx, dy, dw, dh, 10)
    g = cairo.LinearGradient(dx, dy, dx, dy+dh); g.add_color_stop_rgb(0, .06, .22, .40); g.add_color_stop_rgb(1, .03, .09, .20); c.set_source(g); c.fill()
    c.set_source_rgba(.35, .70, 1, .55); c.set_line_width(2)
    for i in range(13):
        x = dx + 14 + i*(dw-28)/12; h = 20 if i % 3 == 0 else 11
        c.move_to(x, dy+dh-12); c.line_to(x, dy+dh-12-h); c.stroke()
    nx = dx + 14 + (dw-28)*(.62 if t is None else .25 + .5*(0.5 - 0.5*math.cos(2*math.pi*ph)))
    c.set_source_rgba(*ORANGE, 1); c.set_line_width(4); c.move_to(nx, dy+8); c.line_to(nx, dy+dh-8); c.stroke()
    # pokrętła
    for kx in (dx+38, dx+dw-38):
        ky = my+178
        c.arc(kx, ky, 26, 0, 2*math.pi)
        g = cairo.RadialGradient(kx-8, ky-8, 2, kx, ky, 26); g.add_color_stop_rgb(0, .55, .58, .64); g.add_color_stop_rgb(1, .18, .19, .23); c.set_source(g); c.fill()
        ang = -2.2 + (0 if t is None else 1.2*math.sin(2*math.pi*ph)) if kx < dx+80 else 0.6
        c.set_source_rgb(*ORANGE); c.set_line_width(4); c.move_to(kx, ky); c.line_to(kx+18*math.cos(ang), ky+18*math.sin(ang)); c.stroke()
    # znak Paker
    bicep(c, mx+mw-34, my+mh-26, .4, ORANGE)
    return surf

if __name__ == '__main__':
    from PIL import Image
    import io
    def pil(s):
        b = io.BytesIO(); s.write_to_png(b); b.seek(0); return Image.open(b).convert('RGBA')
    icon = pil(frame()); icon.save(os.path.join(OUT, 'icon.png'))
    N = 24
    fr = [pil(frame(i / N)).resize((256, 256), Image.LANCZOS) for i in range(N)]
    fr[0].save(os.path.join(OUT, 'icon-anim.webp'), save_all=True, append_images=fr[1:], duration=70, loop=0, lossless=False, quality=88, method=4)
    icon.save(os.path.join(OUT, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    def panel(im, w, h, size, y):
        bg = Image.new('RGBA', (w, h), (15, 20, 32, 255)); ic = im.resize((size, size), Image.LANCZOS)
        bg.alpha_composite(ic, ((w-size)//2, y)); return bg.convert('RGB')
    INS = os.path.join(OUT, 'installer'); os.makedirs(INS, exist_ok=True)
    panel(icon, 328, 628, 280, 150).save(os.path.join(INS, 'welcome.bmp'))
    for i, k in enumerate((0, 4, 8, 12)): panel(pil(frame(k / N)), 328, 628, 280, 150).save(os.path.join(INS, f'welcome-{i+1}.bmp'))
    hb = Image.new('RGBA', (150, 57), (255, 255, 255, 255)); hb.alpha_composite(icon.resize((52, 52), Image.LANCZOS), (94, 2)); hb.convert('RGB').save(os.path.join(INS, 'header.bmp'))
    # Android: ikona i baner Android TV
    icon.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, 'ic_launcher.png'))
    bn = Image.new('RGBA', (320, 180), (13, 21, 38, 255)); bn.alpha_composite(icon.resize((150, 150), Image.LANCZOS), (85, 15)); bn.convert('RGB').save(os.path.join(OUT, 'banner.png'))
    print('ok')
