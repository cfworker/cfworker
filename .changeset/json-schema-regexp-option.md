---
'@cfworker/json-schema': minor
---

Add a `regExp` option that supplies the regular expression engine for `pattern` and `patternProperties`, such as a linear-time matcher for untrusted schemas. The default is still `new RegExp(pattern, 'u')`.
