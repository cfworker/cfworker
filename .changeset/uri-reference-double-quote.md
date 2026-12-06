---
'@cfworker/json-schema': patch
---

Reject `"` in `uri-reference`, which RFC 3986 does not allow anywhere in a URI reference. The `uri` format already rejected it.
