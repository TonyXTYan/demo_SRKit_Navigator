"""Bake an original cylindrical cockpit backdrop. Run with NumPy, SciPy and ffmpeg.
Scene coordinates span 6400 by 2048, with one full turn along the horizontal.
"""
from pathlib import Path
import subprocess

import numpy as np
from scipy.ndimage import map_coordinates

rng = np.random.default_rng(907)
field = rng.normal(size=(512, 512)).astype('f')
scale = 1.5
width, height = int(6400*scale), int(2048*scale)


def noise(x, y):
    return map_coordinates(field, np.broadcast_arrays(x, y), order=1, mode='grid-wrap')


def clouds(x, y, count):
    return sum(.62**i * noise(x * 2**i, y * 2**i) for i in range(count))


def rgb(luminance, color):
    return luminance[..., None] * np.array(color, dtype='f')


def strip(top):
    y, x = np.mgrid[top:top+128, :width].astype('f') / scale
    y -= 1024
    x -= 3200
    # Periodic dust lanes and a low, warm primary.
    v = y + 200 * np.sin(x * np.pi / 1600 + .7) - 26
    haze = clouds(x/200, v/146, 8)
    gas = clouds(x/100, v/60 + .41*haze, 7)
    dust = np.exp(-((v + 56*haze)/168)**2) * (.35+.19*haze+.11*gas).clip(0)
    sky = rgb(1+.09*haze, [4, 8, 17]) + rgb(dust, [36, 75, 121])
    sky += rgb(dust**2, [117, 78, 29])
    sky += rgb(np.exp(-((v-270)/220)**2)*(.6+.18*gas), [6, 9, 20])
    dx, dy = x+513, y+90
    r = np.hypot(dx, dy)
    sky += rgb(1/(1+(r/80)**1.6), [89, 52, 31])
    sky += rgb(1/(1+(r/11)**2), [440, 293, 163])
    sky += rgb(np.exp(-abs(dy)*.55-abs(dx)/135), [195, 127, 75])
    sky += rgb(np.exp(-r**2/48), [510, 510, 510])

    # Intersect orthographic rays with a banded gas giant and a tilted ring plane.
    dx, dy = (x-337)/240, (y+42)/240
    u, v = .946*dx-.324*dy, .324*dx+.946*dy
    d = np.hypot(u, v)
    z = np.sqrt((1-d*d).clip(0))
    lat = .972*v - .235*z
    light = -.84*u-.46*v-.29*z
    if np.min(d) < 1.03:
        swirl = clouds(u*4, lat*11, 6)
        p = lat*52 + .45*swirl
        bands = noise(p, p*0) + .4*noise(p*6, p*0) + .18*noise(p*19, p*0)
        f = (.45+.2*bands+.16*np.sin(p*.56)+.09*swirl).clip(0, 1)
        rock = rgb(f, [114, 121, 115]) + [153, 97, 61]
        shade = light.clip(0)**.58
        # The rings cast a narrow system of shadows across the lit hemisphere.
        t = lat/(.972*.46-.235*.29)
        shadow = np.hypot(u-.84*t, (v-.46*t)/.235)
        shade *= np.where((t>0)&(shadow>1.35)&(shadow<2.32)&(abs(shadow-1.96)>.033), .45, 1)
        rim = np.exp(-abs(d-1)*51)
        body = rock*shade[..., None] + rgb(.65+.46*f, [8, 13, 24])
        body += rgb(np.exp(-abs(light)*8), [31, 13, 5])
        sky = np.where((d<1)[..., None], body, sky)
        sky += rgb(rim*(light+.32).clip(0), [124, 166, 194])
        sky += rgb(np.exp(-abs(d-1)*12)*(light+.3).clip(0), [27, 33, 41])
    rz = v*.972/.235
    a = np.hypot(u, v/.235)
    visible = ((d>1)|(rz>z)) & (a>1.15) & (a<2.6)
    if visible.any():
        b = a[visible]
        line = noise(b*39, b*0)*.12 + noise(b*192, b*0)*.11
        opacity = np.select([b<1.36, b<1.92, b<1.98, b<2.32, b<2.42],
                            [.19, .8, .08, .56, .05], .11)
        opacity += line
        opacity[abs(b-2.22)<.012] *= .1
        dot = -.84*u[visible]-.46*v[visible]-.29*rz[visible]
        lit = np.where((dot<0)&(b*b-dot*dot<1), .13, 1)
        ice = rgb(lit, [223, 199, 167]) + rgb(line, [62, 71, 95])
        sky[visible] += (ice-sky[visible])*opacity.clip(0, 1)[:, None]
    stars = (rng.random(x.shape)<.0028)&(d>1)&~visible
    sky[stars] += rgb(rng.exponential(.49, stars.sum()), [126, 156, 191])
    return (sky+rng.normal(size=x.shape)[..., None]*1.6).clip(0, 255).astype('uint8')


with subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                       '-s', f'{width}x{height}', '-i', '-', '-quality', '91',
                       str(Path(__file__).with_name('sky.webp'))], stdin=subprocess.PIPE) as out:
    for row in range(0, height, 128):
        out.stdin.write(strip(row).tobytes())
if out.returncode:
    raise SystemExit(out.returncode)
