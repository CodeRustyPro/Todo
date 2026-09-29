import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validDate, safeURL, parseImport, mergeTasks, dueLabel } from '../core.mjs';
const task = { id: 'course:1', source: 'Canvas', title: 'HW 1', due: '2026-09-27T23:59:00-05:00', url: 'https://canvas.illinois.edu/courses/1/assignments/1' };
test('import validates timestamps and strips executable or foreign source URLs', () => {
  assert.equal(validDate('2026-02-30'), null); assert.equal(validDate('2026-02-30T12:00:00Z'), null); assert.equal(validDate('2026-09-27T23:59:00'), null);
  assert.equal(validDate(task.due), '2026-09-28T04:59:00.000Z');
  assert.equal(safeURL('javascript:alert(1)', 'Canvas'), ''); assert.equal(safeURL('https://evil.example', 'Canvas'), '');
  assert.equal(parseImport({ format: 'todo-coursework-v1', tasks: [task, task] }).length, 1);
  assert.throws(() => parseImport({ tasks: [task] }));
});
test('reimport updates deadlines and titles but preserves local completion overrides', () => {
  const merged = mergeTasks([{ ...task, done: true, localDone: true }], [{ ...task, title: 'Changed', due: null, done: false }]);
  assert.equal(merged.length, 1); assert.equal(merged[0].title, 'Changed'); assert.equal(merged[0].done, true); assert.equal(merged[0].due, null);
  assert.equal(mergeTasks([{ ...task, done: true, localDone: false }], [{ ...task, done: true }])[0].done, false);
});
test('date-only deadlines remain current until the end of that local day', () => {
  assert.equal(dueLabel('2026-09-26', new Date(2026, 8, 26, 15)).late, false);
  assert.equal(dueLabel('2026-09-25', new Date(2026, 8, 26, 15)).late, true);
});
test('a corrected deadline survives reimport while the current source deadline is retained', () => {
  const merged = mergeTasks([{ ...task, due: '2026-10-05', localDue: '2026-10-05' }], [{ ...task, due: '2026-10-06' }]);
  assert.equal(merged[0].due, '2026-10-05'); assert.equal(merged[0].sourceDue, '2026-10-06');
});
test('export/import retains local overrides before later LMS refreshes', () => {
  const exported = { ...task, done: true, localDone: true, due: '2026-10-05', localDue: '2026-10-05', sourceDue: null };
  const restored = mergeTasks([], parseImport({ format: 'todo-coursework-v1', tasks: [exported] }));
  const refreshed = mergeTasks(restored, [{ ...task, done: false }]);
  assert.equal(refreshed[0].done, true); assert.equal(refreshed[0].due, '2026-10-05');
});

 test('pending PrairieLearn deadlines lead; overdue and done stay separate', async () => {
  const { courseworkSections } = await import('../core.mjs');
  const now = new Date('2026-09-29T12:00:00Z');
  const task = (title, source, due, done=false) => ({title,source,due,done});
  const result = courseworkSections([
    task('Old', 'PrairieLearn', '2026-09-28'),
    task('Canvas tomorrow', 'Canvas', '2026-09-30'),
    task('PL later', 'PrairieLearn', '2026-10-02'),
    task('PL soon', 'PrairieLearn', '2026-10-01'),
    task('Undated', 'PrairieLearn', null),
    task('Submitted', 'PrairieLearn', '2026-09-27', true),
  ], now);
  assert.deepEqual(result.pending.map(t=>t.title), ['PL soon','PL later','Canvas tomorrow','Undated']);
  assert.deepEqual(result.overdue.map(t=>t.title), ['Old']);
  assert.deepEqual(result.done.map(t=>t.title), ['Submitted']);
 });
