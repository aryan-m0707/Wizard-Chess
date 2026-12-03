"""
Prepares optimized PBR texture packs (packed ORM: R=AO, G=Roughness, B=Metalness),
custom Gothic stained-glass & carved rune textures, and seamless crossfaded CC0 audio loops
from `assets-source/forbidden-cathedral/` into `public/assets/`.
"""
import os
import math
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = r"c:\Users\Palash\Downloads\Chess"
SRC_TEX = os.path.join(ROOT, "assets-source", "forbidden-cathedral", "textures")
SRC_AUDIO = os.path.join(ROOT, "assets-source", "forbidden-cathedral", "audio")
OUT_TEX = os.path.join(ROOT, "public", "assets", "textures", "environment")
OUT_AUDIO = os.path.join(ROOT, "public", "assets", "audio")
os.makedirs(OUT_TEX, exist_ok=True)
os.makedirs(OUT_AUDIO, exist_ok=True)


def resize_img(path, size=(512, 512), mode="RGB"):
    im = Image.open(path).convert(mode)
    if im.size != size:
        im = im.resize(size, Image.Resampling.LANCZOS)
    return im


def pack_orm(ao_path, rough_path, metal_path=None, size=(512, 512), metal_const=0):
    if ao_path and os.path.exists(ao_path):
        ao = np.array(resize_img(ao_path, size, "L"), dtype=np.uint8)
    else:
        ao = np.full((size[1], size[0]), 255, dtype=np.uint8)

    if rough_path and os.path.exists(rough_path):
        rough = np.array(resize_img(rough_path, size, "L"), dtype=np.uint8)
    else:
        rough = np.full((size[1], size[0]), 200, dtype=np.uint8)

    if metal_path and os.path.exists(metal_path):
        metal = np.array(resize_img(metal_path, size, "L"), dtype=np.uint8)
    else:
        metal = np.full((size[1], size[0]), int(metal_const), dtype=np.uint8)

    orm = np.stack([ao, rough, metal], axis=-1)
    return Image.fromarray(orm, mode="RGB")


def process_polyhaven_tex(aid, out_name, size=(512, 512), tint=None, rough_bias=0.0, metal_const=0):
    tdir = os.path.join(SRC_TEX, aid)
    diff_p = next((os.path.join(tdir, f) for f in os.listdir(tdir) if "_Diffuse" in f), None)
    nor_p = next((os.path.join(tdir, f) for f in os.listdir(tdir) if "_nor_gl" in f), None)
    rough_p = next((os.path.join(tdir, f) for f in os.listdir(tdir) if "_Rough" in f), None)
    ao_p = next((os.path.join(tdir, f) for f in os.listdir(tdir) if "_AO" in f), None)

    if diff_p:
        diff = resize_img(diff_p, size, "RGB")
        if tint is not None:
            arr = np.array(diff, dtype=np.float32) / 255.0
            arr[..., 0] *= tint[0]
            arr[..., 1] *= tint[1]
            arr[..., 2] *= tint[2]
            diff = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "RGB")
        diff.save(os.path.join(OUT_TEX, f"{out_name}_albedo.jpg"), quality=86, optimize=True)

    if nor_p:
        nor = resize_img(nor_p, size, "RGB")
        nor.save(os.path.join(OUT_TEX, f"{out_name}_normal.jpg"), quality=90, optimize=True)

    orm = pack_orm(ao_p, rough_p, size=size, metal_const=metal_const)
    if rough_bias != 0.0:
        arr = np.array(orm, dtype=np.float32)
        arr[..., 1] = np.clip(arr[..., 1] + rough_bias * 255.0, 30, 252)
        orm = Image.fromarray(arr.astype(np.uint8), "RGB")
    orm.save(os.path.join(OUT_TEX, f"{out_name}_orm.jpg"), quality=86, optimize=True)
    print(f"Processed PBR set: {out_name} ({size[0]}x{size[1]})")


