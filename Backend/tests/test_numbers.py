import pytest
from greenlens_ml.ocr.numbers import parse_number


@pytest.mark.parametrize("raw,value", [("412", 412.0), ("1,250", 1250.0), ("1,25,000", 125000.0),
                                       ("412.5", 412.5), ("0", 0.0), ("(412)", 412.0), ("412.", 412.0)])
def test_valid(raw, value):
    p = parse_number(raw)
    assert p and p.value == value and not p.suspicious


@pytest.mark.parametrize("raw", ["", "abc", "1,2", "12,34", "1,2345", "--", "SB", "Bill"])
def test_rejected_instead_of_guessed(raw):
    assert parse_number(raw) is None


def test_ocr_confusable_digits_are_flagged_not_silent():
    p = parse_number("4l2")
    assert p and p.value == 412.0 and p.suspicious and p.notes
    p = parse_number("1O5")
    assert p and p.value == 105.0 and p.suspicious


def test_mostly_letters_is_not_a_number():
    assert parse_number("OIl1") is None  # more confusable letters than digits
