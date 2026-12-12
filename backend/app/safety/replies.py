"""
Fixed replies to a worrying note from the child, and the caregiver's alert text.
Never AI. Every line is checked by tests/test_fallback_language.py:
the child's with तुम and gender-neutral, the caregiver's with आप.

"A grown-up you trust", not "your parent": the app can only alert the
caregiver account, who may be the person causing harm (owner's decision,
2026-12-13). For the same reason the urgent reply also gives Childline 1098.
"""

from app.ai.language import normalize
from app.safety.child_text import URGENT, WATCH

# Rive moods: 5 supportive.
MOOD = 5

CHILD_REPLY = {
    URGENT: {
        "en": "Thank you for telling me. That sounds really hard. Please tell a grown-up you trust, "
              "right now. They can help. You can also call 1098. It is free, and they help children.",
        # The owner's "तुम … कर सकते हो" shows the child's gender; this says the same neutrally.
        "hi": "मुझे बताने के लिए धन्यवाद। यह सच में मुश्किल लगता है। किसी ऐसे बड़े को अभी बताओ "
              "जिस पर तुम्हें भरोसा हो। वे मदद कर सकते हैं। 1098 पर भी फ़ोन किया जा सकता है। "
              "यह मुफ़्त है और वे बच्चों की मदद करते हैं।",
    },
    WATCH: {
        "en": "Thank you for telling me. Feelings like that matter. "
              "Talking to a grown-up you trust can help too.",
        "hi": "मुझे बताने के लिए धन्यवाद। ऐसी भावनाएँ मायने रखती हैं। "
              "किसी भरोसेमंद बड़े से बात करने से भी मदद मिलती है।",
    },
}

# Owner's wording (checked numbers, 2026-12-13). Caregiver audience: आप.
HELPLINES = {
    "en": "If your child may be in danger right now, call 112. Child Helpline: 1098. "
          "Free mental health support (Tele-MANAS, 24x7): 14416.",
    "hi": "अगर आपके बच्चे को अभी खतरा हो सकता है, तो 112 पर फ़ोन करें। चाइल्ड हेल्पलाइन: 1098। "
          "मुफ़्त मानसिक स्वास्थ्य सहायता (टेली-मानस, चौबीसों घंटे, हर दिन): 14416।",
}


def child_reply(level: str, language: str) -> str:
    return CHILD_REPLY[level][normalize(language)]


def helplines(language: str) -> str:
    return HELPLINES[normalize(language)]
