"""Which language to answer in, and the assistant's fixed messages in that language.

- The answer language is the language the patient wrote or spoke in: the speech
  recogniser says so for voice, the script tells for Indian scripts, and the router reads
  romanised text ("mujhe bukhar hai" is Hindi).
- Fixed messages (greeting, emergency steps, booking cards) are written by hand in
  English and Hindi. Other languages are translated by Sarvam once and cached; if that
  isn't available they stay in English. Emergency steps never wait on a translation
  longer than a few seconds.
"""

import asyncio
import hashlib
import logging
import re

from agents.guard import RedFlag

logger = logging.getLogger(__name__)

NAMES = {
    "en": "English",
    "hi": "Hindi",
    "bn": "Bengali",
    "mr": "Marathi",
    "ta": "Tamil",
    "te": "Telugu",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "pa": "Punjabi",
    "od": "Odia",
}

# Unicode blocks of each Indian script.
SCRIPTS: list[tuple[str, str]] = [
    ("ঀ-৿", "bn"),
    ("਀-੿", "pa"),
    ("઀-૿", "gu"),
    ("଀-୿", "od"),
    ("஀-௿", "ta"),
    ("ఀ-౿", "te"),
    ("ಀ-೿", "kn"),
    ("ഀ-ൿ", "ml"),
    ("ऀ-ॿ", "hi"),  # Devanagari: Hindi or Marathi
]


def script_language(text: str, preferred: str | None = None) -> str | None:
    """The language an Indian script points to, or None for Latin script."""
    for block, lang in SCRIPTS:
        if len(re.findall(f"[{block}]", text)) >= 2:
            if lang == "hi" and preferred == "mr":
                return "mr"
            return lang
    return None


def normalise(code: str | None) -> str:
    return code if code in NAMES else "en"


# --- Fixed messages ------------------------------------------------------------------------

TEXTS: dict[str, dict[str, str]] = {
    "greeting": {
        "en": (
            "Hello! I can answer questions about your health, your medicines and the hospital, "
            "look things up in your records, and book a visit for you. What would you like to know?"
        ),
        "hi": (
            "नमस्ते! मैं आपकी सेहत, आपकी दवाइयों और अस्पताल के बारे में सवालों के जवाब दे सकता हूँ, "
            "आपके रिकॉर्ड देख सकता हूँ, और आपके लिए डॉक्टर से मिलने का समय बुक कर सकता हूँ। आप क्या जानना चाहेंगे?"
        ),
    },
    "out_of_scope": {
        "en": (
            "I can help with health questions, your records and medicines, and visits at this "
            "hospital. I can't help with that one."
        ),
        "hi": (
            "मैं सेहत से जुड़े सवालों, आपके रिकॉर्ड और दवाइयों, और इस अस्पताल में डॉक्टर से मिलने में मदद कर "
            "सकता हूँ। इसमें मैं मदद नहीं कर सकता।"
        ),
    },
    "abstain": {
        "en": "I can't answer this reliably from the information I have.",
        "hi": "मेरे पास जो जानकारी है, उससे मैं इसका भरोसेमंद जवाब नहीं दे सकता।",
    },
    "records_note": {
        "en": "Not using your records: you haven't allowed the assistant to.",
        "hi": "आपके रिकॉर्ड का इस्तेमाल नहीं किया गया, क्योंकि आपने इसकी अनुमति नहीं दी है।",
    },
    "booking": {
        "en": "{doctor} ({specialty}) is free on {when}, for {kind}. Shall I book it?",
        "hi": "{doctor} ({specialty}) {when} को खाली हैं, {kind} के लिए। क्या मैं यह समय बुक कर दूँ?",
    },
    "asked_doctor": {
        "en": (
            "I've let {doctor} know you'd like to talk to them. You can also send them a "
            "message here, and they'll reply when they can. If it's urgent, call 108 or 112."
        ),
        "hi": (
            "मैंने {doctor} को बता दिया है कि आप उनसे बात करना चाहते हैं। आप यहाँ उन्हें संदेश भी भेज "
            "सकते हैं, वे समय मिलते ही जवाब देंगे। अगर बात ज़रूरी है, तो 108 या 112 पर कॉल करें।"
        ),
    },
    "no_doctor": {
        "en": (
            "You don't have a doctor at this hospital yet. Book a visit, and you'll be able to "
            "message your doctor afterwards."
        ),
        "hi": (
            "इस अस्पताल में अभी आपका कोई डॉक्टर नहीं है। मुलाक़ात बुक करें, फिर आप अपने डॉक्टर को संदेश भेज पाएँगे।"
        ),
    },
    "photo_question": {
        "en": "Can you look at this photo?",
        "hi": "क्या आप यह फ़ोटो देख सकते हैं?",
    },
    "thanks": {
        "en": "Glad that's sorted. Is there anything else I can help with?",
        "hi": "अच्छा हुआ। क्या मैं किसी और चीज़ में मदद कर सकता हूँ?",
    },
    "next_visit": {
        "en": "Your next visit is with {doctor} on {when}.",
        "hi": "आपकी अगली मुलाक़ात {doctor} के साथ {when} को है।",
    },
    "booking_fallback": {
        "en": (
            "{reason} Here are the doctors with the earliest free times instead. "
            "Tap one to book it."
        ),
        "hi": (
            "उस तरह का कोई डॉक्टर अभी खाली नहीं है। ये डॉक्टर सबसे पहले खाली हैं, "
            "बुक करने के लिए किसी एक को चुनें।"
        ),
    },
    "booking_options": {
        "en": "Here are the doctors with the earliest free times. Tap one to book it.",
        "hi": "ये डॉक्टर सबसे पहले खाली हैं। बुक करने के लिए किसी एक को चुनें।",
    },
    "booking_times": {
        "en": "These are {doctor}'s next free times. Tap one to book it.",
        "hi": "{doctor} के अगले खाली समय ये हैं। बुक करने के लिए कोई एक चुनें।",
    },
    "in_person": {"en": "an in-person visit", "hi": "अस्पताल में मुलाक़ात"},
    "video": {"en": "a video call", "hi": "वीडियो कॉल"},
    "no_times": {
        "en": "{reason} You can pick another time on the booking screen.",
        "hi": "इस समय कोई खाली समय नहीं मिला। आप बुकिंग स्क्रीन पर कोई और समय चुन सकते हैं।",
    },
}

