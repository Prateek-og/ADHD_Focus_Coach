"""Every fixed line obeys the language rule for its language and reader.

The fallback lines are shown without any check at run time, so a bad one must
fail here. Child lines use तुम and no polite verb forms; caregiver lines use आप.
Gender-neutral wording is reviewed by hand (nothing can check it), so a list of
gendered verb forms the child's lines must not use is checked too.
"""

import re

import pytest

from app.ai import buddy_lines, fallbacks
from app.ai.language import matches

# Verb forms that show the child's (or Buddy's) gender: कर रहे हो, सकते हो, गए, थक गई …
GENDERED = re.compile(
    r"(?<![ऀ-ॿ])(?:रहा|रही|रहे|सकता|सकती|सकते|गया|गई|गए|आया|आई|आए|थका|थकी|थके|चाहता|चाहती|चाहते)"
    r"(?![ऀ-ॿ])\s+(?:हो|हूँ|हूं|थे|थी|था)"
)


def child_lines():
    for language in ("en", "hi"):
        for text, _ in fallbacks.breakdown_steps(language):
            yield language, "breakdown", text
        yield language, "refine_prefix", fallbacks.refine_prefix(language)
        yield language, "decompose_first", fallbacks.decompose_first_step(language)[0]
        for moment in buddy_lines.MOMENTS:
            for text, _ in fallbacks.buddy_lines(language, moment):
                yield language, f"buddy.{moment}", text


@pytest.mark.parametrize("language, where, text", list(child_lines()))
def test_child_fallback_lines_obey_the_language_rule(language, where, text):
    assert matches(text.strip(), language, "child"), where
    if language == "hi":
        assert not GENDERED.search(text), f"{where}: gendered verb form in {text!r}"


@pytest.mark.parametrize("language", ["en", "hi"])
@pytest.mark.parametrize("moment", list(buddy_lines.MOMENTS))
def test_buddy_fallback_lines_follow_the_line_rules(language, moment):
    lines = fallbacks.buddy_lines(language, moment)
    assert len(lines) == buddy_lines.LINES_PER_MOMENT
    assert len({t for t, _ in lines}) == len(lines)
    for text, mood in lines:
        assert buddy_lines.line_ok(text, language), text
        assert mood in buddy_lines.MOMENTS[moment].allowed, text


def test_the_gendered_check_catches_what_it_should():
    assert GENDERED.search("तुम यह कर सकते हो")
    assert GENDERED.search("तुम थक गए हो")
    assert not GENDERED.search("यह काम आसान है")


@pytest.mark.parametrize("level", ["urgent", "watch"])
@pytest.mark.parametrize("language", ["en", "hi"])
def test_worry_replies_to_the_child(level, language):
    from app.safety import replies

    text = replies.child_reply(level, language)
    assert matches(text, language, "child")
    if language == "hi":
        assert not GENDERED.search(text), text
    assert ("1098" in text) == (level == "urgent")


@pytest.mark.parametrize("language", ["en", "hi"])
def test_caregiver_alert_texts(language):
    from app.safety import replies
    from app.services import notification_text

    for text in (replies.helplines(language), notification_text.child_worry(1, language)[2]):
        assert matches(text, language, "caregiver")
        for number in ("112", "1098", "14416"):
            assert number in text
