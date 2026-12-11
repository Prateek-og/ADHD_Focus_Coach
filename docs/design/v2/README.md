# Focus Buddy: UI and UX v2 (matched to the backend)

The design for the new frontend (Phase 3). Every screen here uses only features the backend has today.

- `laptop/`: 8 screens for windows 1024 px wide or more (sidebar layout, 1440 x 900 frame).
- `mobile/`: 8 screens for windows narrower than 1024 px (bottom tabs, 390 x 844 frame).
- `system/`: `Foundations.dc.html` (colours, type, spacing, components) and `BuddyMoods.dc.html` (the buddy's moods for Rive).
- `screenshots/`: a picture of each screen, for a quick look.

Each `.dc.html` file is plain HTML and CSS with inline styles. Take exact colours, sizes, spacing and text from it. The `{{ ... }}` parts and the script at the bottom are demo data and demo clicks, not real logic: replace them with real data from the API.

## Screens and where their data comes from

| Screen | Child or caregiver | Real data |
|---|---|---|
| Today | Child | Today's tasks and their status, the next task and its steps, points, streak |
| Focus | Child | The task's steps and timer, "I am stuck" (AI help), Break, "I am done" |
| Done | Child | Points earned, the feedback answer (Easy, Just right, Hard, Very hard), Buddy's reply |
| Me | Child | Buddy with the chosen accessory, points, streak, the closet (cap, scarf, glasses) |
| Market | Child | Accessories unlock when points reach their level. Nothing is bought or spent |
| Lock | Both | Caregiver PIN (4 digits, locks after 5 wrong tries), "Forgot PIN" goes to password sign-in |
| Grown-ups | Caregiver | Today's tasks with the child's feedback, Add a task, Change PIN, App language |
| Today in Hindi | Child | Same as Today, in formal Hindi using तुम for the child |

## Rules

- English and formal Hindi only, never Hinglish. Hindi uses तुम for the child and आप for the caregiver.
- Points never go down. The streak counts days in a row with a finished task.
- Feedback answers map to the backend's task difficulty: Easy, Just right, Hard, Very hard.
- Taken out because the backend does not have them yet: First and Then treats, real-life treats and caregiver approval, the "Saving for" goal, naming the buddy, the typed feedback box, "What your buddy remembers", auto-lock, the weekly chart, "What the buddy noticed". Phase 4 may bring some of them back.
