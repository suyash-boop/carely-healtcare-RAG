"""Turns a file into sections: (heading path, text, page). Headings are kept so chunks can
say where they came from ("Diabetes care > Checking your sugar at home").

- Markdown and plain text: headings are lines starting with '#'.
- PDF (pdfminer.six): a line set in a clearly larger font than the body, and short, is a
  heading. Scanned PDFs and photos have no text layer; they are reported as unsupported.
"""

import io
import re
from collections import Counter
from dataclasses import dataclass, field

TEXT_TYPES = {"text/markdown", "text/plain", "text/x-markdown"}
PDF_TYPE = "application/pdf"


class UnsupportedDocument(Exception):
    """The file has no text we can read (a photo, or a scanned PDF)."""


@dataclass
class Section:
    headings: list[str]
    text: str
    page: int | None = None

    @property
    def heading_path(self) -> str | None:
        return " > ".join(self.headings) or None


@dataclass
class Parsed:
    title: str | None
    sections: list[Section] = field(default_factory=list)


_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")


def parse_markdown(text: str) -> Parsed:
    stack: list[tuple[int, str]] = []
    title: str | None = None
    sections: list[Section] = []
    buf: list[str] = []

    def flush() -> None:
        body = "\n".join(buf).strip()
        if body:
            sections.append(Section(headings=[h for _, h in stack], text=body))
        buf.clear()

    for line in text.replace("\r\n", "\n").split("\n"):
        m = _HEADING.match(line)
        if m:
            flush()
            level, heading = len(m.group(1)), m.group(2).strip()
            if level == 1 and title is None:
                # The document's title: chunks already carry it, so it isn't repeated in
                # every heading path.
                title = heading
                continue
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, heading))
        else:
            buf.append(line)
    flush()
    return Parsed(title=title, sections=sections)


def parse_pdf(data: bytes) -> Parsed:
    from pdfminer.high_level import extract_pages
    from pdfminer.layout import LAParams, LTChar, LTTextContainer, LTTextLine

    lines: list[tuple[int, float, str]] = []  # (page, font size, text)
    for page_no, page in enumerate(extract_pages(io.BytesIO(data), laparams=LAParams()), start=1):
        for element in page:
            if not isinstance(element, LTTextContainer):
                continue
            for line in element:
                if not isinstance(line, LTTextLine):
                    continue
                text = line.get_text().strip()
                if not text:
                    continue
                sizes = [c.size for c in line if isinstance(c, LTChar)]
                size = round(max(sizes), 1) if sizes else 0.0
                lines.append((page_no, size, text))

    if not lines or sum(len(t) for _, _, t in lines) < 40:
        raise UnsupportedDocument(
            "This PDF has no readable text (it may be a scan). Text recognition isn't set up yet."
        )

    # The most common font size (weighted by text length) is the body text.
    weights: Counter[float] = Counter()
    for _, size, text in lines:
        weights[size] += len(text)
    body = weights.most_common(1)[0][0]
    heading_sizes = sorted(
        {s for _, s, t in lines if s >= body * 1.15 and len(t) <= 120}, reverse=True
    )
    level_of = {s: i + 1 for i, s in enumerate(heading_sizes[:3])}

    stack: list[tuple[int, str]] = []
    title: str | None = None
    sections: list[Section] = []
    buf: list[str] = []
    buf_page: int | None = None

    def flush() -> None:
        body_text = re.sub(r"[ \t]+", " ", " ".join(buf)).strip()
        if body_text:
            sections.append(Section(headings=[h for _, h in stack], text=body_text, page=buf_page))
        buf.clear()

    for page_no, size, text in lines:
        level = level_of.get(size)
        if level is not None and len(text) <= 120:
            flush()
            if title is None and level == 1:
                title = text  # kept out of heading paths, as for Markdown
                buf_page = page_no
                continue
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, text))
            buf_page = page_no
        else:
            if not buf:
                buf_page = page_no
            # Keep paragraph breaks where a line ends a sentence.
            buf.append(text + ("\n\n" if text.endswith((".", ":", "?", "!")) else ""))
    flush()
    return Parsed(title=title, sections=sections)


def parse(data: bytes, content_type: str) -> Parsed:
    if content_type in TEXT_TYPES:
        return parse_markdown(data.decode("utf-8", errors="replace"))
    if content_type == PDF_TYPE:
        return parse_pdf(data)
    if content_type.startswith("image/"):
        raise UnsupportedDocument("Photos need text recognition, which isn't set up yet.")
    raise UnsupportedDocument("Upload a PDF, Markdown or plain-text file.")


def content_type_for(filename: str, given: str | None) -> str:
    name = filename.lower()
    if name.endswith((".md", ".markdown")):
        return "text/markdown"
    if name.endswith(".txt"):
        return "text/plain"
    if name.endswith(".pdf"):
        return PDF_TYPE
    return (given or "application/octet-stream").lower()
