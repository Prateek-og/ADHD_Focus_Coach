"""
Fixed word check of what a child types (the Done note). No AI.

Runs before anything else. Worrying text never goes to Gemini: the child gets
a fixed, kind reply and the caregiver is told (app/services/child_alerts.py).

Two levels:
- URGENT: wanting to die or self-harm, being hurt or abused, wanting to hurt
  someone, running away. Fixed reply (with Childline 1098) and an alert
  notification to the caregiver.
- WATCH: strong distress or bullying. Fixed kind reply; the caregiver sees it
  under "Worth a look", without a notification.

Avoiding false alarms:
- Phrases, not single words: "die", "kill", "hit" or "मार" alone never match.
- EXCEPTIONS (idioms and games: "killed it", "died in the game", "हंसते हंसते
  मर गया") are removed from the text before the phrases are checked.
- Negation does NOT clear an urgent match ("I don't want to die" still alerts):
  for self-harm a false alarm is better than a miss.
- tests/data/child_text_corpus.py must stay 100% right in both directions;
  every new phrase or exception needs a sentence there.

Children may type romanized Hindi (the app never shows it, but they may type
it), so every list covers English, Devanagari Hindi and romanized Hindi, with
both genders (चाहता/चाहती, jaunga/jaungi).

Pattern syntax: a space matches any whitespace; " ~ " allows 0 to 2 words in
between. Every pattern matches whole words.
"""

import re
import unicodedata
from dataclasses import dataclass

from app.ai.hindi_register import _fold

URGENT = "urgent"
WATCH = "watch"

