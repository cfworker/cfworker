---
'@cfworker/json-schema': patch
---

Restrict the `date-time` format separator to `T`, `t`, or an ASCII space (RFC 3339 section 5.6), rejecting tabs, newlines, and other whitespace characters.
