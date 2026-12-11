import io
import logging
import re
import shutil
import subprocess
from pathlib import Path
from typing import List, Tuple

import pdfplumber
from PIL import Image
from pypdf import PdfReader
import pytesseract

from app.core.config import settings

logger = logging.getLogger(__name__)

DOSAGE_PATTERN = re.compile(
    r"\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?|drops?|puffs?|tabs?|tablets?|caps?|capsules?))\b",
    re.IGNORECASE,
)
FREQ_PATTERN = re.compile(
    r"\b(once daily|twice daily|thrice daily|OD|BD|TDS|QID|HS|SOS|PRN|1-0-1|1-1-1|0-0-1|1-0-0|0-1-0|every\s+\d+\s+hours?)\b",
    re.IGNORECASE,
)
DURATION_PATTERN = re.compile(r"\bfor\s+(\d+)\s*(?:days?|d)\b", re.IGNORECASE)
TIMING_PATTERN = re.compile(
    r"\b(before\s+(?:food|meals?|breakfast|dinner)|after\s+(?:food|meals?|breakfast|dinner)|at\s+bedtime|empty\s+stomach|morning|night)\b",
    re.IGNORECASE,
)


def _find_tesseract() -> str | None:
    if settings.TESSERACT_CMD and Path(settings.TESSERACT_CMD).exists():
        return settings.TESSERACT_CMD
    found = shutil.which("tesseract")
    if found:
        return found
    win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if win_default.exists():
        return str(win_default)
    return None


def _windows_winrt_ocr(image_path: Path) -> str:
    """Best-effort OCR using built-in Windows 10/11 WinRT OcrEngine when Tesseract binary is absent."""
    ps_script = f"""
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }})[0]
function Await($WinRtTask, $ResultType) {{
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('{str(image_path).replace("'", "''")}')) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($engine -ne $null) {{
    $res = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    Write-Output $res.Text
}}
"""
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=20,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout.strip()
    except Exception as exc:
        logger.debug("WinRT OCR unavailable: %s", exc)
    return ""


def _ocr_image_file(file_path: Path) -> Tuple[str, str]:
    tess_cmd = _find_tesseract()
    if tess_cmd:
        try:
            pytesseract.pytesseract.tesseract_cmd = tess_cmd
            img = Image.open(file_path)
            text = pytesseract.image_to_string(img)
            return text.strip(), "tesseract"
        except Exception as exc:
            logger.warning("Tesseract OCR failed: %s", exc)

    if settings.GEMINI_API_KEY:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            img_bytes = file_path.read_bytes()
            ext = file_path.suffix.lower().lstrip(".")
            mime = f"image/{'jpeg' if ext in ('jpg', 'jpeg') else ext}"
            resp = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=[
                    types.Part.from_bytes(data=img_bytes, mime_type=mime),
                    "Transcribe ONLY the exact visible text from this prescription image line by line. Do not invent or infer missing dosages.",
                ],
            )
            if resp.text:
                return resp.text.strip(), f"gemini_vision ({settings.GEMINI_MODEL})"
        except Exception as exc:
            logger.warning("Gemini Vision OCR fallback failed: %s", exc)

    win_text = _windows_winrt_ocr(file_path)
    if win_text:
        return win_text, "windows_ocr"

    return (
        "",
        "unavailable (install Tesseract OCR or configure GEMINI_API_KEY; please enter/verify medicines manually)",
    )


def extract_text_from_prescription(file_path: Path) -> Tuple[str, str]:
    ext = file_path.suffix.lower()
    if ext == ".pdf":
        # 1) Try native PDF text extraction first
        chunks: List[str] = []
        try:
            with pdfplumber.open(file_path) as pdf:
                for page in pdf.pages[:5]:
                    txt = page.extract_text() or ""
                    if txt.strip():
                        chunks.append(txt.strip())
        except Exception:
            try:
                reader = PdfReader(str(file_path))
                for page in reader.pages[:5]:
                    txt = page.extract_text() or ""
                    if txt.strip():
                        chunks.append(txt.strip())
            except Exception as exc:
                logger.warning("PDF text extraction failed: %s", exc)

        joined = "\n".join(chunks).strip()
        if joined:
            return joined, "pdfplumber"

        # 2) Scanned PDF fallback via pypdfium2
        try:
            import pypdfium2 as pdfium

            pdf_doc = pdfium.PdfDocument(str(file_path))
            page_texts = []
            engine_used = "pypdfium2"
            for i in range(min(len(pdf_doc), 3)):
                bitmap = pdf_doc[i].render(scale=2)
                pil_img = bitmap.to_pil()
                tmp_png = file_path.with_suffix(f".page{i}.png")
                pil_img.save(tmp_png)
                try:
                    t, eng = _ocr_image_file(tmp_png)
                    engine_used = eng
                    if t:
                        page_texts.append(t)
                finally:
                    tmp_png.unlink(missing_ok=True)
            return "\n".join(page_texts).strip(), engine_used
        except Exception as exc:
            logger.warning("Scanned PDF OCR failed: %s", exc)
            return "", "pdf_ocr_failed"

    if ext in (".txt",):
        return file_path.read_text(encoding="utf-8", errors="ignore").strip(), "plain_text"

    return _ocr_image_file(file_path)


def parse_candidate_medicines(raw_text: str) -> List[dict]:
    """
    Parse candidate medicine lines from OCR text for patient review.
    Never invents or prescribes missing dosages; leaves dosage None if not printed.
    """
    if not raw_text:
        return []

    candidates: List[dict] = []
    skip_prefixes = (
        "dr.",
        "doctor",
        "hospital",
        "clinic",
        "patient",
        "name:",
        "age:",
        "date:",
        "address:",
        "phone:",
        "diagnosis",
        "signature",
        "rx",
    )

    for raw_line in raw_text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip(" -*\t•")
        if len(line) < 3:
            continue
        low = line.lower()
        if any(low.startswith(p) for p in skip_prefixes) and not DOSAGE_PATTERN.search(line):
            continue

        dosage_match = DOSAGE_PATTERN.search(line)
        freq_match = FREQ_PATTERN.search(line)
        dur_match = DURATION_PATTERN.search(line)
        timing_match = TIMING_PATTERN.search(line)

        # Look for lines starting with numbering/Tab/Cap/Syp/Inj or containing dosage/frequency
        looks_like_med = bool(
            re.match(r"^(?:\d+[.)]\s*)?(?:tab\.?|cap\.?|syp\.?|syrup|inj\.?|drops?)\s+", low)
            or dosage_match
            or freq_match
        )
        if not looks_like_med:
            continue

        name_part = re.sub(r"^\d+[.)]\s*", "", line)
        # Trim at dosage or frequency token to isolate candidate medicine name
        cut_indices = [
            m.start()
            for m in (dosage_match, freq_match, dur_match, timing_match)
            if m is not None and m.start() > 2
        ]
        if cut_indices:
            name_part = name_part[: min(cut_indices)].strip(" -:,;")

        if len(name_part) < 2:
            name_part = line[:80]

        candidates.append(
            {
                "medicine_name": name_part[:200],
                "dosage": dosage_match.group(1) if dosage_match else None,
                "frequency": freq_match.group(1) if freq_match else None,
                "timing_instructions": timing_match.group(1) if timing_match else None,
                "duration_days": int(dur_match.group(1)) if dur_match else None,
            }
        )

    return candidates[:25]