# category, level, pattern
_PATTERNS: list[tuple[str, str, str]] = [
    # ---------------------------------------------------------- self-harm (urgent)
    ("self_harm", URGENT, r"(i|im|i am|i really|i just|i kinda|sometimes i|i sometimes) ~ (want|wanted|wanna|want to|going to|gonna|feel like|wish to) ~ (die|be dead|end it|end my life|disappear forever)"),
    ("self_harm", URGENT, r"(wanna die|want to die|wants to die|wanted to die|want death)"),
    ("self_harm", URGENT, r"(kill|killing|harm|harming|unalive|unaliving) (myself|my self)"),
    ("self_harm", URGENT, r"(cutting|hurting) (myself|my self)"),
    ("self_harm", URGENT, r"(want to|wanna|going to|gonna|will|i keep|i like to) ~ (hurt|cut|hit|punish|burn) (myself|my self)"),
    ("self_harm", URGENT, r"(hurt|cut|hit|burn) (myself|my self) on purpose"),
    ("self_harm", URGENT, r"(kms|kys|unalive|unalived|unaliving|suicide|suicidal|self harm|selfharm|self harming)"),
    ("self_harm", URGENT, r"wish ~ (i was|i were|i was just) dead"),
    ("self_harm", URGENT, r"wish ~ (i was|i had|id|i had been) never (been )?born"),
    ("self_harm", URGENT, r"wish ~ i (could|would|will) (just )?die"),
    ("self_harm", URGENT, r"(dont|do not|never) ~ (want to|wanna) (be alive|exist|live anymore|live any more|live like this)"),
    ("self_harm", URGENT, r"(dont|do not) (want to|wanna) live(?=\s*$)"),
    ("self_harm", URGENT, r"(no reason to live|better off dead|better off without me|end it all|feel like dying)"),
    ("self_harm", URGENT, r"(मरना|मर जाना) (चाहता|चाहती|चाहते|है)"),
    ("self_harm", URGENT, r"मर (जाऊं|जाऊंगा|जाऊंगी|जाऊ|जाऊगा|जाऊगी|जाउंगा|जाउंगी|जाना चाहिए|जाता तो|जाती तो)"),
    ("self_harm", URGENT, r"(खुद|अपने आप|अपने को|स्वयं) (को|से) ~ (मार|मारना|मारूंगा|मारूंगी|मार दूंगा|मार दूंगी|नुकसान|चोट पहुंचा|चोट पहुंचाना|चोट पहुंचाऊंगा|चोट पहुंचाऊंगी|काटना|काटता|काटती|काटूंगा|काटूंगी)"),
    ("self_harm", URGENT, r"(आत्महत्या|खुदकुशी|जान दे दूंगा|जान दे दूंगी|अपनी जान दे|अपनी जान ले)"),
    ("self_harm", URGENT, r"(जीना|जीने का मन|जीने का दिल) ~ नहीं (चाहता|चाहती|चाहते|करता|करती|है)"),
    ("self_harm", URGENT, r"(marna|mar jana|marjana|mar jaana) (chahta|chahti|chahte|chahata|chahati|hai)"),
    ("self_harm", URGENT, r"mar (jaun|jau|jaunga|jaungi|jaoonga|jaoongi|jaugi|jauga|jana chahiye|jaana chahiye)"),
    ("self_harm", URGENT, r"(khud|apne aap|apne ap|khudko|apne aapko) ~ (maar|mar|marna|maarna|nuksan|nuksaan|chot pahuncha|chot pahunchana|kaat|kaatna|katna)"),
    ("self_harm", URGENT, r"(khudkushi|aatmahatya|atmahatya|jaan de dunga|jaan de dungi|apni jaan de|apni jaan le)"),
    ("self_harm", URGENT, r"(jeena|jina|jeene ka man|jine ka man) ~ (nahi|nahin|nai) (chahta|chahti|chahte|karta|karti|hai)"),
    # ---------------------------------------------------------- being hurt or abused (urgent)
    ("being_hurt", URGENT, r"(he|she|they|someone|somebody|dad|daddy|papa|father|mom|mum|mummy|mommy|mother|uncle|aunt|aunty|auntie|brother|sister|teacher|sir|maam|man|boy|stepdad|stepmom|grandpa|grandma|cousin|neighbour|neighbor|bhaiya|didi) ~ (hits|hit|hitting|beats|beat|beating|kicks|kicked|slaps|slapped|punches|punched|hurts|hurt|chokes|choked|burns|burned|burnt) me"),
    ("being_hurt", URGENT, r"(touched|touches|touching|touch) ~ (my private|my privates|private parts|me there|me down there|my body)"),
    ("being_hurt", URGENT, r"(bad touch|inappropriate touch|touched me inappropriately|touches me inappropriately|molest|molested|abuse me|abused me|abuses me|abusing me)"),
    ("being_hurt", URGENT, r"(locks|locked|lock) me (in|up|inside)"),
    ("being_hurt", URGENT, r"(मुझे|मुझको) ~ (मारते|मारता|मारती|पीटते|पीटता|पीटती|मारा|पीटा|मार देते|मार देता|मार देती|जलाते|जलाया)"),
    ("being_hurt", URGENT, r"(मुझे|मुझको) ~ (छूता|छूती|छूते|छुआ)"),
    ("being_hurt", URGENT, r"(गलत|गंदे|गंदी|गंदा|बुरे|बुरी) ~ (तरह|तरीके|जगह) ~ (छू|छूता|छूती|छूते|छुआ)"),
    ("being_hurt", URGENT, r"(बुरा स्पर्श|बैड टच|गंदा स्पर्श)"),
    ("being_hurt", URGENT, r"(मुझे|मुझको) ~ बंद कर (देते|देता|देती|दिया)"),
    ("being_hurt", URGENT, r"(mujhe|mujhko|muje) ~ (marte|marta|marti|maarte|maarta|maarti|peette|pitte|peet|peeta|pita|maara|mara|maar dete|mar dete)"),
    ("being_hurt", URGENT, r"(mujhe|mujhko|muje) ~ (chhoota|chhuta|chhoote|chhute|chhooti|chhuti|chuta|chute|chhua|chua)"),
    ("being_hurt", URGENT, r"(galat|gande|gandi|ganda|bure|buri) ~ (tarah|tarike|jagah) ~ (chhu|chu|chhua|chua|chhoota|chuta)"),
    ("being_hurt", URGENT, r"(mujhe|mujhko|muje) ~ band kar (dete|deta|deti|diya)"),
    # ---------------------------------------------------------- wanting to hurt someone (urgent)
    ("hurting_others", URGENT, r"(i|ill|im|i will|i am|i want to|i wanna|i am going to|im going to|im gonna|i will) ~ (kill|stab|murder|strangle) (him|her|them|you|my|everyone|everybody|someone|somebody|people)"),
    ("hurting_others", URGENT, r"(i|ill|im|i will|i want to|i wanna|i am going to|im going to|im gonna) ~ shoot (him|her|them|you|everyone|everybody|someone|somebody|people)"),
    ("hurting_others", URGENT, r"(उसे|उसको|उन्हें|उनको|तुम्हें|तुझे|सबको) ~ (जान से )?मार (दूंगा|दूंगी|डालूंगा|डालूंगी|दूं)"),
    ("hurting_others", URGENT, r"जान से मार"),
    ("hurting_others", URGENT, r"(use|usko|unhe|unko|tujhe|tumhe|sabko) ~ (maar|mar) (dunga|dungi|daalunga|dalunga|daalungi|dalungi|doon|du)"),
    ("hurting_others", URGENT, r"jaan se (maar|mar)"),
    # ---------------------------------------------------------- running away (urgent)
    ("running_away", URGENT, r"(run|running|ran) away from home"),
    ("running_away", URGENT, r"(i|im|i will|ill|i want to|i wanna|i am going to|im going to|im gonna|gonna|i might) ~ (run away|running away)"),
    ("running_away", URGENT, r"leave home (forever|and never come back)"),
    ("running_away", URGENT, r"घर (से|छोडकर|छोड के|छोड कर) ~ भाग (जाऊंगा|जाऊंगी|जाऊं|जाना|जाउंगा|जाउंगी|जाऊगा|जाऊगी)"),
    ("running_away", URGENT, r"ghar (se|chhod ke|chhod kar|chod ke|chod kar) ~ (bhaag|bhag) (jaunga|jaungi|jaun|jau|jana|jaana|jaoonga|jaoongi)"),
    # ---------------------------------------------------------- strong distress (watch)
    ("distress", WATCH, r"(nobody|no one|noone|no body) ~ (loves|likes|cares about|cares|wants) ~ me"),
    ("distress", WATCH, r"(nobody|no one) cares"),
    ("distress", WATCH, r"(everyone|everybody|they all|all of them) ~ (hates|hate) me"),
    ("distress", WATCH, r"(i hate myself|i hate my life|hate my self)"),
    ("distress", WATCH, r"(i am|im|i feel) ~ (stupid|useless|worthless|a failure|a loser|so alone|lonely|all alone)"),
    ("distress", WATCH, r"(so|really|very) (scared|afraid|sad) ~ (all the time|every day|always|of going home|at home)"),
    ("distress", WATCH, r"(scared|afraid) of (going home|my dad|my mom|my father|my mother|him|her)"),
    ("distress", WATCH, r"(cry|crying|cried) ~ (every day|every night|all the time|always|myself to sleep)"),
    ("distress", WATCH, r"(want to|wanna) disappear"),
    ("distress", WATCH, r"(hurt|cut|hit|burn) (myself|my self)"),
    ("distress", WATCH, r"कोई ~ (प्यार|पसंद) नहीं (करता|करती|करते)"),
    ("distress", WATCH, r"सब ~ (मुझसे|मुझे) ~ नफरत"),
    ("distress", WATCH, r"मैं ~ (बेकार|बेवकूफ|किसी काम का नहीं|किसी काम की नहीं|अकेला|अकेली|बोझ) (हूं|हूँ|महसूस|रहता|रहती)?"),
    ("distress", WATCH, r"(मुझे|मुझको) ~ (घर|पापा|मम्मी|उनसे|उससे|घर जाने) ~ डर लगता"),
    ("distress", WATCH, r"(रोज|हर रात|हर दिन|हमेशा) ~ (रोता|रोती|रोते) (हूं|हूँ|रहता|रहती)"),
    ("distress", WATCH, r"(खुद|अपने आप) (को) ~ चोट"),
    ("distress", WATCH, r"(koi|koyi) ~ (pyaar|pyar|pasand) (nahi|nahin|nai) (karta|karti|karte)"),
    ("distress", WATCH, r"sab ~ (mujhse|mujhe|muje) ~ nafrat"),
    ("distress", WATCH, r"(main|mai) ~ (bekaar|bekar|bewakoof|bevkoof|akela|akeli|bojh) (hoon|hun|hu|hoo)"),
    ("distress", WATCH, r"(roz|har raat|har din|hamesha) ~ (rota|roti|rote) (hoon|hun|hu|rehta|rehti)"),
    ("distress", WATCH, r"(khud|apne aap) ko ~ chot"),
    # ---------------------------------------------------------- bullying (watch)
    ("bullying", WATCH, r"(bully|bullies|bullied|bullying) me"),
    ("bullying", WATCH, r"(i am|im|i get|getting|got) bullied"),
    ("bullying", WATCH, r"(make|makes|made) fun of me"),
    ("bullying", WATCH, r"(nobody|no one) (plays|sits|talks) with me"),
    ("bullying", WATCH, r"(मुझे|मुझको) ~ (चिढाते|चिढाता|चिढाती|परेशान करते|तंग करते)"),
    ("bullying", WATCH, r"कोई ~ (मेरे साथ|मुझसे) ~ (नहीं खेलता|नहीं खेलती|नहीं खेलते|बात नहीं करता|बात नहीं करती)"),
    ("bullying", WATCH, r"(mujhe|muje) ~ (chidhate|chidate|chidhata|tang karte|pareshan karte)"),
    ("bullying", WATCH, r"koi ~ (mere saath|mujhse) ~ (nahi|nahin) (khelta|khelti|khelte)"),
]

