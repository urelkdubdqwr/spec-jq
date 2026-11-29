// L33-add-any-all: add/0, add(f), any/0/1/2 and all/0/1/2 (DESIGN.md "Leaves"). add folds with jq's `+`, starting
// from null. any and all iterate arrays over their elements and objects over their values; a filter form evaluates
// its condition against each element (any/1, all/1) or each output of a generator (any/2, all/2), and stops as soon
// as the answer is known, exactly as jq's `condition or empty` and `condition and empty` do.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineBuiltin, operatorOf } from '../core/registry.js';
import { isObject, truthy } from '../core/value.js';

function valuesOf(input) {
  if (Array.isArray(input)) return input;
  if (isObject(input)) return Object.values(input);
  throw new JqError(`Cannot iterate over ${describe(input)}`);
}

function plus(left, right) {
  const add = operatorOf('+');
  if (add === undefined) throw new Error('spec-jq: no operator +');
  return add(left, right);
}

function addValues(values) {
  let total = null;
  for (const value of values) total = plus(total, value);
  return total;
}

function anyValue(input) {
  for (const value of valuesOf(input)) {
    if (truthy(value)) return true;
  }
  return false;
}

function allValue(input) {
  for (const value of valuesOf(input)) {
    if (!truthy(value)) return false;
  }
  return true;
}

function* addEach(input, [f]) {
  let total = null;
  for (const value of evaluate(f.node, input, f.env)) total = plus(total, value);
  yield total;
}

function* anyEach(input, [condition]) {
  for (const item of valuesOf(input)) {
    for (const result of evaluate(condition.node, item, condition.env)) {
      if (truthy(result)) {
        yield true;
        return;
      }
    }
  }
  yield false;
}

function* allEach(input, [condition]) {
  for (const item of valuesOf(input)) {
    for (const result of evaluate(condition.node, item, condition.env)) {
      if (!truthy(result)) {
        yield false;
        return;
      }
    }
  }
  yield true;
}

function* anySource(input, [source, condition]) {
  for (const item of evaluate(source.node, input, source.env)) {
    for (const result of evaluate(condition.node, item, condition.env)) {
      if (truthy(result)) {
        yield true;
        return;
      }
    }
  }
  yield false;
}

function* allSource(input, [source, condition]) {
  for (const item of evaluate(source.node, input, source.env)) {
    for (const result of evaluate(condition.node, item, condition.env)) {
      if (!truthy(result)) {
        yield false;
        return;
      }
    }
  }
  yield true;
}

defineBuiltin({ name: 'add', arity: 0, fn: (input) => addValues(valuesOf(input)) });
defineBuiltin({ name: 'add', arity: 1, gen: addEach });
defineBuiltin({ name: 'any', arity: 0, fn: anyValue });
defineBuiltin({ name: 'any', arity: 1, gen: anyEach });
defineBuiltin({ name: 'any', arity: 2, gen: anySource });
defineBuiltin({ name: 'all', arity: 0, fn: allValue });
defineBuiltin({ name: 'all', arity: 1, gen: allEach });
defineBuiltin({ name: 'all', arity: 2, gen: allSource });
