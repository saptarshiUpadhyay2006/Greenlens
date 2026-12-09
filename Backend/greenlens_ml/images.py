"""Proof-photo prep: a perceptual hash and a downscaled copy for the vision check.

This lives here because the service already has Pillow and the gateway has no image library.

The 64-bit dHash survives re-saving, resizing and light edits, which the SHA-256 in the reward ledger
doesn't. It won't catch heavy crops or filters. The JPEG is capped at 1568px, which is about what the
vision models downscale to anyway, so it only saves bandwidth and cost.
"""
import base64
import io

from PIL import Image, ImageOps, UnidentifiedImageError

from . import config

Image.MAX_IMAGE_PIXELS = config.MAX_IMAGE_PIXELS
VISION_MAX_EDGE = 1568
_ALLOWED = {"JPEG", "PNG", "WEBP"}


class BadImage(ValueError):
    pass


def dhash_hex(img: Image.Image) -> str:
    """64-bit difference hash as 16 hex chars: each bit says whether a pixel is brighter than its right neighbour."""
    px = list(ImageOps.grayscale(img).resize((9, 8), Image.LANCZOS).getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (px[row * 9 + col] > px[row * 9 + col + 1])
    return f"{bits:016x}"


def prepare_image(data: bytes) -> dict:
    if not data:
        raise BadImage("The uploaded file is empty.")
    try:
        img = Image.open(io.BytesIO(data))
        fmt = img.format
        if fmt not in _ALLOWED:
            raise BadImage("Unsupported image type. Upload a JPG, PNG or WebP photo.")
        img.load()
    except BadImage:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise BadImage(f"Could not decode the image: {e}")
    img = ImageOps.exif_transpose(img)  # phones store rotation in EXIF
    if img.mode not in ("RGB", "L"):
        # flatten transparency onto white instead of letting it turn black in JPEG
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        img = bg
    else:
        img = img.convert("RGB")
    width, height = img.size
    h = dhash_hex(img)
    scaled = img.copy()
    scaled.thumbnail((VISION_MAX_EDGE, VISION_MAX_EDGE), Image.LANCZOS)
    out = io.BytesIO()
    scaled.save(out, format="JPEG", quality=85)
    return {"dhash": h, "width": width, "height": height,
            "jpeg_base64": base64.b64encode(out.getvalue()).decode("ascii"),
            "jpeg_width": scaled.size[0], "jpeg_height": scaled.size[1]}
