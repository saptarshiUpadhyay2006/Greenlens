"""Strict number parsing for OCR output.

Design rule: never silently "fix" a reading. If a token needs OCR-confusion repair
(e.g. "4l2" -> 412) it is parsed but flagged `suspicious`, so the UI makes the user confirm it.
"""
import re
from dataclasses import dataclass, field
from typing import Optional

CONFUSABLE = {"O": "0", "o": "0", "I": "1", "l": "1", "|": "1", "S": "5", "B": "8"}
NUM_TOKEN = r"[0-9OolI|SB](?:[0-9OolI|SB,]*[0-9OolI|SB])?(?:\.[0-9OolI|SB]+)?"

_PLAIN = re.compile(r"^\d+(?:\.\d+)?$")
_WESTERN = re.compile(r"^\d{1,3}(?:,\d{3})+(?:\.\d+)?$")
_INDIAN = re.compile(r"^\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?$")


@dataclass
class ParsedNumber:
    value: float
    raw: str
    suspicious: bool = False
    notes: list = field(default_factory=list)


def parse_number(raw: str) -> Optional[ParsedNumber]:
    """Parse '1,250', '1,25,000', '412.5'. Returns None when it is not safely a number."""
    token = raw.strip().strip(".,;:()[]")
    if not token or not any(c.isdigit() for c in token):
        return None
    notes, suspicious = [], False
    if any(c in CONFUSABLE for c in token):
        letters = [c for c in token if c in CONFUSABLE]
        digits = [c for c in token if c.isdigit()]
        if len(letters) > len(digits):
            return None
        token = "".join(CONFUSABLE.get(c, c) for c in token)
        suspicious = True
        notes.append(f"Characters {sorted(set(letters))} look like digits; read as '{token}'. Please check.")
    if _PLAIN.match(token):
        pass
    elif _WESTERN.match(token) or _INDIAN.match(token):
        token = token.replace(",", "")
    else:
        return None  # e.g. '1,2' or '12,34' - grouping is not valid, do not guess
    try:
        return ParsedNumber(float(token), raw, suspicious, notes)
    except ValueError:
        return None
