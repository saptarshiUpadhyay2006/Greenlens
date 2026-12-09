"""Needs the Tesseract binary (set TESSERACT_CMD / TESSDATA_PREFIX if it is not on PATH)."""
import pytest
from greenlens_ml.ocr import extract_fields, read_document, tesseract_version
import billgen as g

pytestmark = pytest.mark.skipif(tesseract_version() is None, reason="Tesseract is not installed")


@pytest.mark.parametrize("layout", g.LAYOUTS)
def test_clean_png_all_layouts(layout):
    t = g.truth(5)
    doc = read_document(g.to_png(g.make_image(t, layout)))
    assert doc.source == "ocr"
    f = extract_fields(doc)
    for name in g.printed_fields(layout):
        assert f[name].value == t[name], (layout, name, f[name])
        assert f[name].confidence is not None and f[name].confidence_kind == "ocr_word_score_min"


def test_scanned_pdf_is_rasterised_and_read():
    t = g.truth(2)
    doc = read_document(g.scanned_pdf(g.make_image(t, "colon")))
    assert doc.source == "ocr"
    assert extract_fields(doc)["units_consumed"].value == t["units_consumed"]


def test_heavy_noise_never_produces_confident_wrong_values():
    t = g.truth(4)
    doc = read_document(g.to_png(g.degrade(g.make_image(t, "colon"), "noise", 1)))
    assert doc.mean_conf is not None and any("poor" in w for w in doc.warnings)
    for name, r in extract_fields(doc).items():
        if r.value is not None and name in t and r.value != t[name]:
            assert r.status != "ok", f"{name} wrong but marked ok: {r}"


def test_low_score_words_are_flagged_with_a_note():
    t = g.truth(4)
    f = extract_fields(read_document(g.to_png(g.degrade(g.make_image(t, "colon"), "noise", 1))))
    flagged = [r for r in f.values() if r.status in ("low_confidence", "ambiguous", "missing")]
    assert flagged
    assert all(r.confidence is not None for r in flagged if r.status == "low_confidence")
