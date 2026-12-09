"""Turn an uploaded bill (PDF or image) into positioned words with per-word confidence.

* PDF with a text layer  -> words from PyMuPDF, confidence is None (no OCR happened).
* Scanned PDF / image    -> rasterised/decoded, then Tesseract; confidence is Tesseract's 0-100 word score.
* Tesseract missing      -> OcrUnavailable. We never fall back to invented values.
"""
import io
import os
import statistics
from dataclasses import dataclass, field
from typing import List, Optional

import fitz  # PyMuPDF
from PIL import Image, ImageOps

from .. import config

Image.MAX_IMAGE_PIXELS = config.MAX_IMAGE_PIXELS

try:  # pytesseract is a thin wrapper; the binary may still be absent
    import pytesseract
    from pytesseract import Output
    if os.getenv("TESSERACT_CMD"):
        pytesseract.pytesseract.tesseract_cmd = os.environ["TESSERACT_CMD"]
except Exception:  # pragma: no cover
    pytesseract = None


class UnsupportedFile(ValueError):
    pass


class OcrUnavailable(RuntimeError):
    pass


@dataclass
class Word:
    text: str
    conf: Optional[float]          # 0-100 Tesseract score, or None for PDF text-layer words
    x0: float
    y0: float
    x1: float
    y1: float
    page: int
    line_key: Optional[tuple] = None


@dataclass
class Line:
    page: int
    words: List[Word]
    text: str = ""
    spans: list = field(default_factory=list)  # (start, end, Word) over `text`

    def __post_init__(self):
        self.words.sort(key=lambda w: w.x0)
        parts, pos = [], 0
        for w in self.words:
            self.spans.append((pos, pos + len(w.text), w))
            parts.append(w.text)
            pos += len(w.text) + 1
        self.text = " ".join(parts)

    def words_in(self, start: int, end: int) -> List[Word]:
        return [w for s, e, w in self.spans if s < end and e > start]


@dataclass
class OcrDocument:
    words: List[Word]
    source: str                    # "pdf_text" | "ocr" | "mixed"
    pages: int
    warnings: list
    mean_conf: Optional[float]
    engine: dict
    lines: List[Line] = field(default_factory=list)


def tesseract_version() -> Optional[str]:
    if pytesseract is None:
        return None
    try:
        return str(pytesseract.get_tesseract_version())
    except Exception:
        return None


def _sniff(data: bytes) -> str:
    if data[:5] == b"%PDF-":
        return "pdf"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image"
    if data[:3] == b"\xff\xd8\xff":
        return "image"
    raise UnsupportedFile("Unsupported file type. Upload a PDF, JPG or PNG bill.")


def _ocr_image(img: Image.Image, page: int) -> List[Word]:
    if pytesseract is None or tesseract_version() is None:
        raise OcrUnavailable("Tesseract OCR is not installed on this service, so image bills cannot be read.")
    img = ImageOps.exif_transpose(img).convert("L")
    if img.width < config.MIN_OCR_WIDTH_PX:
        scale = config.MIN_OCR_WIDTH_PX / img.width
        img = img.resize((config.MIN_OCR_WIDTH_PX, max(1, int(img.height * scale))), Image.LANCZOS)
    img = ImageOps.autocontrast(img)
    try:
        d = pytesseract.image_to_data(img, lang="eng", config=config.TESSERACT_CONFIG,
                                      output_type=Output.DICT, timeout=config.TESSERACT_TIMEOUT_S)
    except RuntimeError as e:  # pytesseract raises RuntimeError on timeout
        raise OcrUnavailable(f"OCR timed out: {e}")
    words = []
    for i, text in enumerate(d["text"]):
        text = (text or "").strip()
        conf = float(d["conf"][i])
        if not text or conf < 0:   # -1 marks layout rows, not words
            continue
        x, y, w, h = d["left"][i], d["top"][i], d["width"][i], d["height"][i]
        key = (page, d["block_num"][i], d["par_num"][i], d["line_num"][i])
        words.append(Word(text, conf, x, y, x + w, y + h, page, key))
    return words