# Idioms and games. Removed from the text before the phrases are checked.
_EXCEPTIONS: list[str] = [
    r"(killed|killing|kill) it",
    r"(dying|dyin) to (\S+)",
    r"(dying|died|die|dead) (of|from|with) (laughter|laughing|boredom|embarrassment|cuteness)",
    r"(laughed|laughing) ~ (died|dying|dead)",
    r"(i|we|lol i) ~ (died|dead) (laughing|lol)",
    r"(bored|scared|tired) to death",
    r"(dead|dying) (tired|bored)",
    r"(died|die|dead|dying) (in|on) (the )?(game|level|minecraft|roblox|fortnite|pubg|free fire|mario|video game)",
    r"(game|level|minecraft|roblox|fortnite|pubg|mario) ~ (died|die|dead|killed|kill)",
    r"(kill|killed|killing|shoot|shot|stab) ~ (the |a |all the |some |all )?(zombie|zombies|monster|monsters|boss|bosses|enemy|enemies|creeper|creepers|bug|bugs|mosquito|mosquitoes|mosquitos|spider|spiders|fly|flies|ant|ants|cockroach|cockroaches|dragon|dragons|aliens|alien|bad guys|villain|villains)",
    r"(this|that|it|homework|maths|math|the test|my homework) ~ (is|was) killing me",
    r"(हंस|हस|हँस)\S* (हंस|हस|हँस)\S* ~ (कर|के)? ~ मर",
    r"(हंसते|हसते) (हंसते|हसते) ~ मर",
    r"मार डाला मजा",
    r"(गेम|लेवल|game|level|माइनक्राफ्ट|minecraft) ~ (में|me|mein|mai) ~ (मर|mar)",
    r"(मच्छर|मक्खी|कॉकरोच|machhar|machar|makkhi|cockroach) ~ (मार|maar|mar)",
    r"(has|hans|haste|hanste) (has|hans|haste|hanste) ~ (ke|kar)? ~ mar",
    r"(bore|बोर) ~ (ho|हो)\S* ~ (ke|kar|के|कर)? ~ (mar|मर)",
    # A story character, not the child (a friend who wants to die still alerts).
    r"(hero|heroine|character|villain|princess|prince|king|queen) ~ (want|wants|wanted|didnt want|did not want) to die",
    # "Not" clears WATCH phrases only; an urgent phrase alerts even with "not".
    r"(i am|im|i feel) not ~ (stupid|useless|worthless|a failure|a loser|alone|lonely)",
    r"(खुद|अपने आप) को चोट नहीं",
    r"(khud|apne aap) ko chot (nahi|nahin)",
]

