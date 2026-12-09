import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

import main
from greenlens_ml.images import BadImage, dhash_hex, prepare_image

H = {"x-internal-token": "test-token"}


def scene(seed=0, size=(900, 600)):
    """A deterministic synthetic 'photo' with structure (so the hash has something to latch onto)."""
    img = Image.new("RGB", size, (60 + seed * 7 % 80, 120, 70))
    d = ImageDraw.Draw(img)
    for i in range(12):
        x = (i * 83 + seed * 41) % size[0]
        d.ellipse([x, 100 + (i * 37 + seed * 13) % 300, x + 90, 200 + (i * 37 + seed * 13) % 300], fill=(20 + i * 15, 160 - i * 5, 40))
    return img


def jpeg(img, q=90):
    b = io.BytesIO(); img.save(b, "JPEG", quality=q); return b.getvalue()


def hamming(a, b):
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def test_hash_survives_recompression_and_resize_but_differs_between_scenes():
    base = scene(1)
    h0 = prepare_image(jpeg(base, 95))["dhash"]
    resaved = prepare_image(jpeg(base.resize((450, 300)), 40))["dhash"]
    blurred = prepare_image(jpeg(base.filter(ImageFilter.GaussianBlur(1.5)), 80))["dhash"]
    other = prepare_image(jpeg(scene(9), 95))["dhash"]
    assert hamming(h0, resaved) <= 6 and hamming(h0, blurred) <= 6
    assert hamming(h0, other) > 12


def test_downscales_large_images_and_returns_decodable_jpeg():
    r = prepare_image(jpeg(scene(2, (4000, 3000))))
    assert max(r["jpeg_width"], r["jpeg_height"]) == 1568 and (r["width"], r["height"]) == (4000, 3000)
    img = Image.open(io.BytesIO(base64.b64decode(r["jpeg_base64"])))
    assert img.format == "JPEG" and img.size == (r["jpeg_width"], r["jpeg_height"])


def test_png_with_transparency_is_flattened_and_exif_rotation_applied():
    rgba = Image.new("RGBA", (200, 100), (0, 0, 0, 0)); b = io.BytesIO(); rgba.save(b, "PNG")
    assert prepare_image(b.getvalue())["width"] == 200
    img = scene(3, (300, 100)); exif = Image.Exif(); exif[0x0112] = 6  # rotate 90 on display
    b = io.BytesIO(); img.save(b, "JPEG", exif=exif)
    r = prepare_image(b.getvalue()); assert (r["width"], r["height"]) == (100, 300)


@pytest.mark.parametrize("blob", [b"", b"not an image", b"%PDF-1.4 hello"])
def test_rejects_non_images(blob):
    with pytest.raises(BadImage):
        prepare_image(blob)


def test_dhash_is_64_bits():
    assert len(dhash_hex(scene(4))) == 16


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


def test_endpoint_requires_token_and_returns_422_for_garbage(client):
    f = {"file": ("p.jpg", jpeg(scene(5)), "image/jpeg")}
    assert client.post("/prepare-image", files=f).status_code == 401
    ok = client.post("/prepare-image", files={"file": ("p.jpg", jpeg(scene(5)), "image/jpeg")}, headers=H)
    assert ok.status_code == 200 and len(ok.json()["dhash"]) == 16
    bad = client.post("/prepare-image", files={"file": ("p.jpg", b"junk", "image/jpeg")}, headers=H)
    assert bad.status_code == 422
