import { type OutputUnit, type Schema, Validator } from '@cfworker/json-schema';
import { HttpError } from './http-error.js';
import { Middleware } from './middleware.js';
import { parseEntries } from './parse-entries.js';

export interface RequestSchemas {
  body?: Schema;
  headers?: Schema;
  params?: Schema;
  search?: Schema;
}

export type RequestPart = keyof RequestSchemas;

export type RequestParser = (data: URLSearchParams | FormData) => any;

const hasBody: Record<string, true> = {
  POST: true,
  PUT: true,
  DELETE: true,
  PATCH: true
};

function middlewareFactory(
  schemas: RequestSchemas,
  parser: RequestParser = parseEntries,
  lookup: Record<string, Schema> = Object.create(null)
): Middleware {
  function prepare(part: RequestPart) {
    const schema = schemas[part];
    if (schema === undefined) return;
    const validator = new Validator(schema, { defaultDraft: '2019-09' });
    for (const [retrievalURI, external] of Object.entries(lookup)) {
      validator.addSchema(external, { retrievalURI });
    }
    return (instance: unknown) =>
      validateRequestPart(part, instance, schema, validator);
  }

  const $headers = prepare('headers');
  const $search = prepare('search');
  const $params = prepare('params');
  const $body = prepare('body');

  return async ({ req }, next) => {
    if ($params) {
      $params(req.params);
    }
    if ($headers) {
      const headers = parseEntries(req.headers);
      $headers(headers);
    }
    if ($search) {
      const search = parser(req.url.searchParams);
      $search(search);
    }
    if ($body && hasBody[req.method]) {
      let body: any;
      const contentType = req.headers.get('content-type') || '';
      if (
        contentType === 'application/x-www-form-urlencoded' ||
        contentType.startsWith('application/x-www-form-urlencoded;') ||
        contentType.startsWith('multipart/form-data;')
      ) {
        const form = await req.body.formData();
        body = parser(form);
      } else {
        body = await req.body.json();
      }
      $body(body);
    }
    await next();
  };
}

export const messages: Record<RequestPart, string> = {
  params: 'Parameters in request path are invalid.',
  headers: 'Headers are invalid.',
  search: 'Query string parameters are invalid.',
  body: 'Body is invalid.'
};

export interface RequestValidationErrorBody {
  status: 400;
  part: RequestPart;
  message: string;
  errors: OutputUnit[];
  schema: Schema;
}

function validateRequestPart(
  part: RequestPart,
  instance: unknown,
  schema: Schema,
  validator: Validator
) {
  const result = validator.validate(instance);
  if (result.valid) {
    return;
  }
  const errorBody: RequestValidationErrorBody = {
    status: 400,
    part,
    message: messages[part],
    errors: result.errors,
    schema
  };
  throw new HttpError(400, errorBody);
}

export const validate: typeof middlewareFactory = middlewareFactory;
