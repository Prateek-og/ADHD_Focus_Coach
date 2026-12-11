// Task helpers shared by Today, Focus and Grown-ups (src/lib/tasks.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  code, isDone, openSteps, taskMinutes, orderTasks, nextTask, pathState, tileFor, TILES, partOfDay, todayBuddyLine,
} from '../src/lib/tasks.js';

const task = (id, extra = {}) => ({ id, title: `T${id}`, status: 'TaskStatus.PENDING', scheduled_at: null, ...extra });

test('status codes are read with or without the enum prefix', () => {
  assert.equal(code('TaskStatus.COMPLETED'), 'COMPLETED');
  assert.equal(code('in_progress'), 'IN_PROGRESS');
  assert.ok(isDone({ status: 'COMPLETED' }) && !isDone({ status: 'PENDING' }));
});

test('open steps are in order and skip finished ones', () => {
  const steps = [
    { id: 3, position: 3, status: 'PENDING' },
    { id: 1, position: 1, status: 'TaskStepStatus.COMPLETED' },
    { id: 2, position: 2, status: 'IN_PROGRESS' },
    { id: 4, position: 4, status: 'SKIPPED' },
  ];
  assert.deepEqual(openSteps(steps).map((s) => s.id), [2, 3]);
  assert.deepEqual(openSteps(null), []);
});

test('task minutes: the task estimate, else the sum of its steps, else nothing', () => {
  assert.equal(taskMinutes({ estimated_minutes: 10 }, [{ estimated_minutes: 99 }]), 10);
  assert.equal(taskMinutes({}, [{ estimated_minutes: 3 }, { estimated_minutes: 4 }]), 7);
  assert.equal(taskMinutes({}, []), null);
});

test("today's path: timed tasks first in time order, then API order; input untouched", () => {
  const input = [task(1), task(2, { scheduled_at: '2026-12-11T12:00:00' }), task(3), task(4, { scheduled_at: '2026-12-11T08:00:00Z' })];
  assert.deepEqual(orderTasks(input).map((t) => t.id), [4, 2, 1, 3]);
  assert.deepEqual(input.map((t) => t.id), [1, 2, 3, 4]);
});

test('the task to do now: picked, else in progress, else first open; null when all done', () => {
  const tasks = [task(1, { status: 'COMPLETED' }), task(2), task(3, { status: 'IN_PROGRESS' }), task(4)];
  assert.equal(nextTask(tasks).id, 3);
  assert.equal(nextTask(tasks, '4').id, 4);
  assert.equal(nextTask(tasks, 1).id, 3, 'a finished task cannot be picked');
  assert.equal(nextTask([task(1)]).id, 1);
  assert.equal(nextTask([task(1, { status: 'COMPLETED' })]), null);
  assert.equal(pathState(tasks[0], tasks[2]), 'done');
  assert.equal(pathState(tasks[2], tasks[2]), 'now');
  assert.equal(pathState(tasks[3], tasks[2]), 'later');
});

test('tiles take turns, so neighbours look different', () => {
  assert.notDeepEqual(tileFor({ id: 1 }), tileFor({ id: 2 }));
  assert.ok(TILES.includes(tileFor({ id: 'x' })));
});

test('part of the day follows the clock', () => {
  const at = (h) => new Date(2026, 11, 11, h);
  assert.equal(partOfDay(at(8)), 'morning');
  assert.equal(partOfDay(at(13)), 'afternoon');
  assert.equal(partOfDay(at(19)), 'evening');
});

test("Buddy's line on Today fits the day", () => {
  const open = task(2);
  assert.equal(todayBuddyLine([], null).key, 'today.buddy.noTasks');
  assert.equal(todayBuddyLine([task(1, { status: 'COMPLETED' })], null).key, 'today.buddy.allDone');
  assert.deepEqual(todayBuddyLine([open], open), { key: 'today.buddy.start', vars: { title: 'T2' } });
  assert.equal(todayBuddyLine([task(1, { status: 'COMPLETED' }), open], open).key, 'today.buddy.oneDone');
  const two = [task(1, { status: 'COMPLETED' }), task(5, { status: 'COMPLETED' }), open];
  assert.deepEqual(todayBuddyLine(two, open), { key: 'today.buddy.someDone', vars: { n: 2, title: 'T2' } });
});
