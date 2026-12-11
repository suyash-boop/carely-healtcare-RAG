"""PHI redaction for patient documents (Microsoft Presidio with a small spaCy model).

Names, phone numbers, emails, addresses and ID numbers are replaced with placeholders such
as <PERSON> before a patient's text is stored as chunks or sent to the embedding service.
Dates are kept: they matter clinically ("HbA1c on 3 Dec"). Medicine and test names are on
an allow-list, because a small language model sometimes mistakes them for people's names.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Any

ENTITIES = [
    "PERSON",
    "PHONE_NUMBER",
    "EMAIL_ADDRESS",
    "LOCATION",
    "IP_ADDRESS",
    "CREDIT_CARD",
    "IBAN_CODE",
    "IN_AADHAAR",
    "IN_PAN",
    "IN_PASSPORT",
    "IN_VOTER",
    "IN_VEHICLE_REGISTRATION",
    "US_SSN",
    "MEDICAL_LICENSE",
]


@dataclass
class Redacted:
    text: str
    count: int


@lru_cache
def _engines() -> tuple[Any, Any]:
    from presidio_analyzer import AnalyzerEngine
    from presidio_analyzer.nlp_engine import NlpEngineProvider
    from presidio_anonymizer import AnonymizerEngine

    provider = NlpEngineProvider(
        nlp_configuration={
            "nlp_engine_name": "spacy",
            "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
        }
    )
    analyzer = AnalyzerEngine(nlp_engine=provider.create_engine(), supported_languages=["en"])
    return analyzer, AnonymizerEngine()


def _supported(analyzer: Any) -> list[str]:
    available = set(analyzer.get_supported_entities(language="en"))
    return [e for e in ENTITIES if e in available]


def redact(text: str, allow: list[str] | None = None) -> Redacted:
    analyzer, anonymizer = _engines()
    findings = analyzer.analyze(
        text=text, language="en", entities=_supported(analyzer), allow_list=allow or []
    )
    if not findings:
        return Redacted(text=text, count=0)
    # Presidio's default replaces each finding with its type, e.g. <PHONE_NUMBER>.
    result = anonymizer.anonymize(text=text, analyzer_results=findings)
    return Redacted(text=result.text, count=len(result.items))
