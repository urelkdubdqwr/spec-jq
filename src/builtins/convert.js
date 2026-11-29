// L48-convert: the builtins tostring, tojson, tonumber and toboolean. Its row is in DESIGN.md "Leaves".
//
// tostring writes a string as it is and every other value as its compact JSON text; tojson always writes the JSON
// text, so a string comes out quoted. tonumber returns a number as it is, parses a string with jq's number grammar
// (a sign, digits with an optional fraction or a leading dot, an optional exponent; the case-insensitive spellings of
// inf/infinity and nan too) and raises on everything else. toboolean accepts a boolean or the strings "true" and
// "false" and raises on everything else. The error value is describe's `<type> (<value>) cannot be parsed as a ...`.

import { dump } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const SPECIAL = /^[+-]?(?:inf(?:inity)?|nan)$/i;

function unparsable(input, kind) {
  return new JqError(`${describe(input)} cannot be parsed as a ${kind}`);
}

function parseNumber(text) {
  if (SPECIAL.test(text)) {
    if (/nan/i.test(text)) return NaN;
    return text.startsWith('-') ? -Infinity : Infinity;
  }
  if (!DECIMAL.test(text)) throw unparsable(text, 'number');
  return Number(text);
}

function tostring(input) {
  return typeof input === 'string' ? input : dump(input);
}

function tojson(input) {
  return dump(input);
}

function tonumber(input) {
  if (typeof input === 'number') return input;
  if (typeof input === 'string') return parseNumber(input);
  throw unparsable(input, 'number');
}

function toboolean(input) {
  if (input === true || input === false) return input;
  if (input === 'true') return true;
  if (input === 'false') return false;
  throw unparsable(input, 'boolean');
}

defineBuiltin({ name: 'tostring', arity: 0, fn: tostring });
defineBuiltin({ name: 'tojson', arity: 0, fn: tojson });
defineBuiltin({ name: 'tonumber', arity: 0, fn: tonumber });
defineBuiltin({ name: 'toboolean', arity: 0, fn: toboolean });