EMERGENCY_HI: dict[str, tuple[str, list[str]]] = {
    "heart": (
        "यह दिल का दौरा हो सकता है",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "बैठ जाएँ और आराम करें। तंग कपड़े ढीले करें।",
            "अगर आपको एस्पिरिन से एलर्जी नहीं है और डॉक्टर ने मना नहीं किया है, तो एक सामान्य एस्पिरिन चबाएँ।",
            "ख़ुद गाड़ी चलाकर अस्पताल न जाएँ।",
        ],
    ),
    "stroke": (
        "ये स्ट्रोक (लकवे) के लक्षण हैं",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "लक्षण शुरू होने का समय नोट करें। इलाज पहले कुछ घंटों में सबसे अच्छा काम करता है।",
            "खाना, पानी या दवा न दें।",
            "व्यक्ति को करवट से लिटाएँ और सिर थोड़ा ऊँचा रखें।",
        ],
    ),
    "breathing": (
        "साँस लेने में ज़्यादा तकलीफ़ एक आपात स्थिति है",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "सीधे बैठें। अगर आपके पास इनहेलर है, तो उसका इस्तेमाल करें।",
            "तंग कपड़े ढीले करें और किसी के साथ रहें।",
        ],
    ),
    "anaphylaxis": (
        "यह गंभीर एलर्जी हो सकती है",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "अगर आपके पास एड्रेनालिन ऑटो-इंजेक्टर है, तो उसे अभी जाँघ के बाहरी हिस्से में लगाएँ।",
            "पैर ऊपर करके लेट जाएँ, या साँस लेने में दिक्कत हो तो बैठ जाएँ।",
        ],
    ),
    "self_harm": (
        "आप इसमें अकेले नहीं हैं",
        [
            "अगर आप ख़ुद को नुक़सान पहुँचा सकते हैं, तो अभी 112 पर कॉल करें या नज़दीकी इमरजेंसी विभाग जाएँ।",
            "टेली-मानस, भारत की मानसिक स्वास्थ्य हेल्पलाइन, मुफ़्त है और दिन-रात खुली रहती है: "
            "14416 या 1800-891-4416।",
            "किसी भरोसेमंद व्यक्ति के साथ रहें, और ऐसी चीज़ों से दूर रहें जिनसे आप ख़ुद को चोट पहुँचा सकते हैं।",
        ],
    ),
    "bleeding": (
        "बहुत ज़्यादा ख़ून बहने पर तुरंत इलाज चाहिए",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "साफ़ कपड़े से घाव पर ज़ोर से दबाएँ और दबाए रखें।",
            "हो सके तो चोट वाले हिस्से को दिल से ऊपर रखें।",
        ],
    ),
    "collapse": (
        "इसके लिए अभी आपातकालीन मदद चाहिए",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "अगर व्यक्ति ठीक से साँस नहीं ले रहा है, तो छाती के बीच में ज़ोर से और तेज़ी से दबाना (CPR) शुरू करें।",
            "अगर साँस चल रही है, तो उन्हें करवट से लिटाएँ और उनके साथ रहें।",
        ],
    ),
    "poisoning": (
        "हो सकता है ज़हर या दवा की ज़्यादा मात्रा ली गई हो",
        [
            "अभी एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "उल्टी करवाने की कोशिश न करें।",
            "दवा या उस चीज़ का पैकेट डॉक्टरों को दिखाने के लिए रखें।",
        ],
    ),
    "meningitis": (
        "बुखार के साथ ये लक्षण हों तो तुरंत इलाज चाहिए",
        [
            "अभी इमरजेंसी विभाग जाएँ, या 108 पर कॉल करें।",
            "अगर दाने गिलास से दबाने पर भी फीके नहीं पड़ते, तो यह ख़तरे का संकेत है।",
        ],
    ),
    "urgent": (
        "लगता है इसके लिए तुरंत इलाज चाहिए",
        [
            "अगर यह अभी हो रहा है और गंभीर है, तो एम्बुलेंस (108) या आपातकालीन नंबर (112) पर कॉल करें।",
            "नहीं तो, नज़दीकी इमरजेंसी विभाग जाएँ या आज ही अपने डॉक्टर को कॉल करें।",
        ],
    ),
}


