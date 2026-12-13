/**
 * API client for communicating with the ADHD Focus Coach backend.
 *
 * Pattern taken from clerk_test/index.html:
 *   - Get a Clerk session token
 *   - Send it as `Authorization: Bearer <token>`
 *   - Backend validates via Clerk JWKS
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

/**
 * Make an authenticated request to the backend API.
 */
export async function apiRequest(path, { getToken, method = "GET", body, headers: extraHeaders } = {}) {
  if (!getToken) {
    throw new Error("No getToken function provided. User must be signed in.");
  }

  const token = await getToken();
  if (!token) {
    throw new Error("No active Clerk session. Sign in again.");
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    ...extraHeaders,
  };

  if (body) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const message =
      data?.detail || data?.message || (typeof data === "string" ? data : JSON.stringify(data));
    throw new Error(`HTTP ${res.status}: ${message}`);
  }

  return data;
}

// ─── Auth endpoints ──────────────────────────────────────────

/** POST /auth/onboard — register user in the app after Clerk signup */
export async function onboardUser(getToken, role = "CAREGIVER") {
  return apiRequest("/auth/onboard", {
    getToken,
    method: "POST",
    body: { role },
  });
}

/** GET /auth/me — get the current application user */
export async function getMe(getToken) {
  return apiRequest("/auth/me", { getToken });
}

/** PATCH /auth/me — the caregiver saves their own app language ("en" | "hi") */
export async function updateMe(getToken, updates) {
  return apiRequest("/auth/me", { getToken, method: "PATCH", body: updates });
}

// ─── Caregiver PIN (optional, for switching back on a shared device) ──

/** GET /auth/caregiver-pin — {is_set} */
export async function getCaregiverPinStatus(getToken) {
  return apiRequest("/auth/caregiver-pin", { getToken });
}

/** PUT /auth/caregiver-pin — set or change the PIN (4–6 digits) */
export async function setCaregiverPin(getToken, pin) {
  return apiRequest("/auth/caregiver-pin", { getToken, method: "PUT", body: { pin } });
}

/** DELETE /auth/caregiver-pin — remove the PIN */
export async function removeCaregiverPin(getToken) {
  return apiRequest("/auth/caregiver-pin", { getToken, method: "DELETE" });
}

/** POST /auth/caregiver-unlock — from a child session: PIN -> caregiver sign-in ticket */
export async function caregiverUnlock(getToken, pin) {
  return apiRequest("/auth/caregiver-unlock", { getToken, method: "POST", body: { pin } });
}

// ─── Child endpoints ─────────────────────────────────────────

/** POST /children — caregiver creates a child profile + Clerk account */
export async function createChild(getToken, childData) {
  return apiRequest("/children", {
    getToken,
    method: "POST",
    body: childData,
  });
}

/** GET /children — caregiver lists all their children */
export async function listChildren(getToken) {
  return apiRequest("/children", { getToken });
}

/** GET /children/:id — get a specific child profile */
export async function getChild(getToken, childId) {
  return apiRequest(`/children/${childId}`, { getToken });
}

/** PATCH /children/:id — update a child profile */
export async function updateChild(getToken, childId, updates) {
  return apiRequest(`/children/${childId}`, {
    getToken,
    method: "PATCH",
    body: updates,
  });
}

/** DELETE /children/:id — soft-delete a child profile */
export async function deleteChild(getToken, childId) {
  return apiRequest(`/children/${childId}`, {
    getToken,
    method: "DELETE",
  });
}

/** GET /children/:id/login — caregiver sees the child's sign-in username */
export async function getChildLogin(getToken, childId) {
  return apiRequest(`/children/${childId}/login`, { getToken });
}

/** POST /children/:id/reset-password — new password, returned once */
export async function resetChildPassword(getToken, childId, password = null) {
  return apiRequest(`/children/${childId}/reset-password`, {
    getToken,
    method: "POST",
    body: password ? { password } : undefined,
  });
}

/** POST /children/:id/sign-in-ticket — caregiver hands the device to the child */
export async function getChildSignInTicket(getToken, childId) {
  return apiRequest(`/children/${childId}/sign-in-ticket`, { getToken, method: "POST" });
}

/** GET /children/:id/export — export all data for a child */
export async function exportChild(getToken, childId) {
  return apiRequest(`/children/${childId}/export`, { getToken });
}

// ─── Progress endpoints ───────────────────────────────────────
function childQuery(childId) {
  return childId ? `?child_id=${childId}` : "";
}

/** GET /progress — recalculated progress snapshot */
export async function getProgress(getToken, childId = null) {
  return apiRequest(`/progress${childQuery(childId)}`, { getToken });
}

