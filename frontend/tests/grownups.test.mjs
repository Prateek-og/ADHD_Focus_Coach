import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  taskProgress, latestFeeling, feelingChip, dayHeading, taskForm, taskBody, repeatCode, priorityName,
  validPin,
} from '../src/lib/grownups.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const tr = (dict) => (key, vars = {}) => dict[key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);

test('task progress for the caregiver: done, started or not started', () => {
  assert.equal(taskProgress({ status: 'TaskStatus.COMPLETED' }), 'done');
  assert.equal(taskProgress({ status: 'IN_PROGRESS' }), 'started');
  assert.equal(taskProgress({ status: 'PENDING' }), 'notStarted');
});

test('each task shows the child\'s latest difficulty answer', () => {
  // The API lists feedback newest first; old rows keep the answer in `difficulty`.
  const felt = latestFeeling([
    { task_id: 1, task_difficulty: 'VERY_DIFFICULT' },
    { task_id: 1, task_difficulty: 'SUPER_EASY' },
    { task_id: 2, task_difficulty: null, difficulty: 'JUST_OKAY' },
    { task_id: 3, task_difficulty: null },
  ]);
  assert.equal(felt.get(1), 'VERY_DIFFICULT');
  assert.equal(felt.get(2), 'JUST_OKAY');
  assert.equal(felt.has(3), false);
  assert.deepEqual(feelingChip('SUPER_EASY'), { key: 'grown.felt.SUPER_EASY', tone: 'easy' });
  assert.deepEqual(feelingChip('A_LITTLE_DIFFICULT'), { key: 'grown.felt.A_LITTLE_DIFFICULT', tone: 'hard' });
  assert.deepEqual(feelingChip(undefined), { key: 'grown.felt.none', tone: 'none' });
  for (const k of ['SUPER_EASY', 'A_LITTLE_EASY', 'JUST_OKAY', 'A_LITTLE_DIFFICULT', 'VERY_DIFFICULT', 'none']) {
    assert.ok(en[`grown.felt.${k}`] && hi[`grown.felt.${k}`], k);
  }
});

test('the day heading is in the reader\'s language', () => {
  const wed = new Date(2026, 11, 9, 19, 0); // a Wednesday evening
  assert.equal(dayHeading(tr(en), 'en-IN', wed), 'Wednesday evening');
  assert.equal(dayHeading(tr(hi), 'hi-IN', wed), 'बुधवार शाम');
  assert.equal(dayHeading(tr(en), 'en-IN', new Date(2026, 11, 9, 9, 0)), 'Wednesday morning');
});

test('the task form sends what the backend accepts', () => {
  assert.equal(taskBody({ title: '   ' }), null);
  const body = taskBody({ title: ' Tidy up ', description: '', time: '', minutes: '500', priority: 'HIGH', repeat: 'WEEKLY', reward: '250' });
  assert.deepEqual(body, {
    title: 'Tidy up', description: null, scheduled_at: null, priority: 3,
    estimated_minutes: 90, recurrence: 'WEEKLY', reward_points: 100,
  });
  assert.equal(taskBody({ title: 'x', minutes: '', reward: '0', repeat: 'BOGUS' }).reward_points, null);
  assert.equal(taskBody({ title: 'x', minutes: '', reward: '0', repeat: 'BOGUS' }).recurrence, 'NONE');
  assert.match(taskBody({ title: 'x', time: '18:30' }).scheduled_at, /^\d{4}-\d\d-\d\dT/);
  // Editing shows the task's own values.
  const f = taskForm({ title: 'Read', description: 'p. 12', scheduled_at: null, estimated_minutes: 20, priority: 1, recurrence: 'Weekdays', reward_points: 25 });
  assert.deepEqual(f, { title: 'Read', description: 'p. 12', time: '', minutes: '20', priority: 'LOW', repeat: 'WEEKDAYS', reward: '25' });
  assert.equal(repeatCode(null), 'NONE');
  assert.equal(priorityName(2), 'NORMAL');
});

test('PIN rule: exactly 4 digits, 0 to 9 only', () => {
  assert.ok(validPin('1234') && validPin('0000'));
  for (const bad of ['123', '12345', '123456', '1234567', '12a4', '१२३४', '', null, undefined]) assert.ok(!validPin(bad), String(bad));
});

