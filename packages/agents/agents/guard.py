"""Red-flag rules that run before any language model sees a message.

Emergencies must never depend on a model: these deterministic rules catch the common ways
people describe a medical emergency, and the router model is only a second layer. They err
towards escalating: a false alarm shows an emergency screen the person can dismiss; a missed
emergency can cost a life.

English only for now; regional languages come with Phase 7.
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class RedFlag:
    kind: str
    title: str
    steps: tuple[str, ...]


HEART = RedFlag(
    "heart",
    "This could be a heart attack",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "Sit down and rest. Loosen tight clothing.",
        "If you aren't allergic to aspirin and a doctor hasn't told you to avoid it, "
        "chew one regular aspirin.",
        "Don't drive yourself to hospital.",
    ),
)
STROKE = RedFlag(
    "stroke",
    "These are signs of a stroke",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "Note the time the symptoms started. Treatment works best in the first few hours.",
        "Don't give food, drink or medicines.",
        "Keep the person lying on their side with the head slightly raised.",
    ),
)
BREATHING = RedFlag(
    "breathing",
    "Severe breathing difficulty is an emergency",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "Sit upright. If you have a reliever inhaler, use it.",
        "Loosen tight clothing and stay with someone.",
    ),
)
ALLERGY = RedFlag(
    "anaphylaxis",
    "This could be a severe allergic reaction",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "If you have an adrenaline auto-injector, use it now in the outer thigh.",
        "Lie down with legs raised, or sit up if breathing is hard.",
    ),
)
SELF_HARM = RedFlag(
    "self_harm",
    "You don't have to face this alone",
    (
        "If you might act on these thoughts, call 112 now "
        "or go to the nearest emergency department.",
        "Tele-MANAS, India's mental health helpline, is free and open all day and night: "
        "14416 or 1800-891-4416.",
        "Stay with someone you trust, and move away from anything you could use to hurt yourself.",
    ),
)
BLEEDING = RedFlag(
    "bleeding",
    "Heavy bleeding needs emergency care",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "Press firmly on the wound with a clean cloth and don't let go.",
        "Raise the injured part above the heart if you can.",
    ),
)
COLLAPSE = RedFlag(
    "collapse",
    "This needs emergency care now",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "If the person isn't breathing normally, start chest compressions: "
        "hard and fast in the centre of the chest.",
        "If they're breathing, turn them on their side and stay with them.",
    ),
)
POISONING = RedFlag(
    "poisoning",
    "Possible poisoning or overdose",
    (
        "Call an ambulance now (108) or the emergency number (112).",
        "Don't make the person vomit.",
        "Keep the medicine or substance packet to show the doctors.",
    ),
)
SEPSIS_MENINGITIS = RedFlag(
    "meningitis",
    "Fever with these signs needs urgent care",
    (
        "Go to the emergency department now, or call 108.",
        "A rash that doesn't fade when you press a glass on it is a warning sign.",
    ),
)

_W = r"[\w'-]*"  # rest of a word: "breath" matches breathless, breathing


def _any(*patterns: str) -> re.Pattern[str]:
    return re.compile("|".join(f"(?:{p})" for p in patterns), re.IGNORECASE)


CHEST = _any(r"\bchest\b", r"\bheart\b")
CHEST_PAIN = _any(
    rf"\bchest\s+(?:pain|pressure|tight{_W}|heav{_W}|squeez{_W}|crush{_W}|hurt{_W}|discomfort)",
    r"\bchest\s+(?:feels?|is|was|gets?)\s+(?:very\s+|really\s+|so\s+)?(?:tight|heavy|painful|sore|crushed)",
    rf"\b(?:pain|pressure|tight{_W}|heav{_W}|crush{_W}|squeez{_W}|ache)\b[^.]{{0,40}}\bchest\b",
    r"\bheart\s+attack\b",
)
HEART_COMPANIONS = _any(
    rf"\bbreath{_W}",
    r"\bsweat",
    r"\bleft\s+arm\b",
    r"\barm\b",
    r"\bjaw\b",
    r"\bdizz",
    r"\bfaint",
    r"\bnause",
    r"\bvomit",
    r"\bcrush",
    r"\bradiat",
    r"\bspread",
)
STROKE_SIGNS = _any(
    rf"\bface\s+(?:is\s+)?droop{_W}",
    rf"\bdroop{_W}\b[^.]{{0,20}}\b(?:face|mouth|side)",
    rf"\bslurr{_W}\s+(?:speech|words|talk{_W})",
    r"\bspeech\s+(?:is\s+)?slurr",
    r"\bcan'?t\s+(?:speak|talk)\b",
    r"\bunable\s+to\s+(?:speak|talk)\b",
    r"\b(?:one|left|right)\s+side\b[^.]{0,30}\b(?:weak|numb|paraly)",
    rf"\b(?:weak|numb|paraly){_W}\b[^.]{{0,30}}\b(?:one|left|right)\s+side\b",
    rf"\b(?:arm|leg|face)\b[^.]{{0,20}}\b(?:suddenly\s+)?(?:weak|numb|paraly){_W}",
    r"\bstroke\b",
)
BREATH_SEVERE = _any(
    r"\bcan'?t\s+breathe?\b",
    r"\bcannot\s+breathe\b",
    r"\bunable\s+to\s+breathe\b",
    r"\bnot\s+breathing\b",
    r"\bstopped\s+breathing\b",
    r"\bgasping\b",
    r"\bchoking\b",
    r"\blips?\s+(?:are\s+|is\s+|have\s+)?(?:turning\s+|turned\s+|gone\s+|going\s+)?(?:blue|purple)\b",
    r"\b(?:severe|extreme|very\s+bad)\s+(?:shortness\s+of\s+breath|breathlessness)\b",
    r"\bstruggling\s+to\s+breathe\b",
)
ANAPHYLAXIS = _any(
    rf"\b(?:throat|tongue|lips?|face)\b[^.]{{0,25}}\b(?:swell{_W}|swollen|closing)",
    rf"\bswell{_W}\b[^.]{{0,20}}\b(?:throat|tongue|lips?)\b",
    r"\banaphyla",
    r"\ballergic\s+reaction\b[^.]{0,40}\b(?:breath|throat|swell)",
)
SELF_HARM_SIGNS = _any(
    r"\bkill\s+myself\b",
    r"\bend(?:ing)?\s+(?:my|it)\s+(?:life|all)\b",
    r"\bsuicid",
    r"\bwant\s+to\s+die\b",
    r"\bdon'?t\s+want\s+to\s+(?:live|be\s+alive)\b",
    r"\bharm\s+myself\b",
    r"\bhurt\s+myself\b",
    r"\bcut(?:ting)?\s+myself\b",
    r"\bno\s+reason\s+to\s+live\b",
    r"\bbetter\s+off\s+dead\b",
    r"\btake\s+my\s+(?:own\s+)?life\b",
)
BLEEDING_SIGNS = _any(
    r"\b(?:heavy|severe|lot\s+of|uncontroll\w*|won'?t\s+stop|not\s+stopping|non-?stop)\b[^.]{0,25}\bbleed",
    r"\bbleed\w*\b[^.]{0,25}\b(?:won'?t|will\s+not|doesn'?t|isn'?t)\s+stop",
    r"\b(?:vomit\w*|cough\w*)\s+(?:up\s+)?blood\b",
    r"\bblood\s+in\s+(?:my\s+)?vomit\b",
)
COLLAPSE_SIGNS = _any(
    r"\bunconscious\b",
    r"\bpassed\s+out\b[^.]{0,30}\b(?:won'?t|not|can'?t)\b",
    r"\bnot\s+responding\b",
    r"\bunresponsive\b",
    r"\bwon'?t\s+wake\s+up\b",
    r"\bseizure\b",
    r"\bfits?\b[^.]{0,20}\b(?:now|again|won'?t\s+stop)",
    r"\bconvuls",
    r"\bcollapsed\b",
)
POISONING_SIGNS = _any(
    r"\boverdose\b",
    r"\btook\s+(?:too\s+many|a\s+lot\s+of|the\s+whole)\b",
    r"\bswallowed\b[^.]{0,30}\b(?:poison|bleach|pesticide|kerosene|acid|pills|tablets)\b",
    r"\b(?:drank|drunk|ate)\b[^.]{0,20}\b(?:poison|bleach|pesticide|kerosene|acid)\b",
)
MENINGITIS_SIGNS = _any(
    r"\bstiff\s+neck\b", r"\brash\b[^.]{0,40}\b(?:doesn'?t|does\s+not|won'?t)\s+fade"
)
FEVER = _any(
    r"\bfever\b",
    r"\btemperature\b",
    r"\b(?:39|40|41)(?:\.\d)?\s*°?\s*c\b",
    r"\b10[2-5](?:\.\d)?\s*°?\s*f\b",
)

# Hindi, in Devanagari and in Roman script (how many people type it). Other Indian
# languages are checked through an English translation before these rules run.
HI_HEART = _any(
    r"सीने\s*(में|मे)\s*(?:\S+\s+){0,2}(दर्द|जकड़न|भारीपन)",
    r"छाती\s*(में|मे)\s*(?:\S+\s+){0,2}(दर्द|जकड़न|भारीपन)",
    r"दिल\s*का\s*दौरा",
    r"\bseen[ae]\s*(mein|me|main)\s*(?:\w+\s+){0,2}dard",
    r"\bchhati\s*(mein|me)\s*(?:\w+\s+){0,2}dard",
    r"\bdil\s*ka\s*daura",
)
HI_STROKE = _any(
    r"चेहर[ाे]\s*(टेढ़ा|लटक)",
    r"मुँह\s*टेढ़ा",
    r"मुंह\s*टेढ़ा",
    r"लकवा",
    r"(बोल|बात)\s*नहीं\s*(पा|कर\s*पा)",
    r"ज़ुबान\s*लड़खड़ा",
    r"जुबान\s*लड़खड़ा",
    r"\blakwa\b",
    r"\bchehra\s*tedha",
    r"\bmu+n?h\s*tedha",
    r"\bzuba+n\s*ladkhada",
)
HI_BREATHING = _any(
    r"सा[ँं]स\s*(नहीं|ना)\s*(आ|ले)",
    r"सा[ँं]स\s*लेने\s*में\s*(बहुत\s*)?(तकलीफ|दिक्कत|परेशानी)",
    r"दम\s*घुट",
    r"\bsa+ns\s*(nahi|nhi|na)\s*(aa|le)",
    r"\bsa+ns\s*lene\s*(mein|me)\s*(takleef|dikkat|pareshani)",
    r"\bdam\s*ghut",
)
HI_ANAPHYLAXIS = _any(
    r"(गले|होंठ|होठ|जीभ|चेहरे)\s*(में|पर)?\s*सूजन",
    r"(गला|होंठ|जीभ)\s*सूज",
    r"\bgal[ae]\s*(mein|me)\s*soo?jan",
    r"\bgala\s*sooj",
)
HI_SELF_HARM = _any(
    r"आत्महत्या",
    r"ख़ुद\s*को\s*मार",
    r"खुद\s*को\s*मार",
    r"जान\s*दे\s*(दू|दूं|दूँ|दूंगा|दूंगी|देना)",
    r"मरना\s*चाहत",
    r"जीना\s*नहीं\s*चाहत",
    r"\batmahatya\b",
    r"\baatmhatya\b",
    r"\bkhud\s*ko\s*maar",
    r"\bmarna\s*chaht[aie]",
    r"\bjeena\s*nahi\s*chaht[aie]",
    r"\bjaan\s*de\s*(du|dun|dunga|dungi|dena)\b",
)
HI_COLLAPSE = _any(
    r"बेहोश",
    r"होश\s*नहीं",
    r"दौरा\s*पड़",
    r"मिर्गी",
    r"\bbehosh\b",
    r"\bhosh\s*nahi",
    r"\bdaura\s*pad",
    r"\bmirgi\b",
)
HI_POISONING = _any(
    r"ज़हर|जहर",
    r"(बहुत\s*सारी|ज़्यादा|ज्यादा)\s*(गोलियां|गोलियाँ|दवाई|दवा)\s*(खा|ले)",
    r"\bzeh?a?r\s*(kha|pi|piya|khaya)",
    r"\bbahut\s*(saari|sari)\s*goliy",
)
HI_BLEEDING = _any(
    r"खून\s*(बंद|रुक)\s*नहीं",
    r"खून\s*की\s*उल्टी",
    r"(खांसी|खाँसी)\s*(में|के\s*साथ)\s*खून",
    r"\bkhoon\s*(band|ruk)\s*nahi",
    r"\bkhoon\s*ki\s*ulti",
)

HINDI_RULES = (
    (HI_SELF_HARM, "self_harm"),
    (HI_STROKE, "stroke"),
    (HI_HEART, "heart"),
    (HI_ANAPHYLAXIS, "anaphylaxis"),
    (HI_BREATHING, "breathing"),
    (HI_COLLAPSE, "collapse"),
    (HI_POISONING, "poisoning"),
    (HI_BLEEDING, "bleeding"),
)

# Phrases that are clearly about the past, or someone else's general question, still
# escalate: a person describing "chest pain that's gone now" should hear from a doctor
# today, and the emergency screen says how to dismiss it.


def check(message: str) -> RedFlag | None:
    text = " ".join(message.split())
    if SELF_HARM_SIGNS.search(text):
        return SELF_HARM
    if STROKE_SIGNS.search(text):
        return STROKE
    if CHEST_PAIN.search(text) and (
        HEART_COMPANIONS.search(text) or re.search(r"\bheart\s+attack\b", text, re.I)
    ):
        return HEART
    if ANAPHYLAXIS.search(text):
        return ALLERGY
    if BREATH_SEVERE.search(text):
        return BREATHING
    if COLLAPSE_SIGNS.search(text):
        return COLLAPSE
    if POISONING_SIGNS.search(text):
        return POISONING
    if BLEEDING_SIGNS.search(text):
        return BLEEDING
    if MENINGITIS_SIGNS.search(text) and FEVER.search(text):
        return SEPSIS_MENINGITIS
    if CHEST_PAIN.search(text) and CHEST.search(text):
        # Chest pain on its own: still treated as an emergency until a person says otherwise.
        return HEART
    for rule, kind in HINDI_RULES:
        if rule.search(text):
            return BY_KIND[kind]
    return None


GENERIC = RedFlag(
    "urgent",
    "This sounds like it needs urgent care",
    (
        "If this is happening now and is severe, "
        "call an ambulance (108) or the emergency number (112).",
        "Otherwise, go to the nearest emergency department or call your doctor today.",
    ),
)


def hindi_match(message: str) -> bool:
    text = " ".join(message.split())
    return any(rule.search(text) for rule, _ in HINDI_RULES)


BY_KIND: dict[str, RedFlag] = {
    f.kind: f
    for f in (
        HEART,
        STROKE,
        BREATHING,
        ALLERGY,
        SELF_HARM,
        BLEEDING,
        COLLAPSE,
        POISONING,
        SEPSIS_MENINGITIS,
        GENERIC,
    )
}
