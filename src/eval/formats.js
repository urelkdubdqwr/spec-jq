// L57-formats: `@name`, `@name "..."`, the builtin format(f), and the formats @text, @json, @html, @uri and
// @urid. Its row is in DESIGN.md "Leaves". A format is a function in the shared registry (core/registry.js
// defineFormat), so the formats of later leaves dispatch through the same table. `@name` compiles as
// format("name") even when no such format is registered; only running it raises `<name> is not a valid format`.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { dump } from '../core/dump.js';
import { describe } from '../core/messages.js';
import { defineBuiltin, defineFormat, defineNode, defineSyntax, formatOf } from '../core/registry.js';
import { parseTemplate, renderText } from './basics.js';

const HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' };
const HEX = /^[0-9A-Fa-f]{2}$/;
const UNRESERVED = /^[A-Za-z0-9._~-]$/;

/** The string of format `name` on `value`; an unknown name is a runtime error, as jq raises it. */
function formatNamed(name, value) {
  const fn = formatOf(name);
  if (fn === undefined) throw new JqError(`${name} is not a valid format`);
  return fn(value);
}

/** @text: a string as it is, any other value as its compact JSON text (tostring). */
function formatText(value) {
  return renderText(value);
}

/** @json: the compact JSON text (tojson), strings quoted. */
function formatJson(value) {
  return dump(value);
}

/** @html: tostring, then jq's five named entities. */
function formatHtml(value) {
  return renderText(value).replace(/[&<>'"]/g, (ch) => HTML[ch]);
}

/** The UTF-8 bytes of one code point. */
function pushUtf8(bytes, cp) {
  if (cp < 0x80) {
    bytes.push(cp);
  } else if (cp < 0x800) {
    bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
  } else if (cp < 0x10000) {
    bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  } else {
    bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
}

/** @uri: tostring, then the UTF-8 bytes, keeping only A-Z a-z 0-9 and - _ . ~. */
function formatUri(value) {
  const bytes = [];
  for (const ch of renderText(value)) {
    if (UNRESERVED.test(ch)) bytes.push(ch.codePointAt(0));
    else pushUtf8(bytes, ch.codePointAt(0));
  }
  let out = '';
  for (const byte of bytes) {
    const ch = String.fromCharCode(byte);
    out += byte < 0x80 && UNRESERVED.test(ch) ? ch : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/** One UTF-8 code point at `bytes[i]`: [text, width], or null when the bytes are not valid UTF-8. */
function decodeUnit(bytes, i) {
  const lead = bytes[i];
  if (lead < 0x80) return [String.fromCharCode(lead), 1];
  let need;
  let cp;
  let least;
  if (lead >= 0xc2 && lead <= 0xdf) {
    need = 1; cp = lead & 0x1f; least = 0x80;
  } else if (lead >= 0xe0 && lead <= 0xef) {
    need = 2; cp = lead & 0x0f; least = 0x800;
  } else if (lead >= 0xf0 && lead <= 0xf4) {
    need = 3; cp = lead & 0x07; least = 0x10000;
  } else {
    return null;
  }
  if (i + need >= bytes.length) return null;
  for (let k = 1; k <= need; k += 1) {
    const next = bytes[i + k];
    if ((next & 0xc0) !== 0x80) return null;
    cp = (cp << 6) | (next & 0x3f);
  }
  if (cp < least || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
  return [String.fromCodePoint(cp), need + 1];
}

/** The text of UTF-8 `bytes`; invalid UTF-8 is jq's "not a valid uri encoding" error for `source`. */
function decodeUtf8(bytes, source) {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const unit = decodeUnit(bytes, i);
    if (unit === null) throw new JqError(`${describe(source)} is not a valid uri encoding`);
    out += unit[0];
    i += unit[1];
  }
  return out;
}

/** @urid: percent-decode the UTF-8 bytes of tostring(value); a malformed escape is an error. */
function formatUrid(value) {
  const text = renderText(value);
  const bytes = [];
  for (let i = 0; i < text.length;) {
    if (text[i] === '%') {
      const hex = text.slice(i + 1, i + 3);
      if (!HEX.test(hex)) throw new JqError(`${describe(text)} is not a valid uri encoding`);
      bytes.push(Number.parseInt(hex, 16));
      i += 3;
      continue;
    }
    const cp = text.codePointAt(i);
    pushUtf8(bytes, cp);
    i += cp > 0xffff ? 2 : 1;
  }
  return decodeUtf8(bytes, text);
}

defineFormat('text', formatText);
defineFormat('json', formatJson);
defineFormat('html', formatHtml);
defineFormat('uri', formatUri);
defineFormat('urid', formatUrid);

/** A `Format` node: run the registered format of `name` on the input. */
function evaluateFormat(node, input) {
  return [formatNamed(node.name, input)];
}

defineNode('Format', evaluateFormat);

/** The prefix `@name`: a Format node, or a template whose interpolations pipe through that format. */
function parseFormat(p, token) {
  const name = token.value;
  const next = p.peek();
  if (next.type !== 'string') return { kind: 'Format', name };
  const wrap = (node) => ({ kind: 'Pipe', left: node, right: { kind: 'Format', name } });
  return parseTemplate(p, p.next(), wrap);
}

defineSyntax('prefix', 'format', parseFormat);

/** format(f): one formatted output for each output of f, which must name a registered format. */
function* formatBuiltin(input, args) {
  const arg = args[0];
  for (const value of evaluate(arg.node, input, arg.env)) {
    if (typeof value !== 'string') throw new JqError(`${describe(value)} is not a valid format`);
    yield formatNamed(value, input);
  }
}

defineBuiltin({ name: 'format', arity: 1, gen: formatBuiltin });