test('every caregiver feature from the old dashboard is still there', () => {
  const dialogs = read('../src/components/grownups/GrownDialogs.js');
  const settings = read('../src/components/grownups/SettingsScreen.js');
  const tasks = read('../src/components/grownups/TasksScreen.js');
  const form = read('../src/components/grownups/TaskForm.js');
  const overview = read('../src/components/grownups/OverviewScreen.js');
  // Hand the device to a child: one-time ticket first, then sign out.
  const hand = dialogs.slice(dialogs.indexOf('const hand = async'), dialogs.indexOf('return (', dialogs.indexOf('const hand = async')));
  assert.ok(hand.indexOf('getChildSignInTicket(') < hand.indexOf("savePendingTicket(sessionStorage, ticket, 'child')"));
  assert.ok(hand.indexOf('savePendingTicket(') < hand.indexOf("app.signOutTo('/login')"));
  // Add child and password reset show the sign-in once; the password is never kept.
  assert.match(dialogs, /createChild\(app\.getToken, \{/);
  assert.match(dialogs, /resetChildPassword\(app\.getToken, child\.id\)/);
  assert.match(dialogs, /title=\{cred \? t\('dash\.child\.signIn'[^}]*\}[^>]*locked>/);
  assert.doesNotMatch(dialogs + settings, /localStorage\.setItem\([^)]*password/i);
  // PIN: set, change, remove.
  assert.match(dialogs, /setCaregiverPin\(app\.getToken, a\)/);
  assert.match(settings, /removeCaregiverPin\(app\.getToken\)/);
  // Child profile: language and breaks are saved on the backend.
  assert.match(settings, /language: f\.language, max_breaks: Number\(f\.maxBreaks\) \|\| 3/);
  assert.match(overview, /updateChild\(app\.getToken, child\.id, \{ language: lang \}\)/);
  // Tasks: add with AI steps, edit, delete, and try the AI again.
  assert.match(form, /breakdownTask\(getToken, taskId, `create-\$\{taskId\}`\)/);
  assert.ok(form.indexOf('createTask(') < form.indexOf('makeSteps(app.getToken, created.id)'));
  assert.match(form, /updateTask\(app\.getToken, task\.id, body\)/);
  assert.match(tasks, /deleteTask\(app\.getToken, del\.id\)/);
  assert.match(tasks, /makeSteps\(app\.getToken, task\.id\)/);
  // Notifications are shown from their message code, in the reader's language.
  assert.match(overview, /n\.message_key \? t\(n\.message_key, n\.message_params \|\| \{\}\) : n\.message/);
});

test('the caregiver\'s language is saved on the backend and survives a child using the same device', () => {
  const provider = read('../src/components/app/AppProvider.js');
  assert.match(provider, /setLanguage\(await caregiverLanguage\(token, me\)\)/);
  assert.match(provider, /updateMe\(token, \{ language: old \}\)/); // the one-time move
  const mine = read('../src/components/grownups/MyLanguage.js');
  assert.match(mine, /await updateMe\(app\.getToken, \{ language: l \}\)/);
  assert.match(mine, /setLanguage\(before\)/); // a failed save puts the page back
  assert.doesNotMatch(mine, /localStorage/);
  const settings = read('../src/components/grownups/SettingsScreen.js');
  assert.match(settings, /useMyLanguage\(\)/); // the Settings card is the only place that changes it
  assert.doesNotMatch(settings, /localStorage|updateMe/);
});

test('the caregiver\'s own language is changed only in Settings, not in the sidebar or the top bar', () => {
  const shell = read('../src/components/grownups/GrownShell.js');
  assert.doesNotMatch(shell, /MyLanguage|LanguageButtons|LanguageSwitch/);
  const mine = read('../src/components/grownups/MyLanguage.js');
  assert.doesNotMatch(mine, /MyLanguageSwitch/);
  assert.match(mine, /ok \? translate\(l, 'grown\.myLang\.saved'/); // the message is in the new language
  assert.doesNotMatch(mine, /updateChild/); // never the child's language
  const settings = read('../src/components/grownups/SettingsScreen.js');
  assert.match(settings, /<Card title=\{t\('dash\.myLang\.title'\)\}>/);
  assert.doesNotMatch(read('../src/app/globals.css'), /\.my-lang/);
});

test('phones (under 768 px): slim top bar and a fixed bottom tab bar, child and grown-ups alike', () => {
  const shell = read('../src/components/grownups/GrownShell.js');
  assert.match(shell, /<nav className="gtabs"/);
  const child = read('../src/components/app/ChildShell.js');
  assert.match(child, /<header className="ctop">/);
  assert.match(child, /href="\/lock" className="ctop-lock"/);
  const css = read('../src/app/globals.css');
  const phone = css.slice(css.indexOf('@media (max-width: 767.98px)'));
  assert.match(phone, /\.ctabs, \.gtabs \{\s*position: fixed;/);
  assert.match(phone, /\.cmain-wrap \{ padding-bottom: calc\(var\(--tabbar\) \+ var\(--safe-b\)\); \}/);
  assert.match(phone, /\.gmain \{ padding-bottom: calc\(var\(--tabbar\) \+ var\(--safe-b\)\); \}/);
  assert.match(css, /--safe-b: env\(safe-area-inset-bottom/);
  assert.match(read('../src/app/layout.js'), /viewportFit: 'cover'/);
});

test('the Overview card says it changes the child\'s app, not this page', () => {
  assert.equal(en['grown.childLang'], 'Language of {name}’s app');
  assert.equal(en['grown.childLangNote'], 'This changes what {name} sees, not this page.');
  assert.equal(hi['grown.childLang'], '{name} के ऐप की भाषा');
  assert.equal(hi['grown.childLangNote'], 'इससे {name} को दिखने वाली भाषा बदलती है, यह पेज नहीं।');
  const overview = read('../src/components/grownups/OverviewScreen.js');
  assert.match(overview, /t\('grown\.childLangNote', \{ name: child\.name \}\)/);
  assert.match(overview, /updateChild\(app\.getToken, child\.id, \{ language: lang \}\)/);
  assert.doesNotMatch(overview, /setLanguage|updateMe/); // the page itself stays as it is
});

test('read marks, unlock levels and today\'s tasks come from the API', () => {
  const grown = read('../src/components/grownups/GrownData.js');
  assert.match(grown, /markAllNotificationsRead\(app\.getToken\)/);
  assert.match(grown, /notes\.list\.filter\(\(n\) => n\.read\)/);
  assert.doesNotMatch(grown, /localStorage/);
  const provider = read('../src/components/app/AppProvider.js');
  assert.match(provider, /listTasks\(token, childId, role === 'child' \? today : null\)/);
  assert.match(provider, /getMarket\(token, childId\)/);
  assert.match(read('../src/components/grownups/OverviewScreen.js'), /orderTasks\(app\.todayTasks\)/);
});

test('caregiver Hindi uses आप, never तुम', () => {
  for (const [k, v] of Object.entries(hi)) {
    if (!k.startsWith('grown.')) continue;
    assert.doesNotMatch(v, /(^|\s)(तुम|तुम्हारा|तुम्हें|करो|लिखो)(\s|[।?!,]|$)/, k);
  }
});
