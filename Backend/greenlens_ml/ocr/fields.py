"""Label-anchored field extraction.

Each field comes back with its value, the words it was read from, the OCR score for exactly those
words, alternatives if the bill is ambiguous, and a status: ok, low_confidence, ambiguous or missing.

`confidence` is Tesseract's per-word score (minimum over the value's words, scaled to 0-1), not a
probability. PDFs with a text layer skip OCR, so their confidence is None. Validation is separate
(validation.py).
"""
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any, List, Optional

from .. import config
from .engine import Line, OcrDocument, Word
from .numbers import NUM_TOKEN, ParsedNumber, parse_number

FILLER = r"(?:\s|[:=\-–—|.#]|\((?:kwh|units?|kw\s*h)\)|kwh|units?)*"
VALUE_AFTER = re.compile(r"^" + FILLER + r"(?P<num>" + NUM_TOKEN + r")(?![0-9,]|\.\d)", re.I)
ID_AFTER = re.compile(r"^(?:\s|[:=\-–—|.#])*(?P<id>[A-Za-z0-9][A-Za-z0-9\-/]{3,24})(?![A-Za-z0-9\-/])")

MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
MON = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
DATE_RE = re.compile(
    r"\b\d{4}-\d{2}-\d{2}\b"
    r"|\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b"
    r"|\b\d{1,2}[\s\-/]*" + MON + r"[\s\-/,]*\d{2,4}\b", re.I)
PERIOD_LABEL = re.compile(r"\b(?:(?:billing|bill|reading)\s*(?:period|cycle|dates?)|period|from)\b", re.I)
BILL_MONTH = re.compile(r"\b(?:bill(?:ing)?\s*month|bill\s*for|month)\b\s*[:\-]?\s*(?P<mon>" + MON +
                        r")[\s,\-/]*(?P<year>\d{4})\b", re.I)
HOME_WORDS = [("Independent House", r"independent[\s\-]*house"), ("Apartment", r"apartment|\bflat\b"),
              ("Bungalow", r"bungalow"), ("Villa", r"\bvilla\b"), ("Farmhouse", r"farm[\s\-]*house")]
AREA_RE = re.compile(
    r"\b(?P<label>carpet\s*area|built[\s\-]*up\s*area|floor\s*area|area)\b\s*[:\-=]?\s*"
    r"(?P<num>" + NUM_TOKEN + r")\s*(?P<unit>sq\.?\s*ft\.?|sqft|sft|square\s*feet|"
    r"sq\.?\s*m(?:eters?|etres?)?\b\.?|sqm|m2|m²)?", re.I)
SQM_TO_SQFT = 10.7639


@dataclass
class Candidate:
    value: Any
    words: List[Word]
    line: str
    priority: int
    notes: list = field(default_factory=list)
    suspicious: bool = False
    order: tuple = (0, 0)


@dataclass
class FieldResult:
    name: str
    value: Any = None
    status: str = "missing"
    confidence: Optional[float] = None
    confidence_kind: str = "none"
    source: str = "none"
    evidence: Optional[str] = None
    alternatives: list = field(default_factory=list)
    notes: list = field(default_factory=list)

    @property
    def needs_review(self) -> bool:
        return self.status != "ok"

    def to_dict(self) -> dict:
        d = dict(self.__dict__)
        d["needs_review"] = self.needs_review
        return d


def _word_conf(words: List[Word]) -> Optional[float]:
    cs = [w.conf for w in words if w.conf is not None]
    return min(cs) if cs else None


def _equal(a, b) -> bool:
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-9
    return str(a).strip().lower() == str(b).strip().lower()


