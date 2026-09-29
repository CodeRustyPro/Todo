const test = require('node:test');
const assert = require('node:assert/strict');
const parser = require('./parser');
const now = new Date(2026, 8, 13);

test('recognizes tasks and dates from the sample note', () => {
  assert.deepEqual(parser.interpret('ECE 210 HW3 due sept 15', now), { task: true, due: '2026-09-15', course: 'ECE 210' });
  assert.deepEqual(parser.interpret('CS 225 Lab conway sept 13 due', now), { task: true, due: '2026-09-13', course: 'CS 225' });
  assert.deepEqual(parser.interpret('Lin alg Syllabus quiz sept 11', now), { task: true, due: '2026-09-11', course: 'Linear Algebra' });
});

test('leaves vague fragments alone', () => {
  assert.equal(parser.interpret('undergrad research office hour', now).task, false);
  assert.equal(parser.interpret('silicon valley', now).task, false);
  assert.equal(parser.interpret('210 catchup', now).task, true);
});

test('handles relative dates and rejects impossible AI dates', () => {
  assert.equal(parser.extractDate('finish tomorrow', now), '2026-09-14');
  assert.equal(parser.extractDate('submit next Monday', now), '2026-09-14');
  assert.equal(parser.dateOnly('2026-02-30'), null);
  assert.equal(parser.dateOnly('2026-09-15'), '2026-09-15');
});
