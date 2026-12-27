import pytest

from ml.materials import MaterialError, read_material


def make_pdf(path, pages):
    """A tiny PDF with one line of Latin text on every page."""
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""]
    kids = []
    for text in pages:
        stream = f"BT /F1 12 Tf 50 700 Td ({text}) Tj ET"
        n = len(objects) + 1
        kids.append(f"{n} 0 R")
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents {n + 1} 0 R "
                       "/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>")
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(kids)} >>"
    out, offsets = "%PDF-1.4\n", []
    for i, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{body}\nendobj\n"
    start = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets)
    out += f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF"
    path.write_bytes(out.encode("latin-1"))
    return path


def test_pdf_pages(tmp_path):
    path = make_pdf(tmp_path / "a.pdf", ["The discriminant shows the number of roots", "Vieta formulas"])
    parts = read_material(path)
    assert [(p.place, p.text) for p in parts] == [
        ("page 1", "The discriminant shows the number of roots"), ("page 2", "Vieta formulas"),
    ]


def test_empty_page_does_not_move_the_numbers(tmp_path):
    parts = read_material(make_pdf(tmp_path / "a.pdf", ["The discriminant shows the number of roots", "", "Vieta sum"]))
    assert [p.number for p in parts] == [1, 3]


def test_scan_gives_a_clear_error(tmp_path):
    with pytest.raises(MaterialError, match="scan"):
        read_material(make_pdf(tmp_path / "scan.pdf", ["", "", "7"]))


def test_docx_headings_and_tables(tmp_path):
    from docx import Document

    doc = Document()
    doc.add_heading("Фотосинтез", 1)
    doc.add_paragraph("Растения выделяют кислород.")
    table = doc.add_table(rows=1, cols=2)
    table.cell(0, 0).text, table.cell(0, 1).text = "Свет", "нужен"
    doc.add_heading("Дыхание", 1)
    doc.add_paragraph("Клетки используют кислород.")
    doc.save(tmp_path / "a.docx")
    parts = read_material(tmp_path / "a.docx")
    assert [p.place for p in parts] == ["section 1", "section 2"]
    assert "Свет | нужен" in parts[0].text and "Дыхание" in parts[1].text


def test_pptx_slides_with_notes(tmp_path):
    from pptx import Presentation

    show = Presentation()
    for title, body in (("Корни", "D = b² - 4ac"), ("Виет", "Сумма корней")):
        slide = show.slides.add_slide(show.slide_layouts[1])
        slide.shapes.title.text, slide.placeholders[1].text = title, body
    show.slides[1].notes_slide.notes_text_frame.text = "Спросить про знак"
    show.save(tmp_path / "a.pptx")
    parts = read_material(tmp_path / "a.pptx")
    assert [p.place for p in parts] == ["slide 1", "slide 2"]
    assert "D = b² - 4ac" in parts[0].text and "Спросить про знак" in parts[1].text


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "cp1251", "utf-16"])
def test_txt_encodings(tmp_path, encoding):
    (tmp_path / "a.txt").write_text("Теорема Виета\n\nСумма корней", encoding=encoding)
    assert read_material(tmp_path / "a.txt")[0].text == "Теорема Виета\nСумма корней"


def test_markdown_sections(tmp_path):
    (tmp_path / "a.md").write_text("# Алгебра\n\n## Корни\nДискриминант.\n\n## Виет\nСумма корней.", encoding="utf-8")
    texts = [p.text for p in read_material(tmp_path / "a.md")]
    assert texts == ["Алгебра\nКорни\nДискриминант.", "Виет\nСумма корней."]


def test_long_text_is_cut_into_sections(tmp_path):
    (tmp_path / "a.txt").write_text("\n\n".join(["слово " * 200] * 10), encoding="utf-8")
    parts = read_material(tmp_path / "a.txt")
    assert len(parts) == 5 and sum(p.text.count("слово") for p in parts) == 2000


@pytest.mark.parametrize(("name", "content", "message"), [
    ("a.pdf", b"not a pdf", "damaged"), ("a.docx", b"not a docx", "damaged"), ("a.pptx", b"PK", "damaged"),
    ("a.xlsx", b"x", "not supported"), ("a.txt", b"  \n", "no text"),
])
def test_unusable_files(tmp_path, name, content, message):
    (tmp_path / name).write_bytes(content)
    with pytest.raises(MaterialError, match=message):
        read_material(tmp_path / name)


def test_too_large_file(tmp_path, monkeypatch):
    monkeypatch.setattr("ml.materials.MAX_BYTES", 3)
    (tmp_path / "a.txt").write_text("текст")
    with pytest.raises(MaterialError, match="20 MB"):
        read_material(tmp_path / "a.txt")
