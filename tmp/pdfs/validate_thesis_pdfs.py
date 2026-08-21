from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader


def inspect_pdf(path: Path) -> dict[str, object]:
    reader = PdfReader(path)
    page_texts: list[str] = []
    link_count = 0

    for page in reader.pages:
        page_texts.append(page.extract_text() or "")
        for annotation_ref in page.get("/Annots", []):
            annotation = annotation_ref.get_object()
            if annotation.get("/Subtype") == "/Link":
                link_count += 1

    full_text = "\n".join(page_texts)
    normalized_text = re.sub(r"\s+", " ", full_text).strip()
    reference_placeholders = re.findall(
        r"\b(?:Figure|Table|Section|Chapter|Equation|Theorem)\s+\?\?",
        full_text,
        flags=re.IGNORECASE,
    )
    citation_placeholders = re.findall(r"\[\s*\?\?\s*\]", full_text)

    return {
        "path": str(path),
        "pages": len(reader.pages),
        "encrypted": reader.is_encrypted,
        "title": (reader.metadata or {}).get("/Title"),
        "producer": (reader.metadata or {}).get("/Producer"),
        "named_destinations": len(reader.named_destinations),
        "link_annotations": link_count,
        "empty_text_pages": [index + 1 for index, text in enumerate(page_texts) if not text.strip()],
        "bibliography_pages": [
            index + 1 for index, text in enumerate(page_texts) if "Bibliography" in text
        ],
        "bibliography_marker_present": "Pipeline Test Marker" in full_text,
        "reference_placeholders": reference_placeholders,
        "citation_placeholders": citation_placeholders,
        "normalized_text_sha256": hashlib.sha256(normalized_text.encode("utf-8")).hexdigest(),
        "normalized_text_characters": len(normalized_text),
    }


results = [inspect_pdf(Path(argument).resolve()) for argument in sys.argv[1:]]
print(json.dumps(results, ensure_ascii=False, indent=2))