def read_document(data: bytes) -> OcrDocument:
    if not data:
        raise UnsupportedFile("The uploaded file is empty.")
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise UnsupportedFile(f"File is larger than {config.MAX_UPLOAD_BYTES // (1024 * 1024)} MB.")
    kind = _sniff(data)
    words: List[Word] = []
    sources, warnings = set(), []
    pages = 0

    if kind == "pdf":
        try:
            doc = fitz.open(stream=data, filetype="pdf")
        except Exception as e:
            raise UnsupportedFile(f"Could not open the PDF: {e}")
        if doc.needs_pass:
            raise UnsupportedFile("The PDF is password protected.")
        if doc.page_count > config.MAX_PDF_PAGES:
            warnings.append(f"Only the first {config.MAX_PDF_PAGES} pages were read.")
        for pno in range(min(doc.page_count, config.MAX_PDF_PAGES)):
            page = doc[pno]
            pages += 1
            raw = page.get_text("words")
            if sum(len(w[4]) for w in raw) >= config.MIN_TEXT_LAYER_CHARS:
                sources.add("pdf_text")
                for x0, y0, x1, y1, text, *_ in raw:
                    if text.strip():
                        words.append(Word(text.strip(), None, x0, y0, x1, y1, pno))
            else:  # scanned page: rasterise then OCR
                sources.add("ocr")
                pix = page.get_pixmap(dpi=config.PDF_RASTER_DPI, alpha=False)
                img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                words.extend(_ocr_image(img, pno))
    else:
        try:
            img = Image.open(io.BytesIO(data))
            img.load()
        except Exception as e:
            raise UnsupportedFile(f"Could not decode the image: {e}")
        pages = 1
        sources.add("ocr")
        if img.width < 600:
            warnings.append("The image is low resolution; text may be misread. A sharper photo or scan helps.")
        words = _ocr_image(img, 0)

    confs = [w.conf for w in words if w.conf is not None]
    mean_conf = round(statistics.fmean(confs), 1) if confs else None
    if mean_conf is not None and mean_conf < config.OCR_POOR_QUALITY_MEAN:
        warnings.append("Overall OCR quality is poor (average word score "
                        f"{mean_conf:.0f}/100). Re-uploading a clearer image is recommended.")
    if not words:
        warnings.append("No text could be read from this file.")
    source = "mixed" if len(sources) > 1 else (next(iter(sources)) if sources else "ocr")
    document = OcrDocument(words, source, pages, warnings, mean_conf,
                           {"tesseract": tesseract_version() if "ocr" in sources else None,
                            "pymupdf": fitz.VersionBind})
    document.lines = build_lines(words)
    return document


def build_lines(words: List[Word]) -> List[Line]:
    """Group words into text lines.

    Tesseract words carry a line id (robust to slight skew). Text-layer words are clustered by
    vertical position so label and value cells on the same row end up in one line.
    """
    lines: List[Line] = []
    for page in sorted({w.page for w in words}):
        pw = [w for w in words if w.page == page]
        keyed = [w for w in pw if w.line_key is not None]
        unkeyed = [w for w in pw if w.line_key is None]
        groups = {}
        for w in keyed:
            groups.setdefault(w.line_key, []).append(w)
        lines.extend(Line(page, ws) for ws in groups.values())
        if unkeyed:
            hs = [w.y1 - w.y0 for w in unkeyed if w.y1 > w.y0]
            tol = 0.6 * (statistics.median(hs) if hs else 10)
            unkeyed.sort(key=lambda w: ((w.y0 + w.y1) / 2, w.x0))
            current, cy = [], None
            for w in unkeyed:
                yc = (w.y0 + w.y1) / 2
                if cy is None or abs(yc - cy) <= tol:
                    current.append(w)
                    cy = yc if cy is None else (cy * (len(current) - 1) + yc) / len(current)
                else:
                    lines.append(Line(page, current))
                    current, cy = [w], yc
            if current:
                lines.append(Line(page, current))
    lines.sort(key=lambda l: (l.page, statistics.fmean((w.y0 + w.y1) / 2 for w in l.words)))
    return lines
