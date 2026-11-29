"""
给画布用的图片打两层水印。

外层（看得见）：
  - 五枚斜印：左二、中一、右二
  - 图片下方扩展深色信息条：署名 / 日期 / 序号

内层（看不见）：
  - 九枚极低对比度的斜印平铺在画面里，位置和外层错开
  - 肉眼看不出来，把对比度拉高才能显影
  - 同时写入 EXIF：作者 / 版权 / 描述

用法：
    python tools/watermark.py <源文件> <输出.jpg> <序号> <总数> [署名]
"""

import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
FONT = "C:/Windows/Fonts/msyh.ttc"
INK = (236, 232, 226)
BAR_BG = (12, 14, 18)
ANGLE = -30


def rotated_stamp(text, font_size, angle, alpha):
    """一枚旋转过的文字印章，透明底"""
    font = ImageFont.truetype(FONT_BOLD, font_size)
    sw = max(1, font_size // 16)
    box = font.getbbox(text, stroke_width=sw)
    tw, th = box[2] - box[0], box[3] - box[1]
    pad = max(10, font_size // 4)
    tmp = Image.new("RGBA", (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.text(
        (pad - box[0], pad - box[1]),
        text,
        font=font,
        fill=(255, 255, 255, 255),
        stroke_width=sw,
        stroke_fill=(0, 0, 0, 205),
    )
    tmp = tmp.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
    a = tmp.getchannel("A").point(lambda v: int(v * alpha))
    tmp.putalpha(a)
    return tmp


def stamp_on(canvas, stamp, cx, cy):
    canvas.paste(stamp, (int(cx - stamp.width / 2), int(cy - stamp.height / 2)), stamp)
    return canvas


def add_visible(canvas, name, w, h):
    """外层：左二、中一、右二，五枚看得见的斜印"""
    size_main = int(w * 0.038)
    spots = [
        (0.22, 0.26, 0.30),
        (0.22, 0.74, 0.30),
        (0.50, 0.50, 0.26),
        (0.78, 0.26, 0.30),
        (0.78, 0.74, 0.30),
    ]
    for rx, ry, al in spots:
        stamp_on(canvas, rotated_stamp(name, size_main, ANGLE, al), w * rx, h * ry)
    return canvas


def add_invisible(canvas, name, w, h):
    """内层：九枚几乎看不见的斜印，位置和外层错开，靠提亮几个灰阶实现"""
    mask = Image.new("L", canvas.size, 0)
    stamp = rotated_stamp(name, int(w * 0.055), ANGLE, 1.0).getchannel("A")
    for gy in range(3):
        for gx in range(3):
            cx = w * (0.18 + gx * 0.32)
            cy = h * (0.18 + gy * 0.32)
            mask.paste(stamp, (int(cx - stamp.width / 2), int(cy - stamp.height / 2)), stamp)

    # 模糊成低频块，JPEG 压缩后才留得住
    mask = mask.filter(ImageFilter.GaussianBlur(radius=max(2, w // 420)))

    rgb = canvas.convert("RGB")
    lit = Image.eval(rgb, lambda v: min(255, v + 9))
    return Image.composite(lit, rgb, mask).convert("RGBA")


def build(src, dst, index, total, name, date_text="2026.11.29"):
    im = Image.open(src).convert("RGBA")
    w, h = im.size

    bar_h = max(56, int(h * 0.072))
    canvas = Image.new("RGBA", (w, h + bar_h), BAR_BG + (255,))
    canvas.paste(im, (0, 0))

    canvas = add_visible(canvas, name, w, h)
    canvas = add_invisible(canvas, name, w, h)

    # 外置信息条
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, h, w, h + bar_h], fill=BAR_BG + (255,))
    d.line([0, h, w, h], fill=(46, 52, 62, 255), width=max(1, bar_h // 70))

    f_name = ImageFont.truetype(FONT_BOLD, int(bar_h * 0.34))
    f_meta = ImageFont.truetype(FONT, int(bar_h * 0.24))
    pad_x = int(w * 0.028)

    d.text((pad_x, h + bar_h * 0.5), name, font=f_name, fill=INK + (240,), anchor="lm")
    d.text(
        (w - pad_x, h + bar_h * 0.5),
        date_text + "   " + str(index).zfill(2) + " / " + str(total).zfill(2),
        font=f_meta,
        fill=(140, 148, 158, 255),
        anchor="rm",
    )

    exif = Image.Exif()
    # EXIF 的 ASCII 字段存不了中文，用拼音占位；
    # 中文名写进 UserComment（UTF-16），这是规范允许的写法
    exif[0x013B] = "Niwumi"  # Artist
    exif[0x8298] = "(c) Niwumi / " + date_text  # Copyright
    exif[0x010E] = (
        "Bilibili Niwumi / " + date_text + " / "
        + str(index).zfill(2) + " of " + str(total).zfill(2)
    )  # ImageDescription
    exif[0x9286] = b"UNICODE\x00" + (name + " " + date_text).encode("utf-16-be")  # UserComment

    canvas.convert("RGB").save(
        dst, "JPEG", quality=91, optimize=True, progressive=True, exif=exif
    )
    return canvas.size


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    idx = int(sys.argv[3])
    tot = int(sys.argv[4])
    who = sys.argv[5] if len(sys.argv) > 5 else "妮雾米"
    size = build(src, dst, idx, tot, who)
    print("ok", dst, size)
