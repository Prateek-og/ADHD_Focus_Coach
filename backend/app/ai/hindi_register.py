"""
Finds polite Hindi verb forms (करें, लिखिए, जाएँ, दीजिए): the forms that go with
आप. Text for a child uses तुम (करो, लिखो, जाओ), so app/ai/language.py rejects them.

The ending alone is not enough: -ें is also the plural of many nouns (किताबें,
चीज़ें, आँखें), and -िए ends इसलिए, चाहिए and पहिए. So only listed verb stems match.
A missing verb lets a polite form through; a wrong match costs good AI text.

Left out on purpose, because the same word is common and not polite:
भूलें (mistakes), गायें (cows), मिलें, सकें, हों.
"""

import re
import unicodedata

# Stems ending in a consonant: लिख -> लिखें, लिखिए, लिखिएगा.
_CONSONANT_STEMS = """
कर लिख पढ़ रख देख सुन बोल कह पूछ सोच समझ सीख खेल चल दौड़ कूद नाच रुक रोक उठ बैठ लेट
खोल ढक पकड़ छोड़ जोड़ तोड़ मोड़ फाड़ झाड़ ओढ़ निकाल निकल डाल भर उतार पहन बाँध काट छाँट बाँट
चुन गिन नाप माप जाँच खोज ढूँढ़ पोंछ पोछ माँज रगड़ रंग खींच लपेट समेट सँभाल सँवार सुधार
पलट बदल पहचान घोल टाँग फेंक माँग भेज ठहर रह लौट पहुँच घूम झुक फूँक चख तैर खरीद
""".split()

# Stems ending in a vowel: जा -> जाएँ, जायें, जाइए.
_VOWEL_STEMS = """
जा आ खा ला गा बना लगा सजा उठा हटा दिखा सुना बता बजा मिला घुमा चला जमा सुखा नहा समझा
दोहरा मुस्कुरा मुस्करा फैला चिपका लौटा बचा सिखा करा टिका लटका घटा बुला दबा मिटा चबा धो सो बो
""".split()

_IRREGULAR = """
दें लें दीजिए लीजिए कीजिए पीजिए दीजिये लीजिये कीजिये पीजिये दीजिएगा लीजिएगा कीजिएगा
पिएँ पीएँ पियें छुएँ छुइए
""".split()

_NOT_POLITE = ["गायें"]

# "जब सब चीज़ें आ जाएँ", "ताकि किताबें न गिरें": about things, not a request.
_SUBORDINATE = re.compile(r"(?<![ऀ-ॿ])(?:जब|अगर|यदि|ताकि)(?![ऀ-ॿ])")
_CLAUSE_END = re.compile(r"[।॥,;:!?.\n()–—-]|(?<![ऀ-ॿ])(?:तो|तब|फिर)(?![ऀ-ॿ])")
_WORD = re.compile(r"[ऀ-ॣॱ-ॿ]+")


def _fold(text: str) -> str:
    """One spelling for ढ़/ढ and ँ/ं, which writers and models mix freely."""
    text = unicodedata.normalize("NFC", text)
    return text.replace("़", "").replace("ँ", "ं")


_POLITE = frozenset(
    _fold(form)
    for form in (
        [stem + end for stem in _CONSONANT_STEMS for end in ("ें", "िए", "िये", "िएगा", "ियेगा")]
        + [stem + end for stem in _VOWEL_STEMS for end in ("एँ", "यें", "इए", "इये", "इएगा", "इयेगा")]
        + _IRREGULAR
    )
) - {_fold(word) for word in _NOT_POLITE}


def polite_verbs(text: str) -> list[str]:
    """The polite verb forms in text (empty if there are none)."""
    return [
        word
        for clause in _CLAUSE_END.split(_fold(text))
        if not _SUBORDINATE.search(clause)
        for word in _WORD.findall(clause)
        if word in _POLITE
    ]