def process_ambientcg_tex(aid, out_name, size=(512, 512), tint=None, rough_min=0.38):
    tdir = os.path.join(SRC_TEX, aid)
    files = os.listdir(tdir)
    diff_p = next((os.path.join(tdir, f) for f in files if "_Color" in f), None)
    nor_p = next((os.path.join(tdir, f) for f in files if "_NormalGL" in f), None)
    rough_p = next((os.path.join(tdir, f) for f in files if "_Roughness" in f), None)
    ao_p = next((os.path.join(tdir, f) for f in files if "_AmbientOcclusion" in f), None)

    if diff_p:
        diff = resize_img(diff_p, size, "RGB")
        if tint is not None:
            arr = np.array(diff, dtype=np.float32) / 255.0
            arr[..., 0] *= tint[0]
            arr[..., 1] *= tint[1]
            arr[..., 2] *= tint[2]
            diff = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "RGB")
        diff.save(os.path.join(OUT_TEX, f"{out_name}_albedo.jpg"), quality=86, optimize=True)

    if nor_p:
        nor = resize_img(nor_p, size, "RGB")
        nor.save(os.path.join(OUT_TEX, f"{out_name}_normal.jpg"), quality=90, optimize=True)

    orm = pack_orm(ao_p, rough_p, size=size, metal_const=0)
    # Prevent overly glossy mirror-like marble (weathered ancient stone floor/dais)
    arr = np.array(orm, dtype=np.float32)
    arr[..., 1] = np.maximum(arr[..., 1], rough_min * 255.0)
    orm = Image.fromarray(arr.astype(np.uint8), "RGB")
    orm.save(os.path.join(OUT_TEX, f"{out_name}_orm.jpg"), quality=86, optimize=True)
    print(f"Processed ambientCG set: {out_name} ({size[0]}x{size[1]})")