def _resolve(name: str, cands: List[Candidate], source: str, label: str = "") -> FieldResult:
    res = FieldResult(name=name, source=source)
    if not cands:
        res.notes.append(f"No {label or name.replace('_', ' ')} found on the bill.")
        return res
    cands = sorted(cands, key=lambda c: (c.priority, c.order))
    best = cands[0]
    distinct = []
    for c in cands:
        if not any(_equal(c.value, d) for d in distinct):
            distinct.append(c.value)
    conf = _word_conf(best.words)
    res.value = best.value
    res.evidence = best.line[:110]
    res.notes.extend(best.notes)
    res.confidence = round(conf / 100.0, 2) if conf is not None else None
    res.confidence_kind = "ocr_word_score_min" if conf is not None else "not_applicable_text_layer"
    if len(distinct) > 1:
        res.status = "ambiguous"
        res.alternatives = [v for v in distinct if not _equal(v, best.value)]
        res.notes.append("The bill shows more than one possible value. Check which one is right.")
    elif best.suspicious:
        res.status = "low_confidence"
    elif conf is not None and conf < config.OCR_LOW_CONFIDENCE:
        res.status = "low_confidence"
        res.notes.append(f"The OCR engine was unsure about this text (word score {conf:.0f}/100).")
    else:
        res.status = "ok"
    return res


def _claim(claimed: list, line_idx: int, s: int, e: int) -> bool:
    if any(li == line_idx and s < ce and e > cs for li, cs, ce in claimed):
        return False
    claimed.append((line_idx, s, e))
    return True


def _column_candidate(lines: List[Line], li: int, label_words: List[Word], priority: int) -> Optional[Candidate]:
    """Table layout: header cell on one line, the number in the same column on a following line."""
    if not label_words:
        return None
    x0, x1 = min(w.x0 for w in label_words), max(w.x1 for w in label_words)
    pad = max(10.0, 0.3 * (x1 - x0))
    for nxt in lines[li + 1: li + 3]:
        if nxt.page != lines[li].page:
            break
        best = None
        for w in nxt.words:
            xc = (w.x0 + w.x1) / 2
            if x0 - pad <= xc <= x1 + pad:
                p = parse_number(w.text)
                if p and (best is None or abs(xc - (x0 + x1) / 2) < best[0]):
                    best = (abs(xc - (x0 + x1) / 2), w, p)
        if best:
            _, w, p = best
            return Candidate(p.value, [w], nxt.text, priority + 5, list(p.notes), p.suspicious,
                             (li, 0))
    return None


def _numeric(lines: List[Line], patterns: list, allow_column: bool = True) -> List[Candidate]:
    out, claimed = [], []
    for prio, rx in patterns:
        rx = re.compile(rx, re.I)
        for li, line in enumerate(lines):
            for m in rx.finditer(line.text):
                if not _claim(claimed, li, m.start(), m.end()):
                    continue
                mm = VALUE_AFTER.match(line.text[m.end():])
                p: Optional[ParsedNumber] = parse_number(mm.group("num")) if mm else None
                if p:
                    s, e = m.end() + mm.start("num"), m.end() + mm.end("num")
                    out.append(Candidate(p.value, line.words_in(s, e), line.text, prio,
                                         list(p.notes), p.suspicious, (li, m.start())))
                    # OCR can split one number into pieces ("31 939"). Offer the joined reading as a competing
                    # candidate so the field is reported as ambiguous instead of silently keeping a fragment.
                    tail = re.match(r"^((?:\s+\d+)+)(?![A-Za-z0-9])", line.text[e:]) if p.value == int(p.value) else None
                    if tail and "," not in mm.group("num"):
                        joined = parse_number(mm.group("num") + re.sub(r"\s+", "", tail.group(1)))
                        if joined:
                            out.append(Candidate(joined.value, line.words_in(s, e + tail.end()), line.text, prio + 1,
                                                 [f"The number may be split by spaces ('{mm.group('num')}{tail.group(1)}')."],
                                                 False, (li, m.start())))
                elif allow_column and prio <= 1:
                    c = _column_candidate(lines, li, line.words_in(m.start(), m.end()), prio)
                    if c:
                        out.append(c)
    return out


# --- individual fields ---------------------------------------------------------------------

