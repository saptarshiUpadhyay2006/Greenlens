import fitz
import pytest
from greenlens_ml.ocr import UnsupportedFile, extract_fields, read_document
from greenlens_ml.ocr.engine import OcrUnavailable
import billgen as g


def pdf(text: str) -> bytes:
    d = fitz.open(); p = d.new_page()
    y = 60
    # a realistic bill has a header; it also keeps the page above the "has a text layer" threshold
    text = "STATE ELECTRICITY DISTRIBUTION COMPANY LIMITED - TAX INVOICE\n" + text
    for line in text.split("\n"):
        p.insert_text((50, y), line, fontsize=12); y += 20
    return d.tobytes()


def fields(text):
    return extract_fields(read_document(pdf(text)))


@pytest.mark.parametrize("layout", g.LAYOUTS)
def test_text_pdf_all_layouts_exact(layout):
    t = g.truth(3)
    f = extract_fields(read_document(g.make_pdf(t, layout)))
    for name in g.printed_fields(layout):
        assert f[name].value == t[name], (layout, name, f[name])
        assert f[name].status == "ok"
        assert f[name].confidence is None and f[name].confidence_kind == "not_applicable_text_layer"


def test_title_line_is_not_mistaken_for_customer_id():
    f = fields("ELECTRICITY BILL\nName: R Sen\nConsumer No: 100245879\nUnits Consumed: 412")
    assert f["customer_id"].value == "100245879"


def test_thousands_separator_is_not_truncated():
    assert fields("Consumer No: 100245879\nUnits Consumed: 1,250")["units_consumed"].value == 1250.0


def test_genuine_zero_units_is_kept_not_replaced():
    f = fields("Consumer No: 100245879\nUnits Consumed: 0")
    assert f["units_consumed"].value == 0.0 and f["units_consumed"].status == "ok"


def test_missing_fields_stay_missing_never_invented():
    f = fields("Meeting agenda for Tuesday.")
    for name in ("customer_id", "units_consumed", "carpet_area", "billing_month", "home_type"):
        assert f[name].value is None and f[name].status == "missing", name


def test_conflicting_values_are_ambiguous_with_alternatives():
    f = fields("Consumer No: 100245879\nUnits Consumed: 412\nTotal Consumption: 421")
    r = f["units_consumed"]
    assert r.status == "ambiguous" and r.value == 412.0 and r.alternatives == [421.0]


def test_same_value_twice_is_not_ambiguous():
    f = fields("Units Consumed: 412\nBilled Units: 412")
    assert f["units_consumed"].status == "ok"


def test_ocr_confusable_characters_need_review():
    f = fields("Consumer No: 100245879\nBilling statement for the month\nUnits Consumed: 4l2")
    assert f["units_consumed"].value == 412.0 and f["units_consumed"].status == "low_confidence"
    assert any("look like digits" in n for n in f["units_consumed"].notes)


def test_area_in_square_metres_is_converted_with_a_note():
    f = fields("Built-up Area : 85 sq m")
    assert f["carpet_area"].value == pytest.approx(914.9, abs=0.1)
    assert any("Converted" in n for n in f["carpet_area"].notes)


def test_bare_area_without_unit_is_ignored():
    assert fields("Service Area: 12")["carpet_area"].status == "missing"


def test_home_type_keyword_always_needs_confirmation():
    f = fields("Flat 4B, Rose Villa Road\nConsumer No: 100245879")
    assert f["home_type"].status == "ambiguous"  # 'flat' and 'villa' both appear


def test_numeric_dates_read_day_first_and_say_so():
    f = fields("Billing Period: 05/10/2026 to 04/11/2026")
    assert f["period_start"].value == "2026-10-05" and f["period_end"].value == "2026-11-04"
    assert f["billing_month"].value == "2026-11"
    assert any("day-first" in n for n in f["period_start"].notes)


def test_unsupported_and_empty_files_are_rejected():
    with pytest.raises(UnsupportedFile):
        read_document(b"not a real file")
    with pytest.raises(UnsupportedFile):
        read_document(b"")


def test_number_split_by_spaces_is_ambiguous_not_truncated():
    f = fields("Consumer No: 100245879\nPrevious Reading: 31 939\nCurrent Reading: 32 351")
    r = f["previous_reading"]
    assert r.status == "ambiguous" and r.value == 31.0 and r.alternatives == [31939.0]


def test_trailing_text_after_number_is_not_treated_as_a_split():
    assert fields("Consumer No: 100245879\nUnits Consumed: 412 kWh")["units_consumed"].status == "ok"
