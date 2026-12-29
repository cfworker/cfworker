---
'@cfworker/json-schema': patch
---

Correct the output of four errors: the keyword location of a `dependentRequired` error was `#/dependantRequired`, the `maxProperties` error said "does not have at least", the `exclusiveMinimum` error left out "or equal to", and the draft 4 `minimum` and `maximum` errors had two spaces before the limit.