UNITS = [(0, r"\bunits?\s*(?:consumed|used)\b"),
         (1, r"\b(?:total|net|billed)\s*(?:units?|consumption)\b"),
         (1, r"\b(?:energy|electricity|power)\s*(?:consumed|consumption|used)\b"),
         (1, r"\bkwh\s*(?:consumed|used)\b"),
         (3, r"\bconsumption\b")]
PREVIOUS = [(0, r"\b(?:previous|prev\.?|opening|last|old)\s*(?:meter\s*)?reading\b")]
CURRENT = [(0, r"\b(?:current|curr\.?|present|closing|new)\s*(?:meter\s*)?reading\b")]
CUSTOMER = re.compile(r"\b(?:consumer|customer|account|service|connection|ca)\s*(?:id|no\.?|number|num|#)(?![a-z])", re.I)


def _customer_id(lines: List[Line]) -> List[Candidate]:
    out = []
    for li, line in enumerate(lines):
        for m in CUSTOMER.finditer(line.text):
            mm = ID_AFTER.match(line.text[m.end():])
            if not mm:
                continue
            token = mm.group("id")
            if sum(ch.isdigit() for ch in token) < 3:
                continue
            s, e = m.end() + mm.start("id"), m.end() + mm.end("id")
            cand = Candidate(token.upper(), line.words_in(s, e), line.text, 0, [], False, (li, m.start()))
            # OCR often splits one long number into pieces ("800241 758"). If digit-only pieces follow on
            # the same line, prefer the joined number but keep the first piece as an alternative.
            tail = re.match(r"^((?:\s+\d+)+)(?![\w/\-])", line.text[e:])
            if token.isdigit() and tail:
                joined = token + re.sub(r"\s+", "", tail.group(1))
                cand = Candidate(joined, line.words_in(s, e + tail.end()), line.text, 0,
                                 [f"The number may be split by spaces on the bill ('{token}{tail.group(1)}')."], False,
                                 (li, m.start()))
                out.append(Candidate(token, line.words_in(s, e), line.text, 1, [], False, (li, m.start())))
            out.append(cand)
    return out


def parse_date(text: str):
    """Return (date | None, notes). Numeric dates are read day-first and flagged when that matters."""
    t = text.strip()
    notes = []
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", t)
    try:
        if m:
            return date(int(m[1]), int(m[2]), int(m[3])), notes
        m = re.match(r"^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$", t)
        if m:
            d, mo, y = int(m[1]), int(m[2]), int(m[3])
            y = y + 2000 if y < 100 else y
            if d <= 12 and mo <= 12 and d != mo:
                notes.append(f"'{t}' was read day-first (day {d}, month {mo}).")
            return date(y, mo, d), notes
        m = re.match(r"^(\d{1,2})[\s\-/]*(" + MON + r")[\s\-/,]*(\d{2,4})$", t, re.I)
        if m:
            y = int(m[3]); y = y + 2000 if y < 100 else y
            return date(y, MONTHS[m[2][:3].lower()], int(m[1])), notes
    except ValueError:
        return None, notes
    return None, notes


def _periods(lines: List[Line]):
    starts, ends = [], []
    for li, line in enumerate(lines):
        for m in PERIOD_LABEL.finditer(line.text):
            region_lines = [(line, m.end())] + ([(lines[li + 1], 0)] if li + 1 < len(lines) and lines[li + 1].page == line.page else [])
            for ln, offset in region_lines:
                found = [(d, parse_date(d.group())) for d in DATE_RE.finditer(ln.text, offset)]
                found = [(d, pd) for d, pd in found if pd[0]]
                if len(found) >= 2:
                    (d1, (v1, n1)), (d2, (v2, n2)) = found[0], found[1]
                    starts.append(Candidate(v1, ln.words_in(d1.start(), d1.end()), ln.text, 0, n1, False, (li, m.start())))
                    ends.append(Candidate(v2, ln.words_in(d2.start(), d2.end()), ln.text, 0, n2, False, (li, m.start())))
                    break
    return starts, ends


