// L36-first-last: first, first(f), last, last(f), nth(n), nth(n; f) and isempty(f), in path mode too
// (DESIGN.md "Leaves"). first and last are `.[0]` and `.[-1]`; nth is `.[n]`, so all three use L06's indexValue
// and its exact errors. first(f) takes only the first output of f, last(f) the last, nth(n; f) the n-th (0-based;
// negative counts are rejected), and isempty(f) stops at the first output. The filter builtins are `gen` forms:
// the call leaf hands each argument as a closure {node, env}. Path mode evaluates f with evaluatePaths and yields
// its {path, value} pairs; last(f) is not path-trackable, so its paths handler reduces f in value mode and lets the
// path caller reject the value.

import { evaluate, evaluatePaths } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { indexValue } from '../eval/access.js';

// first/0 and last/0 are plain `.[0]` and `.[-1]`.
function* firstGen(input) {
  yield indexValue(input, 0);
}

function* lastGen(input) {
  yield indexValue(input, -1);
}

// nth/1 indexes the input by each output of n, in jq's order (the key runs first). Arrays and null follow
// indexValue; a non-number key gives indexValue's exact error, which is `Cannot index array with string ("a")`
// and its siblings. jq's nth uses `.[n]` here, not the subtraction of nth(n; f).
function* nthGen(input, args) {
  for (const key of evaluate(args[0].node, input, args[0].env)) {
    yield indexValue(input, key);
  }
}

// The first output of f, pulling nothing more.
function* firstFilter(input, args) {
  for (const value of evaluate(args[0].node, input, args[0].env)) {
    yield value;
    return;
  }
}

// The last output of f: every output is consumed, the last is yielded.
function* lastFilter(input, args) {
  let last;
  let found = false;
  for (const value of evaluate(args[0].node, input, args[0].env)) {
    last = value;
    found = true;
  }
  if (found) yield last;
}

// nth(n; f): n truncated toward zero; a negative (or NaN) count raises jq's message before f runs. The n-th
// output of f (0-based) is yielded and nothing after it is pulled; fewer outputs yield nothing.
function nthCount(value) {
  if (typeof value !== 'number' || Number.isNaN(value) || Math.trunc(value) < 0) {
    throw new JqError("nth doesn't support negative indices");
  }
  return Math.trunc(value);
}

function* nthFilter(input, args) {
  for (const raw of evaluate(args[0].node, input, args[0].env)) {
    const n = nthCount(raw);
    let i = 0;
    for (const value of evaluate(args[1].node, input, args[1].env)) {
      if (i === n) {
        yield value;
        return;
      }
      i += 1;
    }
  }
}

// isempty(f): true when f has no output, false at the first one.
function* isEmpty(input, args) {
  const iter = evaluate(args[0].node, input, args[0].env)[Symbol.iterator]();
  if (iter.next().done === false) {
    yield false;
    return;
  }
  yield true;
}

// --- path mode -----------------------------------------------------------------------------------------------------

// The path-mode step of first/0, last/0 and nth/1: the input's path joined to the index. The index must be legal
// for the input exactly as in value mode, so indexValue checks it; the resulting path carries the key.
function* indexPath(pv, key) {
  const value = indexValue(pv.value, key);
  yield { path: pv.path === null ? null : [...pv.path, key], value };
}

function* firstPaths(pv) {
  yield* indexPath(pv, 0);
}

function* lastPaths(pv) {
  yield* indexPath(pv, -1);
}

function* nthPaths(pv, args) {
  for (const key of evaluate(args[0].node, pv.value, args[0].env)) yield* indexPath(pv, key);
}

// The path-mode first(n): the first {path, value} of f, in path mode, and nothing more. Its value may be no path
// (path null), which the path caller rejects.
function* firstFilterPaths(pv, args) {
  for (const out of evaluatePaths(args[0].node, pv, args[0].env)) {
    yield out;
    return;
  }
}

// last(f) is not path-trackable: reduce in value mode over f, then hand the value on with no path, so the caller
// raises jq's "Invalid path expression with result ..." for it.
function* lastFilterPaths(pv, args) {
  let last;
  let found = false;
  for (const value of evaluate(args[0].node, pv.value, args[0].env)) {
    last = value;
    found = true;
  }
  if (found) yield { path: null, value: last };
}

// nth(n; f) in path mode: the n-th path output, with the same negative-count rule as value mode.
function* nthFilterPaths(pv, args) {
  for (const raw of evaluate(args[0].node, pv.value, args[0].env)) {
    const n = nthCount(raw);
    let i = 0;
    for (const out of evaluatePaths(args[1].node, pv, args[1].env)) {
      if (i === n) {
        yield out;
        return;
      }
      i += 1;
    }
  }
}

defineBuiltin({ name: 'first', arity: 0, gen: firstGen, paths: firstPaths });
defineBuiltin({ name: 'first', arity: 1, gen: firstFilter, paths: firstFilterPaths });
defineBuiltin({ name: 'last', arity: 0, gen: lastGen, paths: lastPaths });
defineBuiltin({ name: 'last', arity: 1, gen: lastFilter, paths: lastFilterPaths });
defineBuiltin({ name: 'nth', arity: 1, gen: nthGen, paths: nthPaths });
defineBuiltin({ name: 'nth', arity: 2, gen: nthFilter, paths: nthFilterPaths });
defineBuiltin({ name: 'isempty', arity: 1, gen: isEmpty });
