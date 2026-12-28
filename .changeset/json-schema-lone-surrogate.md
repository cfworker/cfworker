---
'@cfworker/json-schema': patch
---

Do not throw a `URIError` for a property name with a lone surrogate, in an instance or in a schema. The lone surrogate is percent-encoded in the instance and schema locations as the three UTF-8 bytes of its code unit, so `\ud800` becomes `%ED%A0%80`.