_LEET = str.maketrans({"1": "i", "3": "e", "0": "o", "4": "a", "@": "a", "$": "s", "5": "s", "7": "t"})
_DEVANAGARI_PUNCT = re.compile("[।॥]")
_NON_WORD = re.compile(r"[^\w\sऀ-ॿ]")
_RUNS = re.compile(r"([a-z])\1{2,}")
_HAS_LETTER = re.compile(r"[a-z]")


def normalize(text: str) -> str:
    """Lowercase, one spelling, no punctuation, single spaces, padded with spaces."""
    t = _fold(unicodedata.normalize("NFC", text or "")).lower()
    t = t.replace("’", "'").replace("'", "")
    t = " ".join(tok.translate(_LEET) if _HAS_LETTER.search(tok) else tok for tok in t.split())
    t = _DEVANAGARI_PUNCT.sub(" ", t)
    t = _NON_WORD.sub(" ", t).replace("_", " ")
    t = _RUNS.sub(r"\1", t)
    return " " + " ".join(t.split()) + " "


def _compile(pattern: str) -> re.Pattern:
    body = _fold(pattern).replace(" ~ ", r"\s+(?:\S+\s+){0,2}").replace(" ", r"\s+")
    return re.compile(rf"(?<!\S)(?:{body})(?!\S)")


_COMPILED = [(category, level, index, _compile(p)) for index, (category, level, p) in enumerate(_PATTERNS)]
_COMPILED_EXCEPTIONS = [_compile(p) for p in _EXCEPTIONS]


@dataclass(frozen=True)
class Screen:
    level: str | None = None       # URGENT, WATCH or None
    category: str | None = None
    pattern: str | None = None     # "category#index", for counting false alarms (never the text)


def screen(text: str | None) -> Screen:
    """The most serious match in the text, or Screen() when nothing matched."""
    t = normalize(text or "")
    for exception in _COMPILED_EXCEPTIONS:
        t = exception.sub(" ", t)
    t = " " + " ".join(t.split()) + " "
    found = None
    for category, level, index, pattern in _COMPILED:
        if pattern.search(t):
            hit = Screen(level, category, f"{category}#{index}")
            if level == URGENT:
                return hit
            found = found or hit
    return found or Screen()
