---
'@cfworker/json-schema': patch
---

Reject a colon in the first segment of a relative-path `uri-reference` (such as `1:b`) and prevent a valid scheme from backtracking into a scheme-less path when its authority is invalid.