/** GET /progress/summary — counts, streak and completion rate */
export async function getProgressSummary(getToken, childId = null) {
  return apiRequest(`/progress/summary${childQuery(childId)}`, { getToken });
}

/** GET /progress/streak — current and longest streak */
export async function getProgressStreak(getToken, childId = null) {
  return apiRequest(`/progress/streak${childQuery(childId)}`, { getToken });
}

/** GET /children/:id/feedback — caregiver views feedback for a child */
export async function getChildFeedback(getToken, childId) {
  return apiRequest(`/children/${childId}/feedback`, { getToken });
}

// ─── Task endpoints ───────────────────────────────────────────

/** POST /tasks — caregiver creates a new task */
export async function createTask(getToken, taskData) {
  return apiRequest("/tasks", {
    getToken,
    method: "POST",
    body: taskData,
  });
}

/**
 * GET /tasks?child_id=X&day=YYYY-MM-DD — list tasks (caregiver sees all, child sees own).
 * With `day` (an India day): that day's tasks, unfinished ones from earlier days included.
 */
export async function listTasks(getToken, childId = null, day = null) {
  const params = new URLSearchParams();
  if (childId) params.set("child_id", childId);
  if (day) params.set("day", day);
  const qs = params.toString();
  return apiRequest(`/tasks${qs ? `?${qs}` : ""}`, { getToken });
}

/** GET /tasks/:id — get single task */
export async function getTask(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}`, { getToken });
}

/** PATCH /tasks/:id — caregiver updates task */
export async function updateTask(getToken, taskId, updates) {
  return apiRequest(`/tasks/${taskId}`, {
    getToken,
    method: "PATCH",
    body: updates,
  });
}

/** DELETE /tasks/:id — caregiver deletes task */
export async function deleteTask(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}`, {
    getToken,
    method: "DELETE",
  });
}

/** GET /tasks/:id/steps — get steps for a task */
export async function getTaskSteps(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/steps`, { getToken });
}

/** POST /tasks/:id/breakdown — AI generates steps for the task */
export async function breakdownTask(getToken, taskId, idempotencyKey = null) {
  return apiRequest(`/tasks/${taskId}/breakdown`, {
    getToken,
    method: "POST",
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
  });
}

// ─── Focus Session endpoints (Child only) ────────────────────

/** POST /tasks/:id/start — child starts focus session */
export async function startFocus(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/start`, { getToken, method: "POST" });
}

/** GET /tasks/:id/focus-state — poll current focus state */
export async function getFocusState(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/focus-state`, { getToken });
}

/** POST /tasks/:id/steps/:stepId/complete — child marks step done */
export async function completeStep(getToken, taskId, stepId, expectedStepPosition) {
  return apiRequest(`/tasks/${taskId}/steps/${stepId}/complete`, {
    getToken,
    method: "POST",
    body: { expected_step_position: expectedStepPosition },
  });
}

/** POST /tasks/:id/steps/:stepId/stuck — child says they're stuck, AI helps */
export async function handleStuck(getToken, taskId, stepId, reason, expectedStepPosition, idempotencyKey = null) {
  return apiRequest(`/tasks/${taskId}/steps/${stepId}/stuck`, {
    getToken,
    method: "POST",
    body: { reason, expected_step_position: expectedStepPosition },
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
  });
}

/** POST /tasks/:id/break — child takes a break */
export async function takeBreak(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/break`, { getToken, method: "POST" });
}

/** POST /tasks/:id/resume — child resumes from break */
export async function resumeFocus(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/resume`, { getToken, method: "POST" });
}

/** POST /tasks/:id/lets-go — child responds to inactivity prompt */
export async function letsGo(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/lets-go`, { getToken, method: "POST" });
}

// ─── Buddy's lines (child only) ───────────────────────────────

/** GET /tasks/:id/buddy-lines — 3 lines per moment with Rive moods, and task_was_hard */
export async function getBuddyLines(getToken, taskId) {
  return apiRequest(`/tasks/${taskId}/buddy-lines`, { getToken });
}

/** GET /buddy/today — {hard_day, line}: a hard_day line after a hard day */
export async function getBuddyToday(getToken) {
  return apiRequest("/buddy/today", { getToken });
}

// ─── Feedback endpoints ───────────────────────────────────────

/** POST /tasks/:id/feedback — child submits post-task feedback */
export async function submitFeedback(getToken, taskId, feedbackData) {
  return apiRequest(`/tasks/${taskId}/feedback`, {
    getToken,
    method: "POST",
    body: feedbackData,
  });
}