def _billing_month(lines: List[Line], starts: List[Candidate], ends: List[Candidate]):
    cands = []
    for li, line in enumerate(lines):
        m = BILL_MONTH.search(line.text)
        if m:
            mon = MONTHS[m.group("mon")[:3].lower()]
            cands.append(Candidate(f"{int(m.group('year')):04d}-{mon:02d}", line.words_in(m.start(), m.end()),
                                   line.text, 1, [], False, (li, m.start())))
    if ends:
        e = ends[0]
        cands.append(Candidate(f"{e.value.year:04d}-{e.value.month:02d}", e.words, e.line, 0,
                               ["Taken from the end of the billing period."], False, e.order))
    elif starts and not cands:
        s = starts[0]
        cands.append(Candidate(f"{s.value.year:04d}-{s.value.month:02d}", s.words, s.line, 2,
                               ["Taken from the start of the billing period."], False, s.order))
    return cands


def _area(lines: List[Line]) -> List[Candidate]:
    out = []
    for li, line in enumerate(lines):
        for m in AREA_RE.finditer(line.text):
            p = parse_number(m.group("num"))
            if not p:
                continue
            unit = (m.group("unit") or "").lower().replace(" ", "").replace(".", "")
            notes = list(p.notes)
            value, prio = p.value, 0
            if unit.startswith("sqm") or unit in ("m2", "m²") or unit.startswith("sqmeter") or unit.startswith("sqmetre"):
                value = round(p.value * SQM_TO_SQFT, 1)
                notes.append(f"Converted from {p.value:g} sq m to sq ft.")
            elif not unit:
                if m.group("label").lower() == "area":
                    continue  # bare "Area: 12" with no unit is too ambiguous to use
                prio = 2
                notes.append("No unit printed next to the area; assumed square feet.")
            out.append(Candidate(value, line.words_in(m.start("num"), m.end("num")), line.text, prio,
                                 notes, p.suspicious, (li, m.start())))
    return out


def _home_type(lines: List[Line]) -> List[Candidate]:
    out = []
    for li, line in enumerate(lines):
        for label, rx in HOME_WORDS:
            m = re.search(rx, line.text, re.I)
            if m:
                out.append(Candidate(label, line.words_in(m.start(), m.end()), line.text, 0,
                                     [f"Matched the word '{m.group()}' in the bill text; bills rarely state the housing type."],
                                     True, (li, m.start())))
    return out


def extract_fields(doc: OcrDocument) -> dict:
    lines, src = doc.lines, doc.source
    starts, ends = _periods(lines)
    fields = {
        "customer_id": _resolve("customer_id", _customer_id(lines), src, "customer / consumer number"),
        "units_consumed": _resolve("units_consumed", _numeric(lines, UNITS), src, "units consumed"),
        "previous_reading": _resolve("previous_reading", _numeric(lines, PREVIOUS), src, "previous meter reading"),
        "current_reading": _resolve("current_reading", _numeric(lines, CURRENT), src, "current meter reading"),
        "period_start": _resolve("period_start", starts, src, "billing period start"),
        "period_end": _resolve("period_end", ends, src, "billing period end"),
        "billing_month": _resolve("billing_month", _billing_month(lines, starts, ends), src, "billing month"),
        "carpet_area": _resolve("carpet_area", _area(lines), src, "carpet area"),
        "home_type": _resolve("home_type", _home_type(lines), src, "housing type"),
    }
    for key in ("period_start", "period_end"):  # dates serialise as ISO strings
        if fields[key].value is not None:
            fields[key].value = fields[key].value.isoformat()
        fields[key].alternatives = [a.isoformat() for a in fields[key].alternatives]
    # a "suspicious" flag on home_type means "please confirm", not "OCR is unsure"
    ht = fields["home_type"]
    if ht.status == "low_confidence":
        ht.status = "ambiguous"
    return fields
