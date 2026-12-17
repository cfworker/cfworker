---
'@cfworker/json-schema': patch
---

Reject a leading zero in the IPv4 part of an IPv6 address literal in `uri` and `uri-reference` (`http://[::ffff:01.2.3.4]`).