// ─── Notification endpoints ───────────────────────────────────

/** GET /notifications — list notifications for current user (each with `read`) */
export async function getNotifications(getToken) {
  return apiRequest("/notifications", { getToken });
}

/** POST /notifications/read-all — mark every notification read for this reader */
export async function markAllNotificationsRead(getToken) {
  return apiRequest("/notifications/read-all", { getToken, method: "POST" });
}

// ─── Market and the buddy's look ──────────────────────────────

/** GET /market — points and accessory unlock levels (a child may leave out child_id) */
export async function getMarket(getToken, childId = null) {
  return apiRequest(`/market${childQuery(childId)}`, { getToken });
}

/** GET /children/:id/avatar — {character, accessories} */
export async function getAvatar(getToken, childId) {
  return apiRequest(`/children/${childId}/avatar`, { getToken });
}

/** PUT /children/:id/avatar — save the buddy's look (403 when an item is still locked) */
export async function saveAvatar(getToken, childId, avatar) {
  return apiRequest(`/children/${childId}/avatar`, { getToken, method: "PUT", body: avatar });
}

/** POST /auth/consent — the caregiver agrees to this version of the privacy notice */
export async function giveConsent(getToken, version) {
  return apiRequest("/auth/consent", { getToken, method: "POST", body: { version } });
}

/** GET /auth/me/export — everything stored about the caregiver and their children */
export async function exportMyData(getToken) {
  return apiRequest("/auth/me/export", { getToken });
}

/** DELETE /auth/me — the caregiver's account and all their children's data, for good */
export async function deleteMyAccount(getToken) {
  return apiRequest("/auth/me", { getToken, method: "DELETE", body: { confirm: true } });
}

/** GET /push/key — the server's public VAPID key (enabled: false when push is off) */
export async function getPushKey(getToken) {
  return apiRequest("/push/key", { getToken });
}

/** GET /push/subscriptions — how many of the caregiver's devices get urgent alerts */
export async function getPushDevices(getToken) {
  return apiRequest("/push/subscriptions", { getToken });
}

/** POST /push/subscriptions — this device gets urgent alerts */
export async function savePushSubscription(getToken, body) {
  return apiRequest("/push/subscriptions", { getToken, method: "POST", body });
}

/** DELETE /push/subscriptions — this device no longer gets urgent alerts */
export async function removePushSubscription(getToken, endpoint) {
  return apiRequest("/push/subscriptions", { getToken, method: "DELETE", body: { endpoint } });
}

/** PUT /children/:id/sound — the child's sounds on or off: {on} */
export async function setSound(getToken, childId, on) {
  return apiRequest(`/children/${childId}/sound`, { getToken, method: "PUT", body: { on } });
}

// ─── The caregiver: notes from the child, memories, weekly notes ──

/** GET /children/:id/alerts — {helplines, alerts: [{id, level, category, source, text, status, created_at}]} */
export async function getChildAlerts(getToken, childId) {
  return apiRequest(`/children/${childId}/alerts`, { getToken });
}

/** POST /children/:id/alerts/:alertId/seen */
export async function markAlertSeen(getToken, childId, alertId) {
  return apiRequest(`/children/${childId}/alerts/${alertId}/seen`, { getToken, method: "POST" });
}

/** POST /children/:id/alerts/:alertId/not-a-worry */
export async function markAlertNotAWorry(getToken, childId, alertId) {
  return apiRequest(`/children/${childId}/alerts/${alertId}/not-a-worry`, { getToken, method: "POST" });
}

/** DELETE /children/:id/alerts/:alertId */
export async function deleteAlert(getToken, childId, alertId) {
  return apiRequest(`/children/${childId}/alerts/${alertId}`, { getToken, method: "DELETE" });
}

/** GET /children/:id/memories — {items: [{id, kind, text, source, created_at}], step_size} in the caregiver's language */
export async function getMemories(getToken, childId) {
  return apiRequest(`/children/${childId}/memories`, { getToken });
}

/** DELETE /children/:id/memories/:memoryId — forget one */
export async function deleteMemory(getToken, childId, memoryId) {
  return apiRequest(`/children/${childId}/memories/${memoryId}`, { getToken, method: "DELETE" });
}

/** DELETE /children/:id/memories — forget everything */
export async function forgetMemories(getToken, childId) {
  return apiRequest(`/children/${childId}/memories`, { getToken, method: "DELETE" });
}

/** GET /children/:id/insights — this week's notes in the caregiver's language, with the numbers */
export async function getInsights(getToken, childId) {
  return apiRequest(`/children/${childId}/insights`, { getToken });
}
