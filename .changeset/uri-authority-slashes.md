---
'@cfworker/json-schema': patch
---

Require `//` before the authority in `uri` and `uri-reference`, so a value such as `http://example.com:abc/path` is no longer accepted by reading its host and port as path segments.
