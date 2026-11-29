// L54-split-join: the builtins split(s) on a literal separator and join(s). Its row is in DESIGN.md "Leaves".
//
// split is a code-point split, not a regular-expression one: a non-empty separator is searched literally, left to
// right and non-overlapping; an empty one cuts the input into its code points. join is the reduce jq's C code runs:
// a null accumulator becomes "", each later element adds the separator first, and every element is stringified
// (null "", strings as they are, numbers by formatNumber's text, booleans "true"/"false"; arrays and objects pass
// through so the registered + raises jq's additive error on them).

import { formatNumber } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { defineBuiltin, operatorOf } from '../core/registry.js';
import { isObject } from '../core/value.js';

function splitText(text, separator) {
  if (separator === '') return Array.from(text);
  if (text === '') return [];
  const pieces = [];
  let start = 0;
  for (;;) {
    const found = text.indexOf(separator, start);
    if (found < 0) break;
    pieces.push(text.slice(start, found));
    start = found + separator.length;
  }
  pieces.push(text.slice(start));
  return pieces;
}

function split(input, separator) {
  if (typeof input !== 'string' || typeof separator !== 'string') {
    throw new JqError('split input and separator must be strings');
  }
  return splitText(input, separator);
}

function joinText(value) {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return value;
}

function join(input, separator) {
  if (!Array.isArray(input) && !isObject(input)) {
    throw new JqError(`Cannot iterate over ${describe(input)}`);
  }
  const add = operatorOf('+');
  const items = Array.isArray(input) ? input : Object.values(input);
  let accumulator = null;
  for (const item of items) {
    if (accumulator === null) accumulator = '';
    else accumulator = add(accumulator, separator);
    accumulator = add(accumulator, joinText(item));
  }
  return accumulator === null ? '' : accumulator;
}

defineBuiltin({ name: 'split', arity: 1, fn: split });
defineBuiltin({ name: 'join', arity: 1, fn: join });
