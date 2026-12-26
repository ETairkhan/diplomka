"""Text of a subject material: PDF, DOCX, PPTX, TXT or MD (FR-3.4, FR-3.5).

A file becomes a list of parts. A part knows where it is in the file, so a topic or a mistake can refer
to it: a page of a PDF, a slide of a PPTX, a section of a DOCX or MD (these formats do not store pages).
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

FORMATS = (".pdf", ".docx", ".pptx", ".txt", ".md")
MAX_BYTES = 20 * 1024 * 1024       # FR-3.4
MIN_LETTERS_PER_PAGE = 5           # a PDF with less text on average is a scan
SECTION_CHARS = 3000               # a longer section without headings is cut at a paragraph


class MaterialError(ValueError):
    """The file can not be used. The message is shown to the teacher."""


@dataclass(frozen=True)
class Part:
    number: int             # from 1, unique in the file
    kind: str               # page, slide or section
    text: str

    @property
    def place(self) -> str:
        return f"{self.kind} {self.number}"


def _clean(text: str) -> str:
    text = text.replace("\x00", "").replace("\u00ad", "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\u00a0]+", " ", text)
    return re.sub(r"\s*\n\s*\n\s*", "\n\n", text).strip()


def _letters(text: str) -> int:
    return sum(c.isalpha() for c in text)


def _read_pdf(path: Path) -> list[Part]:
    from pypdf import PdfReader

    reader = PdfReader(path)
    if reader.is_encrypted and not reader.decrypt(""):
        raise MaterialError("The PDF is protected with a password. Upload a file without a password.")
    # "intelli-\ngent" at the end of a line is one word
    texts = [
        re.sub(r"([a-zа-яё])-\n([a-zа-яё])", r"\1\2", _clean(page.extract_text() or "")) for page in reader.pages
    ]
    if _letters("".join(texts)) < MIN_LETTERS_PER_PAGE * max(len(texts), 1):
        raise MaterialError("The PDF has no text layer: it looks like a scan. Upload a PDF with selectable text.")
    return [Part(i, "page", text) for i, text in enumerate(texts, 1)]


def _shape_texts(shapes) -> list[str]:
    texts = []
    for shape in shapes:
        if hasattr(shape, "shapes"):                              # a group of shapes
            texts += _shape_texts(shape.shapes)
        elif getattr(shape, "has_table", False):
            texts += [" | ".join(cell.text for cell in row.cells) for row in shape.table.rows]
        elif shape.has_text_frame:
            texts.append(shape.text_frame.text)
    return texts


def _read_pptx(path: Path) -> list[Part]:
    from pptx import Presentation

    parts = []
    for i, slide in enumerate(Presentation(str(path)).slides, 1):
        texts = _shape_texts(slide.shapes)
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            texts.append(slide.notes_slide.notes_text_frame.text)
        parts.append(Part(i, "slide", _clean("\n".join(t for t in texts if t.strip()))))
    return parts


def _sections(paragraphs: list[tuple[str, bool]]) -> list[Part]:
    """[(text, is it a heading)] -> sections. A heading or a too long section starts a new one."""
    sections: list[list[str]] = [[]]
    only_headings = True
    for text, heading in paragraphs:
        size = sum(map(len, sections[-1]))
        if sections[-1] and ((heading and not only_headings) or (size and size + len(text) > SECTION_CHARS)):
            sections.append([])
            only_headings = True
        sections[-1].append(text)
        only_headings = only_headings and heading
    return [Part(i, "section", _clean("\n".join(s))) for i, s in enumerate(sections, 1)]


def _read_docx(path: Path) -> list[Part]:
    from docx import Document
    from docx.table import Table

    paragraphs = []
    for block in Document(str(path)).iter_inner_content():        # paragraphs and tables in their order
        if isinstance(block, Table):
            paragraphs += [(" | ".join(cell.text for cell in row.cells), False) for row in block.rows]
        elif block.text.strip():
            style = (block.style.name if block.style is not None else "") or ""
            paragraphs.append((block.text, style.startswith(("Heading", "Title"))))
    return _sections(paragraphs)


def _read_text(path: Path) -> list[Part]:
    raw = path.read_bytes()
    encodings = ("utf-16",) if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1251")
    for encoding in encodings:
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise MaterialError("The encoding of the text file is unknown. Save it as UTF-8.")
    markdown = path.suffix.lower() == ".md"
    blocks = [b for b in re.split(r"\n\s*\n|\n(?=#{1,6} )", text.replace("\r\n", "\n")) if b.strip()]
    paragraphs = []
    for block in blocks:
        first, _, rest = block.strip().partition("\n")
        if markdown and re.match(r"#{1,6} ", first):
            paragraphs.append((first.lstrip("# "), True))
            block = rest
        if block.strip():
            paragraphs.append((block, False))
    return _sections(paragraphs)


READERS = {".pdf": _read_pdf, ".docx": _read_docx, ".pptx": _read_pptx, ".txt": _read_text, ".md": _read_text}


def read_material(path) -> list[Part]:
    """Return the parts that have text. Raises MaterialError when the file can not be used."""
    path = Path(path)
    reader = READERS.get(path.suffix.lower())
    if reader is None:
        name = path.suffix or "without extension"
        raise MaterialError(f"The format {name} is not supported. Use {', '.join(FORMATS)}.")
    if path.stat().st_size > MAX_BYTES:
        raise MaterialError("The file is larger than 20 MB.")
    try:
        parts = reader(path)
    except MaterialError:
        raise
    except Exception as e:      # the readers raise many different errors for a damaged file
        raise MaterialError(f"The file is damaged or is not a real {path.suffix.lower()} file.") from e
    parts = [p for p in parts if p.text]
    if not _letters("".join(p.text for p in parts)):
        raise MaterialError("There is no text in the file.")
    return parts
