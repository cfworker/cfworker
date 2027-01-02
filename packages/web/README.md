# @cfworker/web

![](https://badgen.net/bundlephobia/minzip/@cfworker/web)
![](https://badgen.net/bundlephobia/min/@cfworker/web)
![](https://badgen.net/bundlephobia/dependency-count/@cfworker/web)
![](https://badgen.net/bundlephobia/tree-shaking/@cfworker/web)
![](https://badgen.net/npm/types/@cfworker/web?icon=typescript)

Web framework for Cloudflare Workers and service workers, inspired by Koa and Fastify.

Install `@cfworker/web` with npm and use the following example as a Worker
entry point. Try `/greetings/hello` for a valid greeting and `/greetings/hell`
for a validation error.

```ts
import {
  Application,
  type Middleware,
  Router,
  validate,
  normalizePathnameMiddleware
} from '@cfworker/web';

const router = new Router();

// Add the homepage route.
router.get('/', ({ res }) => {
  res.body = `
    <h1>@cfworker/web demo</h1>
    <h2 id="example-routes">Example routes</h2>
    <ol aria-labelledby="example-routes">
      <li><a href="/greetings/hello">A valid greeting</a></li>
      <li><a href="/greetings/hell">An invalid greeting</a></li>
      <li><a href="/error">A route with a bug</a></li>
    </ol>
    <img src="favicon.ico" alt="cfworker logo">`;
});

// Add a greeting route with validation.
router.get(
  '/greetings/:greeting',
  validate({
    params: {
      required: ['greeting'],
      properties: {
        greeting: {
          minLength: 5,
          maxLength: 10
        }
      }
    }
  }),
  ({ req, res }) => {
    res.body = req.params;
  }
);

// Add a route to demonstrate exception handling.
router.get('/error', () => {
  // @ts-ignore - this route has a bug!
  req.this.method.does.not.exist();
});

// Favicon route for fun :)
router.get('/favicon.ico', ({ res }) => {
  res.type = 'image/svg+xml';
  res.body = `
      <svg xmlns="http://www.w3.org/2000/svg" baseProfile="full" width="200" height="200">
        <rect width="100%" height="100%" fill="#F38020"/>
        <text font-size="120" font-family="Arial, Helvetica, sans-serif" text-anchor="end" fill="#FFF" x="185" y="185">W</text>
      </svg>`;
});

// Simple CORS middleware.
const cors: Middleware = async ({ res }, next) => {
  res.headers.set('access-control-allow-origin', '*');
  await next();
};

const app = new Application()
  .use(normalizePathnameMiddleware)
  .use(cors)
  .use(router.middleware);

export default {
  fetch(
    request: Request,
    env: unknown,
    context: { waitUntil(promise: Promise<unknown>): void }
  ) {
    return app.handleRequest(request, env, context);
  }
};
```

## Migrating validation from 7.x to 8.0

The `validate` middleware creates a separate validator for each request part
(`params`, `headers`, `search` and `body`). Each validator uses the draft
declared by its schema's `$schema`. The middleware keeps the 7.x fallback of
2019-09 for undeclared schemas, even though `@cfworker/json-schema` 5.x
defaults to 2020-12 when used directly.

If you used `false` to skip validation of a request part, omit that part
instead. The boolean schema `false` now rejects every value it checks.

If you passed a lookup from `dereference()` as the third argument, pass the
original schema documents keyed by absolute retrieval URI instead. Keep JSON
Pointer fragments in `$ref` values and omit them from the keys.

```ts
import { validate } from '@cfworker/web';

const uri = 'https://example.org/inputs.json';
validate(
  { params: { $ref: uri + '#/definitions/user' } },
  undefined,
  { [uri]: { definitions: { user: { required: ['id'] } } } }
);
```

Request parts can use different drafts in the same `validate` call. However,
the middleware registers every external document with every validator at
setup. If a document declares a draft that conflicts with another request
part, use separate `validate` calls and give each call only the documents
for its draft.

If you registered custom formats globally in 7.x, move those checks to a
`Validator` with a `formats` option in your own middleware. The built-in
middleware has no custom format option and ignores unknown formats in
standard drafts.

## Repeated validation values

By default, `validate` converts headers, query parameters, and form fields into
objects before applying their schemas. A value that occurs once is stored
directly. Repeated values are stored as an array in encounter order, including
empty values:

```ts
// ?tag=a&tag=&tag=b
const query = { tag: ['a', '', 'b'] };
```

For query parameters and URL-encoded forms, values are strings. Multipart form
values can also be `File` objects. `Headers` supplies normalized values and
usually combines repeated header lines into one string before validation.

An array fails a scalar check such as `{ type: 'string' }`. This prevents a
request with duplicate fields from passing validation on one value while the
application reads another. To accept both single and repeated values, declare
both shapes explicitly.

```ts
import { validate } from '@cfworker/web';

validate({
  search: {
    properties: {
      tag: {
        oneOf: [
          { type: 'string' },
          { type: 'array', items: { type: 'string' } }
        ]
      }
    }
  }
});
```

A custom `RequestParser` continues to receive the original `URLSearchParams` or
`FormData` input and controls its resulting shape.

## Run the example

Run the [greeting application](../examples/src/web/index.ts) locally with npm.

```sh
git clone https://github.com/cfworker/cfworker
cd cfworker
npm install
npm run start-web --workspace=@cfworker/examples
```
