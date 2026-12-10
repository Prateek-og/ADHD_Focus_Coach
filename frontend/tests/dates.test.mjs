import { test } from 'node:test';
import assert from 'node:assert/strict';
// Must be set before the first Date is used.
process.env.TZ = 'Asia/Kolkata';
const { apiDate, indiaDay, localToApi, localTime, showDateTime, showTime, timeToApi } = await import('../src/lib/dates.js');

test('API times without a zone are read as UTC', () => {
  assert.equal(apiDate('2026-12-08T11:30:00').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate('2026-12-08T11:30:00Z').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate('2026-12-08T17:00:00+05:30').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate(null), null);
  assert.equal(apiDate('nonsense'), null);
});

test('a time typed in India is sent as UTC and shown back unchanged', () => {
  const sent = localToApi('2026-12-15T18:30');
  assert.equal(sent, '2026-12-15T13:00:00.000Z');
  assert.equal(localTime('2026-12-15T13:00:00'), '18:30'); // as the API returns it
  assert.match(showDateTime('2026-12-15T13:00:00', 'en-IN'), /15\/12\/26.*6:30/);
  assert.equal(localToApi(''), null);
  assert.equal(localTime(null), '');
});

test('changing only the time keeps the task on its own day', () => {
  assert.equal(timeToApi('07:15', '2026-12-15T13:00:00'), '2026-12-15T01:45:00.000Z');
  // 02:00 on 16 December in India is still 15 December in UTC.
  assert.equal(timeToApi('03:00', '2026-12-15T20:30:00'), '2026-12-15T21:30:00.000Z');
  assert.equal(timeToApi('', '2026-12-15T13:00:00'), null);
});

test('Hindi dates and times have no Latin letters', () => {
  assert.doesNotMatch(showDateTime('2026-12-15T13:00:00', 'hi-IN') + showTime('2026-12-15T13:00:00', 'hi-IN'), /[A-Za-z]/);
});

test('streak days change at midnight in India, not at midnight UTC', () => {
  assert.equal(indiaDay(new Date('2026-12-09T18:29:00Z')), '2026-12-09'); // 23:59 in India
  assert.equal(indiaDay(new Date('2026-12-09T19:00:00Z')), '2026-12-10'); // 00:30 in India
  assert.equal(indiaDay(new Date('2026-12-10T14:00:00Z')), '2026-12-10');
});
