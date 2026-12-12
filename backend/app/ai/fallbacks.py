"""
Fixed fallback lines, used when the AI provider or the safety check fails, or
when the AI reply breaks the language rule (app/ai/language.py).

They never include caregiver or child text, so they are always safe to show
without a safety check. Every line exists in English and formal Hindi.
"""

from app.ai.language import normalize

_LINES = {
    "en": {
        "breakdown": [
            ("Get everything you need for this task ready.", 3),
            ("Do the first small part of the task.", 3),
            ("Check your work and finish the task.", 3),
        ],
        # "I'm stuck" (simplify): put in front of the step's own text
        # (which already passed the safety check when it was created).
        "refine_prefix": "Just start with the first tiny part: ",
        # "I'm stuck" (split): this line goes first, then the original step.
        "decompose_first": ("Get everything you need for this step ready.", 2),
    },
    "hi": {
        "breakdown": [
            ("इस काम के लिए ज़रूरी सारी चीज़ें तैयार कर लो।", 3),
            ("काम का पहला छोटा हिस्सा करो।", 3),
            ("अपना काम जाँचो और उसे पूरा करो।", 3),
        ],
        "refine_prefix": "बस पहला छोटा हिस्सा शुरू करो: ",
        "decompose_first": ("इस कदम के लिए ज़रूरी सारी चीज़ें तैयार कर लो।", 2),
    },
}

REFINE_MINUTES = 2


def breakdown_steps(language: str) -> list[tuple[str, int]]:
    return _LINES[normalize(language)]["breakdown"]


def refine_prefix(language: str) -> str:
    return _LINES[normalize(language)]["refine_prefix"]


def decompose_first_step(language: str) -> tuple[str, int]:
    return _LINES[normalize(language)]["decompose_first"]


# Buddy's lines for each moment (app/ai/buddy_lines.py), as (text, Rive mood).
# Child audience: तुम forms, gender-neutral (no कर रहे हो / गए), also for the
# buddy itself (मैं यहीं हूँ, not मैं कर रहा हूँ). No questions, no emoji.
BUDDY_LINES = {
    "en": {
        "task_start": [
            ("Let us start with one small step.", 1),
            ("Here we go. One small step at a time.", 7),
            ("I am right here with you. Let us begin.", 2),
        ],
        "step_done": [
            ("Well done! One step finished.", 2),
            ("Great job! On to the next one.", 2),
            ("That step is done. Keep going!", 1),
        ],
        "break": [
            ("Rest a little. Drink some water and stretch.", 6),
            ("Take a slow breath. The timer waits for you.", 6),
            ("A short rest helps. Wiggle your fingers and toes.", 6),
        ],
        "still_there": [
            ("I am right here. Carry on whenever you like.", 7),
            ("No rush. Take your time.", 5),
            ("Slowly is fine. Just do one tiny part.", 5),
        ],
        "task_done": [
            ("The task is finished! Great work!", 3),
            ("You did it! Every step is done.", 3),
            ("All done. That was really good focus.", 2),
        ],
        "hard_day": [
            ("That was a hard one, and you kept trying. That matters a lot.", 5),
            ("Hard tasks are tough. You still kept going today.", 5),
            ("Rest now. Tomorrow is a fresh start.", 6),
        ],
    },
    "hi": {
        "task_start": [
            ("चलो, पहला छोटा कदम शुरू करो।", 1),
            ("एक बार में बस एक छोटा कदम। शुरू करो!", 7),
            ("मैं यहीं साथ हूँ। अब शुरुआत करो।", 2),
        ],
        "step_done": [
            ("बहुत बढ़िया! एक कदम पूरा हुआ।", 2),
            ("शाबाश! अब अगले कदम की बारी है।", 2),
            ("यह कदम हो गया। अब अगला कदम शुरू करो!", 1),
        ],
        "break": [
            ("थोड़ा आराम करो। पानी पियो और हाथ-पैर फैलाओ।", 6),
            ("धीरे से एक गहरी साँस लो। टाइमर रुका हुआ है।", 6),
            ("थोड़ा आराम अच्छा है। हाथों और पैरों की उँगलियाँ हिलाओ।", 6),
        ],
        "still_there": [
            ("मैं यहीं हूँ। जब मन हो, फिर से शुरू करो।", 7),
            ("कोई जल्दी नहीं। आराम से आगे बढ़ो।", 5),
            ("धीरे-धीरे भी ठीक है। बस एक छोटा हिस्सा करो।", 5),
        ],
        "task_done": [
            ("काम पूरा हो गया! शाबाश!", 3),
            ("हर कदम पूरा हुआ। बहुत बढ़िया!", 3),
            ("सब हो गया। बहुत अच्छा ध्यान लगाया!", 2),
        ],
        "hard_day": [
            ("यह काम मुश्किल था, फिर भी कोशिश जारी रही। यह बहुत बड़ी बात है।", 5),
            ("मुश्किल काम आसान नहीं होते। फिर भी आज कोशिश हुई।", 5),
            ("अब आराम करो। कल एक नई शुरुआत होगी।", 6),
        ],
    },
}


def buddy_lines(language: str, moment: str) -> list[tuple[str, int]]:
    return BUDDY_LINES[normalize(language)][moment]
