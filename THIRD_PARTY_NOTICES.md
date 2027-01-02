# Third Party Notices

This project includes code derived from the following third-party projects.

---

## Unicode Character Database

`packages/json-schema/src/idn-properties.ts` contains character ranges derived
from the [Unicode 17.0.0 Character Database](https://www.unicode.org/Public/17.0.0/ucd/extracted/)
and [IDNA mapping table](https://www.unicode.org/Public/17.0.0/idna/IdnaMappingTable.txt).
The [Unicode License v3](./packages/json-schema/src/UNICODE-LICENSE.txt)
is included with the source data.

---

## punycode.js
https://github.com/mathiasbynens/punycode.js

Used in:
- packages/json-schema/src/ucs2-length.ts

License: [MIT](https://github.com/mathiasbynens/punycode.js/blob/main/LICENSE-MIT.txt)

Copyright Mathias Bynens <https://mathiasbynens.be/>

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## ajv
https://github.com/ajv-validator/ajv

Used in:
- packages/json-schema/src/format.ts
- packages/json-schema/src/ucs2-length.ts ([ucs2length](https://github.com/ajv-validator/ajv/blob/v6.12.1/lib/compile/ucs2length.js))

License: MIT

The MIT License (MIT)

Copyright (c) 2015-2021 Evgeny Poberezkin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## JSON Schema meta-schemas

The fixtures in `packages/json-schema/test/meta-schemas/` are unmodified
copies of `schema.json` and the referenced `meta/*.json` files from the
following revisions of the JSON Schema specification.

| Fixture directory | Upstream revision |
| --- | --- |
| `draft-04/` | [dba92b702c94](https://github.com/json-schema-org/json-schema-spec/tree/dba92b702c94858162f653590230e7573c8b7dd0) |
| `draft-07/` | [567f768506aa](https://github.com/json-schema-org/json-schema-spec/tree/567f768506aaa33a38e552c85bf0586029ef1b32) |
| `draft/2019-09/` | [aaedf928fb5a](https://github.com/json-schema-org/json-schema-spec/tree/aaedf928fb5aba87d815d0a7a152e872b13cbb77) |
| `draft/2020-12/` | [601a66c8b0f2](https://github.com/json-schema-org/json-schema-spec/tree/601a66c8b0f25246bf0e1fb488c5b5f030a79b72) |

These test fixtures use the [BSD 3-Clause license](https://github.com/json-schema-org/json-schema-spec/blob/51326f80900357fe3069beb4f5f575db24c1b9a7/LICENSE#L1-L28)
offered by the JSON Schema project.

Copyright (c) 2022 JSON Schema Specification Authors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

1. Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED
TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

---

## Bowtie benchmarks

The [OpenAPI fixture](./packages/json-schema/bench/openapi.json) is an
unmodified copy of [Bowtie's OpenAPI benchmark](https://github.com/bowtie-json-schema/bowtie/blob/546a81fecfedd572e71600ddc552de0612d6459b/bowtie/benchmarks/openapi_spec_schema.json).
The [nested schemas and keyword examples](./packages/json-schema/bench/fixtures.json)
adapt [Bowtie's benchmarks](https://github.com/bowtie-json-schema/bowtie/tree/546a81fecfedd572e71600ddc552de0612d6459b/bowtie/benchmarks)
to use fixed inputs and smaller keyword examples.

The fixture includes a version of the [OpenAPI 3.1 schema](https://spec.openapis.org/oas/3.1/schema/2022-10-07)
from the OpenAPI Initiative under the [Apache License 2.0](./packages/json-schema/bench/OPENAPI-LICENSE.txt).

[Bowtie MIT license](https://github.com/bowtie-json-schema/bowtie/blob/546a81fecfedd572e71600ddc552de0612d6459b/LICENSE)

Copyright (c) 2022 Bowtie's Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