async def _translated(text: str, lang: str, wait: float) -> str:
    """Sarvam translation, cached in Redis; English if it isn't available."""
    from app.core.redis import get_redis
    from app.modules.voice import sarvam

    key = f"tr:{lang}:{hashlib.sha256(text.encode()).hexdigest()[:24]}"
    try:
        cached = await get_redis().get(key)
        if cached:
            return str(cached)
        if not sarvam.configured():
            return text
        out = await asyncio.wait_for(sarvam.translate(text, lang, "en"), timeout=wait)
        if out:
            await get_redis().set(key, out, ex=60 * 60 * 24 * 30)
            return out
    except Exception as exc:
        logger.warning("Translation to %s failed: %s", lang, exc)
    return text


async def text(key: str, lang: str, **values: str) -> str:
    lang = normalise(lang)
    options = TEXTS[key]
    if lang in options:
        return options[lang].format(**values)
    return await _translated(options["en"].format(**values), lang, wait=6)


async def emergency(flag: RedFlag, lang: str) -> tuple[str, list[str]]:
    lang = normalise(lang)
    if lang == "en":
        return flag.title, list(flag.steps)
    if lang == "hi" and flag.kind in EMERGENCY_HI:
        title, steps = EMERGENCY_HI[flag.kind]
        return title, list(steps)
    # Other languages: translate quickly, or show English (the call buttons work either way).
    parts = await asyncio.gather(*[_translated(t, lang, wait=4) for t in (flag.title, *flag.steps)])
    return parts[0], list(parts[1:])


async def to_english(message: str) -> str | None:
    """English version of a message in an Indian script, so the red-flag rules can read it."""
    from app.modules.voice import sarvam

    if script_language(message) is None or not sarvam.configured():
        return None
    try:
        return await asyncio.wait_for(sarvam.translate(message, "en", "auto"), timeout=5)
    except Exception as exc:
        logger.warning("Couldn't translate for the safety check: %s", exc)
        return None
