// Reads one variable from .env text. The value must be on the same line: "KEY=" followed by a newline is empty.
// (Council F-0012: "\s*" crossed the newline, so an empty key read the next line's "#" as the key and the
// secret scan then "found" it in every file.) Values shorter than 8 characters are not treated as secrets.
export function envValue(text, name) {
  const m = String(text).match(new RegExp(`^${name}[ \\t]*=[ \\t]*['"]?([^'"\\s#]+)`, 'm'));
  const v = m?.[1] ?? '';
  return v.length >= 8 ? v : '';
}
