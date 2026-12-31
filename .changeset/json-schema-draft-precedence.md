---
'@cfworker/json-schema': minor
---

An explicit draft once again overrides the root schema’s `$schema` in `Validator` and `validate`. This applies to both positional arguments and the `draft` option. Referenced resources can still declare their own draft.

If you relied on `$schema` taking precedence in 4.4 or 4.5, omit the draft argument or option to keep that behavior.
