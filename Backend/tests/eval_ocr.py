"""Measure field-level extraction quality on synthetic bills with known ground truth.

    TESSERACT_CMD=... python tests/eval_ocr.py [--n 10] [--out tests/results/ocr_eval.json]

Reports, per input form: field accuracy, the share of ALL fields that were wrong yet labelled
"ok" (the dangerous failure: a silent error), how many wrong values were flagged for review, and
the mean OCR score of correct vs wrong fields. These are synthetic layouts - treat the numbers as
a regression benchmark, not as accuracy on real utility bills.
"""
import argparse
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import billgen as g  # noqa: E402
from greenlens_ml.ocr import OcrUnavailable, extract_fields, read_document  # noqa: E402

FORMS = ["pdf_text", "scanned_pdf", "png_clean", "png_blur", "png_rotate", "png_lowres", "png_noise", "jpeg_q40"]


def render(form, t, layout, seed):
    if form == "pdf_text":
        return g.make_pdf(t, layout)
    img = g.make_image(t, layout)
    if form == "scanned_pdf":
        return g.scanned_pdf(img)
    if form == "png_clean":
        return g.to_png(img)
    if form == "jpeg_q40":
        return g.to_jpeg(img, 40)
    return g.to_png(g.degrade(img, form.split("_")[1], seed))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--out", default=str(Path(__file__).parent / "results" / "ocr_eval.json"))
    a = ap.parse_args()
    stats = {f: defaultdict(list) for f in FORMS}
    records = []
    for form in FORMS:
        for layout in g.LAYOUTS:
            for seed in range(1, a.n + 1):
                t = g.truth(seed)
                try:
                    fields = extract_fields(read_document(render(form, t, layout, seed)))
                except OcrUnavailable as e:
                    sys.exit(f"OCR unavailable: {e}")
                ok_doc = True
                for name in g.printed_fields(layout):
                    r = fields[name]
                    correct = r.value == t[name]
                    ok_doc &= correct
                    s = stats[form]
                    records.append({"form": form, "conf": r.confidence, "correct": correct, "status": r.status})
                    s["fields"].append(1)
                    s["correct"].append(int(correct))
                    s["missing"].append(int(r.value is None))
                    s["silent_wrong"].append(int((not correct) and r.status == "ok"))
                    s["wrong"].append(int(not correct))
                    s["wrong_flagged"].append(int((not correct) and r.status != "ok"))
                    if r.confidence is not None:
                        (s["conf_correct"] if correct else s["conf_wrong"]).append(r.confidence)
                    s["flagged_but_right"].append(int(correct and r.status != "ok"))
                stats[form]["docs_all_correct"].append(int(ok_doc))
                stats[form]["docs"].append(1)
    out, header = {}, f"{'form':12}{'field acc':>10}{'silent err':>12}{'wrong flagged':>15}{'flagged-but-right':>19}{'docs all ok':>13}{'score ok/wrong':>16}"
    print(header)
    for f in FORMS:
        s = stats[f]; n = sum(s["fields"]); wrong = sum(s["wrong"])
        r = {"fields": n, "field_accuracy": sum(s["correct"]) / n, "missing_rate": sum(s["missing"]) / n,
             "silent_error_rate": sum(s["silent_wrong"]) / n,
             "wrong_values_flagged_share": (sum(s["wrong_flagged"]) / wrong) if wrong else None,
             "right_values_flagged_share": sum(s["flagged_but_right"]) / max(1, sum(s["correct"])),
             "documents": sum(s["docs"]), "documents_all_fields_correct": sum(s["docs_all_correct"]) / sum(s["docs"]),
             "mean_score_correct": statistics.fmean(s["conf_correct"]) if s["conf_correct"] else None,
             "mean_score_wrong": statistics.fmean(s["conf_wrong"]) if s["conf_wrong"] else None}
        out[f] = r
        sc = "n/a" if r["mean_score_correct"] is None else f"{r['mean_score_correct']:.2f}/" + (f"{r['mean_score_wrong']:.2f}" if r["mean_score_wrong"] is not None else "-")
        wf = "-" if r["wrong_values_flagged_share"] is None else f"{r['wrong_values_flagged_share']:.0%}"
        print(f"{f:12}{r['field_accuracy']:>10.1%}{r['silent_error_rate']:>12.1%}{wf:>15}{r['right_values_flagged_share']:>19.1%}{r['documents_all_fields_correct']:>13.0%}{sc:>16}")
    print("\nThreshold sweep over OCR'd inputs (word score below T => flagged):")
    print(f"{'T':>5}{'silent errors':>15}{'right values flagged':>23}")
    ocr_recs = [x for x in records if x["conf"] is not None]
    sweep = {}
    for T in (0.5, 0.6, 0.7, 0.8, 0.9, 0.95):
        def flagged(x):
            if x["status"] in ("ambiguous", "missing"):
                return True
            return x["conf"] < T
        silent = sum(1 for x in ocr_recs if not x["correct"] and not flagged(x))
        right_flag = sum(1 for x in ocr_recs if x["correct"] and flagged(x))
        sweep[str(T)] = {"silent_errors": silent / len(ocr_recs), "right_flagged": right_flag / max(1, sum(x["correct"] for x in ocr_recs))}
        print(f"{T:>5}{silent / len(ocr_recs):>15.2%}{sweep[str(T)]['right_flagged']:>23.1%}")
    out["_threshold_sweep"] = sweep
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps({"synthetic": True, "bills_per_form": a.n * len(g.LAYOUTS), "results": out}, indent=2))
    print("written", a.out)


if __name__ == "__main__":
    main()
