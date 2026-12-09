"""
Fixed fallback lines, used when the AI provider or the safety check fails.

They never include caregiver or child text, so they are always safe to show
without a safety check.
"""

BREAKDOWN_STEPS: list[tuple[str, int]] = [
    ("Get everything you need for this task ready.", 3),
    ("Do the first small part of the task.", 3),
    ("Check your work and finish the task.", 3),
]

# "I'm stuck" (simplify): this line is put in front of the step's own text
# (which already passed the safety check when it was created).
REFINE_PREFIX = "Just start with the first tiny part: "
REFINE_MINUTES = 2

# "I'm stuck" (split): this line goes first, then the original step.
DECOMPOSE_FIRST_STEP = ("Get everything you need for this step ready.", 2)