def generate_stained_glass_textures():
    """Generates dark-fantasy Gothic cathedral stained-glass lancet & rose window maps with fine diamond quarrels."""
    # Render at 2x supersampled 1024x2048 then LANCZOS downsample to 512x1024 for razor-sharp anti-aliased leadwork
    w, h = 1024, 2048
    diff = Image.new("RGB", (w, h), (10, 14, 24))
    emis = Image.new("RGB", (w, h), (5, 8, 16))
    d_draw = ImageDraw.Draw(diff)
    e_draw = ImageDraw.Draw(emis)

    rng = np.random.default_rng(707)
    # Rich dark-fantasy Gothic cathedral palette (midnight cobalt, slate azure, deep amethyst, muted antique gold)
    palette = [
        (20, 44, 86),
        (28, 62, 114),
        (16, 32, 64),
        (42, 88, 148),
        (24, 52, 92),
        (96, 68, 30),  # restrained antique amber border glass
    ]

    # Diamond quarrel stained glass grid (rotated 45-deg diamond lattice rather than blocky squares)
    step_x, step_y = 64, 96
    for row in range(-2, h // step_y + 4):
        for col in range(-2, w // step_x + 4):
            cx = col * step_x + (row % 2) * (step_x // 2)
            cy = row * step_y
            nx = cx / float(w) - 0.5
            ny = cy / float(h)

            is_border = abs(nx) > 0.38 or ny > 0.91
            in_rose = math.hypot(nx * 1.9, (ny - 0.24) * 3.1) < 0.42
            in_medallion = math.hypot(nx * 2.1, (ny - 0.58) * 3.0) < 0.34

            if is_border:
                base = palette[5] if (row + col) % 2 == 0 else palette[2]
                glow_mul = 0.72
            elif in_rose:
                base = palette[3] if (row + col) % 3 != 0 else palette[5]
                glow_mul = 1.22
            elif in_medallion:
                base = palette[3] if (row + col) % 2 == 0 else palette[1]
                glow_mul = 1.05
            else:
                base = palette[int(rng.integers(0, 5))]
                glow_mul = 0.80

            jitter = int(rng.integers(-6, 7))
            c = tuple(int(np.clip(v + jitter, 5, 220)) for v in base)
            ec = tuple(int(np.clip(v * glow_mul, 3, 235)) for v in c)
            pts = [
                (cx, cy - step_y // 2),
                (cx + step_x // 2, cy),
                (cx, cy + step_y // 2),
                (cx - step_x // 2, cy),
            ]
            d_draw.polygon(pts, fill=c, outline=(7, 9, 13))
            e_draw.polygon(pts, fill=ec, outline=(0, 0, 0))

    # Crisp dark lead cames along diamond diagonals
    for k in range(-h, w + h, step_x):
        d_draw.line([(k, 0), (k + h * (step_x / float(step_y)), h)], fill=(7, 8, 12), width=4)
        e_draw.line([(k, 0), (k + h * (step_x / float(step_y)), h)], fill=(0, 0, 0), width=5)
        d_draw.line([(k, 0), (k - h * (step_x / float(step_y)), h)], fill=(7, 8, 12), width=4)
        e_draw.line([(k, 0), (k - h * (step_x / float(step_y)), h)], fill=(0, 0, 0), width=5)

    # Vertical border mullions & central rose wheel tracery
    for bx in (96, w - 96):
        d_draw.line([(bx, 0), (bx, h)], fill=(6, 7, 10), width=10)
        e_draw.line([(bx, 0), (bx, h)], fill=(0, 0, 0), width=12)

    rcx, rcy = w // 2, int(h * 0.24)
    for rad, lw in ((88, 9), (176, 11), (256, 13)):
        d_draw.ellipse([rcx - rad, rcy - rad, rcx + rad, rcy + rad], outline=(6, 7, 10), width=lw)
        e_draw.ellipse([rcx - rad, rcy - rad, rcx + rad, rcy + rad], outline=(0, 0, 0), width=lw + 2)
    for k in range(12):
        ang = (k / 12.0) * math.pi * 2
        ex = int(rcx + math.cos(ang) * 256)
        ey = int(rcy + math.sin(ang) * 256)
        d_draw.line([(rcx, rcy), (ex, ey)], fill=(6, 7, 10), width=8)
        e_draw.line([(rcx, rcy), (ex, ey)], fill=(0, 0, 0), width=10)

    # Subtle weathered soot vignette & vertical moonlight gradient
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grad_y = np.linspace(1.15, 0.45, h, dtype=np.float32)[:, None]
    vig_x = 1.0 - 0.35 * np.power(np.abs((xx / w) - 0.5) * 2.0, 2.2)
    soot = (0.88 + 0.12 * np.sin(xx * 0.04) * np.cos(yy * 0.03)).astype(np.float32)
    mod = (grad_y * vig_x * soot)[..., None]

    e_arr = np.array(emis.filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) * mod
    d_arr = np.array(diff, dtype=np.float32) * (0.78 + 0.22 * mod)

    diff_out = Image.fromarray(np.clip(d_arr, 0, 255).astype(np.uint8)).resize((512, 1024), Image.Resampling.LANCZOS)
    emis_out = Image.fromarray(np.clip(e_arr, 0, 255).astype(np.uint8)).resize((512, 1024), Image.Resampling.LANCZOS)

    diff_out.save(os.path.join(OUT_TEX, "stained_glass_albedo.jpg"), quality=88, optimize=True)
    emis_out.save(os.path.join(OUT_TEX, "stained_glass_emissive.jpg"), quality=88, optimize=True)
    print("Generated supersampled stained_glass textures")


def generate_rune_inscription_texture():
    """Generates carved ancient runic stone inscription texture (diffuse + emissive mask)."""
    w, h = 512, 512
    bg = Image.new("RGB", (w, h), (22, 24, 30))
    em = Image.new("RGB", (w, h), (0, 0, 0))
    b_draw = ImageDraw.Draw(bg)
    e_draw = ImageDraw.Draw(em)

    # Outer carved frame & arcane ward circle
    b_draw.rectangle([16, 16, w - 16, h - 16], outline=(52, 56, 66), width=5)
    b_draw.ellipse([76, 76, w - 76, h - 76], outline=(54, 62, 74), width=5)
    e_draw.ellipse([76, 76, w - 76, h - 76], outline=(180, 225, 255), width=4)
    e_draw.ellipse([116, 116, w - 116, h - 116], outline=(140, 200, 245), width=3)

    # Radial angular runic strokes around ring
    cx, cy = w // 2, h // 2
    for i in range(16):
        a = (i / 16.0) * math.pi * 2
        r0, r1 = 148, 178
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0
        x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        e_draw.line([(x0, y0), (x1, y1)], fill=(195, 235, 255), width=4)
        # Angular glyph branch
        a2 = a + 0.11 * (1 if i % 2 == 0 else -1)
        xm, ym = cx + math.cos(a) * 162, cy + math.sin(a) * 162
        xb, yb = cx + math.cos(a2) * 176, cy + math.sin(a2) * 176
        e_draw.line([(xm, ym), (xb, yb)], fill=(170, 215, 250), width=3)

    # Vertical rune inscription columns along left/right pillars
    for col_x in (44, w - 44):
        for y in range(48, h - 48, 36):
            e_draw.line([(col_x, y), (col_x, y + 22)], fill=(170, 220, 255), width=3)
            e_draw.line([(col_x, y + 6), (col_x + 9, y + 14)], fill=(170, 220, 255), width=3)
            e_draw.line([(col_x, y + 14), (col_x - 8, y + 21)], fill=(170, 220, 255), width=2)

    # Central ancient sigil triangle/diamond
    pts = [(cx, cy - 82), (cx + 72, cy), (cx, cy + 82), (cx - 72, cy), (cx, cy - 82)]
    e_draw.line(pts, fill=(215, 240, 255), width=4)
    e_draw.line([(cx, cy - 82), (cx, cy + 82)], fill=(150, 210, 255), width=3)

    em_blur = em.filter(ImageFilter.GaussianBlur(0.8))
    bg.save(os.path.join(OUT_TEX, "rune_tablet_albedo.jpg"), quality=86, optimize=True)
    em_blur.save(os.path.join(OUT_TEX, "rune_tablet_emissive.jpg"), quality=86, optimize=True)
    print("Generated rune inscription textures")


def generate_baked_floor_lightmap():
    """
    Generates a baked 512x512 cathedral floor lightmap (50m x 64m world mapping):
    - Deep contact darkness under the central dais, outer walls, and pier bases
    - Subtle warm brazier pools near the 4 board corners and sanctuary steps
    - Soft cool moonlight shafts descending from the West clerestory and North apse
    """
    size = 512
    # World span: X in [-25, 25], Z in [-32, 32]
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    wx = (xx - 0.5) * 50.0
    wz = (yy - 0.5) * 64.0

    # Ambient nocturnal base
    r = np.full((size, size), 0.34, dtype=np.float32)
    g = np.full((size, size), 0.36, dtype=np.float32)
    b = np.full((size, size), 0.44, dtype=np.float32)

    # Dais & board shadow + subtle carved perimeter darken
    dais_r = np.maximum(np.abs(wx) / 9.2, np.abs(wz) / 9.2)
    dais_ao = np.clip((dais_r - 0.72) / 0.35, 0.35, 1.0)
    r *= dais_ao
    g *= dais_ao
    b *= dais_ao

    # Outer aisle & wall contact AO falloff (piers at |x|=16.8, walls at |x|=20.5, z=±24)
    wall_x = np.clip(1.0 - np.maximum(0.0, np.abs(wx) - 14.5) / 8.0, 0.28, 1.0)
    wall_z = np.clip(1.0 - np.maximum(0.0, np.abs(wz) - 18.0) / 11.0, 0.30, 1.0)
    ao_env = wall_x * wall_z
    r *= ao_env
    g *= ao_env
    b *= ao_env

    # Pier contact dark circles at x=±16.8, z in [-18, -10.8, -3.6, 3.6, 10.8, 18]
    for px in (-16.8, 16.8):
        for pz in (-18.0, -10.8, -3.6, 3.6, 10.8, 18.0):
            dist2 = (wx - px) ** 2 + (wz - pz) ** 2
            pier_ao = 1.0 - 0.62 * np.exp(-dist2 / 2.2)
            r *= pier_ao
            g *= pier_ao
            b *= pier_ao

    # Warm corner brazier light pools at (±6.36, ±6.36) & sanctum/choir step braziers (±6.8, ±16.4)
    for bx, bz, amp in [
        (-6.36, -6.36, 0.48), (6.36, -6.36, 0.48),
        (-6.36, 6.36, 0.48), (6.36, 6.36, 0.48),
        (-6.8, -16.2, 0.42), (6.8, -16.2, 0.42),
        (-6.8, 16.2, 0.34), (6.8, 16.2, 0.34),
    ]:
        d2 = (wx - bx) ** 2 + (wz - bz) ** 2
        glow = amp * np.exp(-d2 / 15.0)
        r += glow * 1.05
        g += glow * 0.66
        b += glow * 0.30

    # Cool blue moonlight pools from West stained-glass windows & North rose window
    for mx, mz, rad2, amp in [
        (-9.8, -10.8, 22.0, 0.25),
        (-9.8, 0.0, 22.0, 0.28),
        (-9.8, 10.8, 22.0, 0.22),
        (0.0, -18.5, 26.0, 0.34),
    ]:
        d2 = (wx - mx) ** 2 + (wz - mz) ** 2
        moon = amp * np.exp(-d2 / rad2)
        r += moon * 0.48
        g += moon * 0.72
        b += moon * 1.12

    img = np.stack([r, g, b], axis=-1)
    img = np.clip(img * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(img, "RGB").save(os.path.join(OUT_TEX, "cathedral_floor_lightmap.jpg"), quality=88, optimize=True)
    print("Generated baked cathedral_floor_lightmap.jpg")


def process_audio_loops():
    """Creates seamless, compact, normalized CC0 ambient OGG loops using ffmpeg."""
    jobs = [
        ("wind_distant.ogg", "cathedral_wind.ogg", 20.0, 2.0, "volume=-4dB,lowpass=f=1400"),
        ("cathedral_ambience.ogg", "cathedral_ambience.ogg", 18.0, 2.0, "volume=-3dB"),
        ("fire_crackling.ogg", "hearth_crackle.ogg", 3.0, 0.4, "volume=-2dB,highpass=f=180"),
        ("chamber_hum.ogg", "arcane_hum.ogg", 16.0, 2.0, "volume=-6dB,lowpass=f=900"),
    ]
    for src_name, out_name, dur, xfade, filt in jobs:
        src = os.path.join(SRC_AUDIO, src_name)
        dst = os.path.join(OUT_AUDIO, out_name)
        # Take segment [0..dur] and crossfade tail into head for click-free looping
        # Specifically: take [xfade .. dur] + crossfade [dur .. dur+xfade] over [0 .. xfade]
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-i", src,
            "-filter_complex",
            f"[0:a]{filt},atrim=0:{dur + xfade:.2f},asetpts=PTS-STARTPTS[a];"
            f"[a]asplit=2[a1][a2];"
            f"[a1]atrim={xfade:.2f}:{dur + xfade:.2f},asetpts=PTS-STARTPTS[main];"
            f"[a2]atrim=0:{xfade:.2f},asetpts=PTS-STARTPTS[head];"
            f"[main][head]acrossfade=d={xfade:.2f}:c1=tri:c2=tri[out]",
            "-map", "[out]",
            "-c:a", "libvorbis", "-q:a", "3",
            dst,
        ]
        subprocess.run(cmd, check=True)
        kb = os.path.getsize(dst) // 1024
        print(f"Processed audio loop: {out_name} ({kb} KB)")


if __name__ == "__main__":
    process_polyhaven_tex("monastery_stone_floor", "monastery_floor", size=(512, 512), tint=(0.62, 0.62, 0.68), rough_bias=0.06)
    process_polyhaven_tex("patterned_slate_tiles", "slate_tiles", size=(512, 512), tint=(0.74, 0.76, 0.84), rough_bias=0.05)
    process_polyhaven_tex("stone_wall_04", "cathedral_ashlar", size=(512, 512), tint=(0.56, 0.57, 0.63), rough_bias=0.08)
    process_polyhaven_tex("castle_wall_slates", "castle_masonry", size=(512, 512), tint=(0.54, 0.55, 0.61), rough_bias=0.08)
    process_polyhaven_tex("rusty_metal_04", "wrought_iron", size=(512, 512), tint=(0.45, 0.46, 0.50), rough_bias=0.04, metal_const=210)
    process_polyhaven_tex("velour_velvet", "banner_velvet", size=(512, 512), tint=(0.42, 0.14, 0.17), rough_bias=0.14)
    process_ambientcg_tex("Marble016", "dark_marble", size=(512, 512), tint=(0.68, 0.70, 0.76), rough_min=0.40)
    process_ambientcg_tex("Marble012", "pale_marble", size=(512, 512), tint=(0.72, 0.71, 0.70), rough_min=0.46)
    generate_stained_glass_textures()
    generate_rune_inscription_texture()
    generate_baked_floor_lightmap()
    process_audio_loops()
    print("ALL MEDIA PREPARATION COMPLETE")
