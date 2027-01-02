import { deepCompareStrict } from './deep-compare-strict.js';
import { format } from './format.js';
import { locateErrors, referenceError } from './output.js';
import { encodePointer } from './pointer.js';
import {
  absoluteBases,
  Dialect,
  hasDynamicRef,
  metadata,
  rootDialect,
  SchemaLookup
} from './schema-lookup.js';
import {
  InstanceType,
  OutputUnit,
  Schema,
  SchemaDraft,
  SchemaObject,
  ValidationOptions,
  ValidationResult
} from './types.js';
import { ucs2length } from './ucs2-length.js';
import { byDraft, resolveDialect, Vocabulary } from './vocabulary.js';

type Evaluated = Record<string | number, boolean>;

function isArray<T>(value: Schema | readonly T[]): value is readonly T[] {
  return Array.isArray(value);
}

function hasOwnProperty(instance: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(instance, key);
}

function decimalInteger(
  value: number
): [coefficient: bigint, exponent: number] {
  const coefficientAndExponent = Math.abs(value).toString().split('e');
  const coefficient = coefficientAndExponent[0]!;
  const exponent = coefficientAndExponent[1] ?? '0';
  const point = coefficient.indexOf('.');
  const fractionLength = point === -1 ? 0 : coefficient.length - point - 1;
  return [
    BigInt(coefficient.replace('.', '')),
    Number(exponent) - fractionLength
  ];
}

function isMultipleOf(instance: number, divisor: number): boolean {
  if (!Number.isFinite(instance) || !Number.isFinite(divisor) || divisor <= 0) {
    return false;
  }

  const [instanceCoefficient, instanceExponent] = decimalInteger(instance);
  const [divisorCoefficient, divisorExponent] = decimalInteger(divisor);
  const exponentDifference = instanceExponent - divisorExponent;

  if (exponentDifference >= 0) {
    return (
      (instanceCoefficient * 10n ** BigInt(exponentDifference)) %
        divisorCoefficient ===
      0n
    );
  }

  return (
    instanceCoefficient %
      (divisorCoefficient * 10n ** BigInt(-exponentDifference)) ===
    0n
  );
}

export interface ResolvedOptions {
  defaultDraft: SchemaDraft;
  shortCircuit: boolean;
  formats: typeof format;
  regExp: NonNullable<ValidationOptions['regExp']>;
  formatVocabulary: Vocabulary.Format | Vocabulary.FormatAssertion;
}

export function resolveOptions(
  options: ValidationOptions = {}
): ResolvedOptions {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    'draft' in options
  ) {
    throw new TypeError(
      'Pass { defaultDraft, shortCircuit } instead of a positional draft or { draft }.'
    );
  }
  const {
    defaultDraft = '2020-12',
    shortCircuit = true,
    formatAssertions = true,
    formats,
    regExp = pattern => new RegExp(pattern, 'u')
  } = options;
  if (
    typeof defaultDraft !== 'string' ||
    !Object.hasOwn(byDraft, defaultDraft)
  ) {
    throw new TypeError('Unsupported defaultDraft "' + defaultDraft + '".');
  }
  return {
    defaultDraft,
    shortCircuit,
    formats: formats ? { ...format, ...formats } : format,
    regExp,
    formatVocabulary: formatAssertions
      ? Vocabulary.Format
      : Vocabulary.FormatAssertion
  };
}

function unresolvedReference(
  keyword: '$ref' | '$dynamicRef',
  reference: string,
  uri: string,
  lookup: SchemaLookup,
  base?: URL
): Error {
  let message = 'Unresolved ' + keyword + ' "' + reference + '".';
  const root = base && lookup[base.href];
  if (
    reference !== uri &&
    typeof root === 'object' &&
    lookup[absoluteBases]?.has(root)
  ) {
    message += '  Absolute URI "' + uri + '".';
  }
  return new Error(message);
}

export function evaluate(
  instance: unknown,
  schema: Schema,
  lookup: SchemaLookup,
  options: ResolvedOptions,
  uri?: string
): ValidationResult {
  // A custom meta-schema can be added after construction. Resolve it once
  // for the whole evaluation, including every reference and subschema.
  const dialect = resolveDialect(lookup[rootDialect]!, lookup);
  const result = evaluateSchema(
    instance,
    schema,
    dialect,
    lookup,
    options,
    null,
    '#',
    '#',
    undefined,
    dialect.draft === '2020-12' && lookup[hasDynamicRef] ? [] : null
  );
  if (result.errors.length)
    locateErrors(result.errors, '#', lookup, schema, uri);
  return result;
}

function evaluateSchema(
  instance: any,
  schema: Schema,
  dialect: Dialect,
  lookup: SchemaLookup,
  options: ResolvedOptions,
  recursiveAnchor: SchemaObject | null,
  instanceLocation: string,
  schemaLocation: string,
  evaluated: Evaluated = Object.create(null),
  dynamicScope: string[] | null
): ValidationResult {
  if (schema === true) {
    return { valid: true, errors: [] };
  }

  if (schema === false) {
    return {
      valid: false,
      errors: [
        {
          instanceLocation,
          keyword: 'false',
          keywordLocation: schemaLocation,
          error: 'False boolean schema.'
        }
      ]
    };
  }

  const rawInstanceType = typeof instance;
  let instanceType: Exclude<InstanceType, 'integer'>;
  switch (rawInstanceType) {
    case 'boolean':
    case 'number':
    case 'string':
      instanceType = rawInstanceType;
      break;
    case 'object':
      if (instance === null) {
        instanceType = 'null';
      } else if (Array.isArray(instance)) {
        instanceType = 'array';
      } else {
        instanceType = 'object';
      }
      break;
    default:
      // undefined, bigint, function, symbol
      throw new Error(
        `Instances of "${rawInstanceType}" type are not supported.`
      );
  }

  const { draft, vocabularies: active } = dialect;
  const pre2019 = draft === '4' || draft === '7';
  const dynamic = dynamicScope !== null;
  const { $ref } = schema;
  const recursive = draft !== '2019-09' ? undefined : schema;
  const $recursiveRef = recursive?.$recursiveRef;
  const $recursiveAnchor = recursive?.$recursiveAnchor;
  const info =
    dynamic || $ref !== undefined || $recursiveRef !== undefined
      ? lookup[metadata]?.get(schema)
      : undefined;

  // Skip keyword reads for disabled vocabularies and defer type-specific
  // keywords until we know they apply to this instance.
  const applicator = active & Vocabulary.Applicator ? schema : undefined;
  const validation = active & Vocabulary.Validation ? schema : undefined;
  const unevaluated = active & Vocabulary.Unevaluated ? schema : undefined;
  const $not = applicator?.not;
  const $anyOf = applicator?.anyOf;
  const $allOf = applicator?.allOf;
  const $oneOf = applicator?.oneOf;
  const $if = draft === '4' ? undefined : applicator?.if;
  const $type = validation?.type;
  const $const = draft === '4' ? undefined : validation?.const;
  const $enum = validation?.enum;

  const { shortCircuit, formatVocabulary, formats, regExp } = options;
  const $format = active & formatVocabulary ? schema.format : undefined;
  if (
    $format !== undefined &&
    active & Vocabulary.FormatAssertion &&
    !Object.hasOwn(formats, $format)
  ) {
    throw new Error(`Unknown format "${$format}".`);
  }

  const errors: OutputUnit[] = [];

  // Track the schema resources on this validation path, outermost first.
  let enteredResource = false;
  if (dynamic && info) {
    const resource = info.base.href;
    if (dynamicScope[dynamicScope.length - 1] !== resource) {
      dynamicScope.push(resource);
      enteredResource = true;
    }
  }

  if ($recursiveAnchor === true && recursiveAnchor === null) {
    recursiveAnchor = schema;
  }

  if ($recursiveRef === '#') {
    // Resolves like $ref, unless the target has "$recursiveAnchor": true. Then
    // the outermost schema with a $recursiveAnchor replaces it.
    const uri = info?.recursiveRef ?? $recursiveRef;
    let refSchema = lookup[uri];
    if (
      recursiveAnchor !== null &&
      (refSchema === undefined ||
        (typeof refSchema === 'object' && refSchema.$recursiveAnchor === true))
    ) {
      refSchema = recursiveAnchor;
    }
    if (refSchema === undefined) {
      throw new Error('Unresolved $recursiveRef "' + uri + '".');
    }
    const keywordLocation = `${schemaLocation}/$recursiveRef`;
    const result = evaluateSchema(
      instance,
      refSchema,
      dialect,
      lookup,
      options,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      evaluated,
      dynamicScope
    );
    if (!result.valid) {
      errors.push(
        referenceError(
          '$recursiveRef',
          keywordLocation,
          instanceLocation,
          refSchema,
          uri,
          lookup,
          result.errors
        ),
        ...result.errors
      );
    }
  }

  const subEvaluateds: Evaluated[] = [];

  if (dynamic && schema.$dynamicRef !== undefined) {
    const { $dynamicRef } = schema;
    const uri = info?.dynamicRef ?? $dynamicRef;
    let refSchema = lookup[uri];
    if (refSchema === undefined) {
      throw unresolvedReference(
        '$dynamicRef',
        $dynamicRef,
        uri,
        lookup,
        info?.base
      );
    }
    // When the reference first resolves to a $dynamicAnchor, the outermost
    // schema resource in the dynamic scope that declares the same
    // $dynamicAnchor replaces it. Otherwise it behaves like $ref.
    const hashIndex = uri.indexOf('#');
    const anchor = hashIndex === -1 ? '' : uri.slice(hashIndex + 1);
    if (
      anchor !== '' &&
      typeof refSchema === 'object' &&
      refSchema.$dynamicAnchor === anchor
    ) {
      for (const resource of dynamicScope) {
        const candidate = lookup[`${resource}#${anchor}`];
        if (
          typeof candidate === 'object' &&
          candidate !== null &&
          candidate.$dynamicAnchor === anchor
        ) {
          refSchema = candidate;
          break;
        }
      }
    }
    const keywordLocation = `${schemaLocation}/$dynamicRef`;
    // A sibling $ref must evaluate its own unevaluatedProperties/items
    // before we merge the successful $dynamicRef annotations into the parent.
    const subEvaluated: Evaluated =
      $ref === undefined ? evaluated : Object.create(null);
    const result = evaluateSchema(
      instance,
      refSchema,
      dialect,
      lookup,
      options,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      subEvaluated,
      dynamicScope
    );
    if (result.valid) {
      if (subEvaluated !== evaluated) subEvaluateds.push(subEvaluated);
    } else {
      errors.push(
        referenceError(
          '$dynamicRef',
          keywordLocation,
          instanceLocation,
          refSchema,
          uri,
          lookup,
          result.errors
        ),
        ...result.errors
      );
    }
  }

  if ($ref !== undefined) {
    const uri = info?.ref ?? $ref;
    const refSchema = lookup[uri];
    if (refSchema === undefined) {
      throw unresolvedReference('$ref', $ref, uri, lookup, info?.base);
    }
    const keywordLocation = `${schemaLocation}/$ref`;
    const result = evaluateSchema(
      instance,
      refSchema,
      dialect,
      lookup,
      options,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      evaluated,
      dynamicScope
    );
    if (!result.valid) {
      errors.push(
        referenceError(
          '$ref',
          keywordLocation,
          instanceLocation,
          refSchema,
          uri,
          lookup,
          result.errors
        ),
        ...result.errors
      );
    }
    if (pre2019) {
      return { valid: errors.length === 0, errors };
    }
  }

  if (Array.isArray($type)) {
    let length = $type.length;
    let valid = false;
    for (let i = 0; i < length; i++) {
      if (
        instanceType === $type[i] ||
        ($type[i] === 'integer' &&
          instanceType === 'number' &&
          instance % 1 === 0 &&
          instance === instance)
      ) {
        valid = true;
        break;
      }
    }
    if (!valid) {
      errors.push({
        instanceLocation,
        keyword: 'type',
        keywordLocation: `${schemaLocation}/type`,
        error: `Instance type "${instanceType}" is invalid. Expected "${$type.join(
          '", "'
        )}".`
      });
    }
  } else if ($type === 'integer') {
    if (instanceType !== 'number' || instance % 1 || instance !== instance) {
      errors.push({
        instanceLocation,
        keyword: 'type',
        keywordLocation: `${schemaLocation}/type`,
        error: `Instance type "${instanceType}" is invalid. Expected "${$type}".`
      });
    }
  } else if ($type !== undefined && instanceType !== $type) {
    errors.push({
      instanceLocation,
      keyword: 'type',
      keywordLocation: `${schemaLocation}/type`,
      error: `Instance type "${instanceType}" is invalid. Expected "${$type}".`
    });
  }

  if ($const !== undefined) {
    if (instanceType === 'object' || instanceType === 'array') {
      if (!deepCompareStrict(instance, $const)) {
        errors.push({
          instanceLocation,
          keyword: 'const',
          keywordLocation: `${schemaLocation}/const`,
          error: `Instance does not match ${JSON.stringify($const)}.`
        });
      }
    } else if (instance !== $const) {
      errors.push({
        instanceLocation,
        keyword: 'const',
        keywordLocation: `${schemaLocation}/const`,
        error: `Instance does not match ${JSON.stringify($const)}.`
      });
    }
  }

  if ($enum !== undefined) {
    if (instanceType === 'object' || instanceType === 'array') {
      if (!$enum.some(value => deepCompareStrict(instance, value))) {
        errors.push({
          instanceLocation,
          keyword: 'enum',
          keywordLocation: `${schemaLocation}/enum`,
          error: `Instance does not match any of ${JSON.stringify($enum)}.`
        });
      }
    } else if (!$enum.some(value => instance === value)) {
      errors.push({
        instanceLocation,
        keyword: 'enum',
        keywordLocation: `${schemaLocation}/enum`,
        error: `Instance does not match any of ${JSON.stringify($enum)}.`
      });
    }
  }

  if ($not !== undefined) {
    const keywordLocation = `${schemaLocation}/not`;
    const result = evaluateSchema(
      instance,
      $not,
      dialect,
      lookup,
      options,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      undefined,
      dynamicScope
    );
    if (result.valid) {
      errors.push({
        instanceLocation,
        keyword: 'not',
        keywordLocation,
        error: 'Instance matched "not" schema.'
      });
    }
  }

  if ($anyOf !== undefined) {
    const keywordLocation = `${schemaLocation}/anyOf`;
    const errorsLength = errors.length;
    let anyValid = false;
    for (const [i, subSchema] of $anyOf.entries()) {
      const subEvaluated: Evaluated = Object.create(null);
      const result = evaluateSchema(
        instance,
        subSchema,
        dialect,
        lookup,
        options,
        recursiveAnchor,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      anyValid = anyValid || result.valid;
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
      }
    }
    if (anyValid) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'anyOf',
        keywordLocation,
        error: 'Instance does not match any subschemas.'
      });
    }
  }

  if ($allOf !== undefined) {
    const keywordLocation = `${schemaLocation}/allOf`;
    const errorsLength = errors.length;
    let allValid = true;
    for (const [i, subSchema] of $allOf.entries()) {
      const subEvaluated: Evaluated = Object.create(null);
      const result = evaluateSchema(
        instance,
        subSchema,
        dialect,
        lookup,
        options,
        recursiveAnchor,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      allValid = allValid && result.valid;
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
      }
    }
    if (allValid) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'allOf',
        keywordLocation,
        error: `Instance does not match every subschema.`
      });
    }
  }

  if ($oneOf !== undefined) {
    const keywordLocation = `${schemaLocation}/oneOf`;
    const errorsLength = errors.length;
    const matches = $oneOf.filter((subSchema, i) => {
      const subEvaluated: Evaluated = Object.create(null);
      const result = evaluateSchema(
        instance,
        subSchema,
        dialect,
        lookup,
        options,
        recursiveAnchor,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
      }
      return result.valid;
    }).length;
    if (matches === 1) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'oneOf',
        keywordLocation,
        error: `Instance does not match exactly one subschema (${matches} matches).`
      });
    }
  }

  if (instanceType === 'object' || instanceType === 'array') {
    Object.assign(evaluated, ...subEvaluateds);
  }

  if ($if !== undefined) {
    const $then = applicator?.then;
    const $else = applicator?.else;
    const keywordLocation = `${schemaLocation}/if`;
    const ifEvaluated: Evaluated = Object.create(null);
    const conditionResult = evaluateSchema(
      instance,
      $if,
      dialect,
      lookup,
      options,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      ifEvaluated,
      dynamicScope
    ).valid;
    if (conditionResult) {
      Object.assign(evaluated, ifEvaluated);
      if ($then !== undefined) {
        const thenEvaluated: Evaluated = Object.create(null);
        const thenResult = evaluateSchema(
          instance,
          $then,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          instanceLocation,
          `${schemaLocation}/then`,
          thenEvaluated,
          dynamicScope
        );
        if (thenResult.valid) {
          Object.assign(evaluated, thenEvaluated);
        } else {
          errors.push(
            {
              instanceLocation,
              keyword: 'if',
              keywordLocation,
              error: `Instance does not match "then" schema.`
            },
            ...thenResult.errors
          );
        }
      }
    } else if ($else !== undefined) {
      const elseEvaluated: Evaluated = Object.create(null);
      const elseResult = evaluateSchema(
        instance,
        $else,
        dialect,
        lookup,
        options,
        recursiveAnchor,
        instanceLocation,
        `${schemaLocation}/else`,
        elseEvaluated,
        dynamicScope
      );
      if (elseResult.valid) {
        Object.assign(evaluated, elseEvaluated);
      } else {
        errors.push(
          {
            instanceLocation,
            keyword: 'if',
            keywordLocation,
            error: `Instance does not match "else" schema.`
          },
          ...elseResult.errors
        );
      }
    }
  }

  if (instanceType === 'object') {
    const $required = validation?.required;
    const $minProperties = validation?.minProperties;
    const $maxProperties = validation?.maxProperties;
    const $dependentRequired = pre2019
      ? undefined
      : validation?.dependentRequired;
    const $propertyNames =
      draft === '4' ? undefined : applicator?.propertyNames;
    const $dependentSchemas = pre2019
      ? undefined
      : applicator?.dependentSchemas;
    const $dependencies =
      active & Vocabulary.Legacy ? schema.dependencies : undefined;
    const $properties = applicator?.properties;
    const $patternProperties = applicator?.patternProperties;
    const $additionalProperties = applicator?.additionalProperties;
    const $unevaluatedProperties = unevaluated?.unevaluatedProperties;

    if ($required !== undefined) {
      for (const key of $required) {
        if (!hasOwnProperty(instance, key)) {
          errors.push({
            instanceLocation,
            keyword: 'required',
            keywordLocation: `${schemaLocation}/required`,
            error: `Instance does not have required property "${key}".`
          });
        }
      }
    }

    const keys = Object.keys(instance);

    if ($minProperties !== undefined && keys.length < $minProperties) {
      errors.push({
        instanceLocation,
        keyword: 'minProperties',
        keywordLocation: `${schemaLocation}/minProperties`,
        error: `Instance does not have at least ${$minProperties} properties.`
      });
    }

    if ($maxProperties !== undefined && keys.length > $maxProperties) {
      errors.push({
        instanceLocation,
        keyword: 'maxProperties',
        keywordLocation: `${schemaLocation}/maxProperties`,
        error: `Instance has more than ${$maxProperties} properties.`
      });
    }

    if ($propertyNames !== undefined) {
      const keywordLocation = `${schemaLocation}/propertyNames`;
      for (const key in instance) {
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = evaluateSchema(
          key,
          $propertyNames,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          subInstancePointer,
          keywordLocation,
          undefined,
          dynamicScope
        );
        if (!result.valid) {
          errors.push(
            {
              instanceLocation,
              keyword: 'propertyNames',
              keywordLocation,
              error: `Property name "${key}" does not match schema.`
            },
            ...result.errors
          );
        }
      }
    }

    if ($dependentRequired !== undefined) {
      const keywordLocation = `${schemaLocation}/dependentRequired`;
      for (const key in $dependentRequired) {
        if (hasOwnProperty(instance, key)) {
          const required = $dependentRequired[key] as string[];
          for (const dependantKey of required) {
            if (!hasOwnProperty(instance, dependantKey)) {
              errors.push({
                instanceLocation,
                keyword: 'dependentRequired',
                keywordLocation,
                error: `Instance has "${key}" but does not have "${dependantKey}".`
              });
            }
          }
        }
      }
    }

    if ($dependentSchemas !== undefined) {
      for (const [key, dependentSchema] of Object.entries($dependentSchemas)) {
        const keywordLocation = `${schemaLocation}/dependentSchemas`;
        if (hasOwnProperty(instance, key)) {
          const dependentEvaluated: Evaluated = Object.create(null);
          const result = evaluateSchema(
            instance,
            dependentSchema,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            instanceLocation,
            `${keywordLocation}/${encodePointer(key)}`,
            dependentEvaluated,
            dynamicScope
          );
          if (result.valid) {
            Object.assign(evaluated, dependentEvaluated);
          } else {
            errors.push(
              {
                instanceLocation,
                keyword: 'dependentSchemas',
                keywordLocation,
                error: `Instance has "${key}" but does not match dependant schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if ($dependencies !== undefined) {
      const keywordLocation = `${schemaLocation}/dependencies`;
      for (const key in $dependencies) {
        if (hasOwnProperty(instance, key)) {
          const propsOrSchema = $dependencies[key]!;
          if (isArray(propsOrSchema)) {
            for (const dependantKey of propsOrSchema) {
              if (!hasOwnProperty(instance, dependantKey)) {
                errors.push({
                  instanceLocation,
                  keyword: 'dependencies',
                  keywordLocation,
                  error: `Instance has "${key}" but does not have "${dependantKey}".`
                });
              }
            }
          } else {
            const result = evaluateSchema(
              instance,
              propsOrSchema,
              dialect,
              lookup,
              options,
              recursiveAnchor,
              instanceLocation,
              `${keywordLocation}/${encodePointer(key)}`,
              undefined,
              dynamicScope
            );
            if (!result.valid) {
              errors.push(
                {
                  instanceLocation,
                  keyword: 'dependencies',
                  keywordLocation,
                  error: `Instance has "${key}" but does not match dependant schema.`
                },
                ...result.errors
              );
            }
          }
        }
      }
    }

    const thisEvaluated = Object.create(null);

    let stop = false;

    if ($properties !== undefined) {
      const keywordLocation = `${schemaLocation}/properties`;
      for (const [key, propertySchema] of Object.entries($properties)) {
        if (!hasOwnProperty(instance, key)) {
          continue;
        }
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = evaluateSchema(
          instance[key],
          propertySchema,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          subInstancePointer,
          `${keywordLocation}/${encodePointer(key)}`,
          undefined,
          dynamicScope
        );
        // Covered by "properties" whether or not it is valid, so "additionalProperties"
        // must not apply to it. Only a valid result is an annotation for "unevaluatedProperties".
        thisEvaluated[key] = true;
        if (result.valid) {
          evaluated[key] = true;
        } else {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'properties',
              keywordLocation,
              error: `Property "${key}" does not match schema.`
            },
            ...result.errors
          );
          if (stop) break;
        }
      }
    }

    if (!stop && $patternProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/patternProperties`;
      for (const [pattern, subSchema] of Object.entries($patternProperties)) {
        const regex = regExp(pattern);
        for (const key in instance) {
          if (!regex.test(key)) {
            continue;
          }
          const subInstancePointer = `${instanceLocation}/${encodePointer(
            key
          )}`;
          const result = evaluateSchema(
            instance[key],
            subSchema,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            subInstancePointer,
            `${keywordLocation}/${encodePointer(pattern)}`,
            undefined,
            dynamicScope
          );
          // Covered by "patternProperties" whether or not it is valid; see "properties" above.
          thisEvaluated[key] = true;
          if (result.valid) {
            evaluated[key] = true;
          } else {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'patternProperties',
                keywordLocation,
                error: `Property "${key}" matches pattern "${pattern}" but does not match associated schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if (!stop && $additionalProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/additionalProperties`;
      for (const key in instance) {
        if (thisEvaluated[key]) {
          continue;
        }
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = evaluateSchema(
          instance[key],
          $additionalProperties,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          subInstancePointer,
          keywordLocation,
          undefined,
          dynamicScope
        );
        if (result.valid) {
          evaluated[key] = true;
        } else {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'additionalProperties',
              keywordLocation,
              error: `Property "${key}" does not match additional properties schema.`
            },
            ...result.errors
          );
        }
      }
    } else if (!stop && $unevaluatedProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/unevaluatedProperties`;
      for (const key in instance) {
        if (!evaluated[key]) {
          const subInstancePointer = `${instanceLocation}/${encodePointer(
            key
          )}`;
          const result = evaluateSchema(
            instance[key],
            $unevaluatedProperties,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            subInstancePointer,
            keywordLocation,
            undefined,
            dynamicScope
          );
          if (result.valid) {
            evaluated[key] = true;
          } else {
            errors.push(
              {
                instanceLocation,
                keyword: 'unevaluatedProperties',
                keywordLocation,
                error: `Property "${key}" does not match unevaluated properties schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }
  } else if (instanceType === 'array') {
    const $maxItems = validation?.maxItems;
    const $minItems = validation?.minItems;
    const $uniqueItems = validation?.uniqueItems;
    const $minContains = pre2019 ? undefined : validation?.minContains;
    const $maxContains = pre2019 ? undefined : validation?.maxContains;
    const $prefixItems =
      active & Vocabulary.Applicator2020 ? schema.prefixItems : undefined;
    const $items = applicator?.items;
    const $additionalItems =
      active & Vocabulary.Applicator2019 ? schema.additionalItems : undefined;
    const $contains = draft === '4' ? undefined : applicator?.contains;
    const $unevaluatedItems = unevaluated?.unevaluatedItems;

    if ($maxItems !== undefined && instance.length > $maxItems) {
      errors.push({
        instanceLocation,
        keyword: 'maxItems',
        keywordLocation: `${schemaLocation}/maxItems`,
        error: `Array has too many items (${instance.length} > ${$maxItems}).`
      });
    }

    if ($minItems !== undefined && instance.length < $minItems) {
      errors.push({
        instanceLocation,
        keyword: 'minItems',
        keywordLocation: `${schemaLocation}/minItems`,
        error: `Array has too few items (${instance.length} < ${$minItems}).`
      });
    }

    const length: number = instance.length;
    let i = 0;
    let stop = false;

    if ($prefixItems !== undefined) {
      const keywordLocation = `${schemaLocation}/prefixItems`;
      const length2 = Math.min($prefixItems.length, length);
      for (; i < length2; i++) {
        const result = evaluateSchema(
          instance[i],
          $prefixItems[i]!,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          `${instanceLocation}/${i}`,
          `${keywordLocation}/${i}`,
          undefined,
          dynamicScope
        );
        evaluated[i] = true;
        if (!result.valid) {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'prefixItems',
              keywordLocation,
              error: `Items did not match schema.`
            },
            ...result.errors
          );
          if (stop) break;
        }
      }
    }

    if ($items !== undefined) {
      const keywordLocation = `${schemaLocation}/items`;
      if (isArray($items)) {
        const length2 = Math.min($items.length, length);
        for (; i < length2; i++) {
          const result = evaluateSchema(
            instance[i],
            $items[i]!,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            `${keywordLocation}/${i}`,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'items',
                keywordLocation,
                error: `Items did not match schema.`
              },
              ...result.errors
            );
            if (stop) break;
          }
        }
      } else {
        for (; i < length; i++) {
          const result = evaluateSchema(
            instance[i],
            $items,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'items',
                keywordLocation,
                error: `Items did not match schema.`
              },
              ...result.errors
            );
            if (stop) break;
          }
        }
      }

      if (!stop && $additionalItems !== undefined) {
        const keywordLocation = `${schemaLocation}/additionalItems`;
        for (; i < length; i++) {
          const result = evaluateSchema(
            instance[i],
            $additionalItems,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'additionalItems',
                keywordLocation,
                error: `Items did not match additional items schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if ($contains !== undefined) {
      if (length === 0 && $minContains === undefined) {
        errors.push({
          instanceLocation,
          keyword: 'contains',
          keywordLocation: `${schemaLocation}/contains`,
          error: `Array is empty. It must contain at least one item matching the schema.`
        });
      } else if ($minContains !== undefined && length < $minContains) {
        errors.push({
          instanceLocation,
          keyword: 'minContains',
          keywordLocation: `${schemaLocation}/minContains`,
          error: `Array has less items (${length}) than minContains (${$minContains}).`
        });
      } else {
        const keywordLocation = `${schemaLocation}/contains`;
        const errorsLength = errors.length;
        let contained = 0;
        for (let j = 0; j < length; j++) {
          const result = evaluateSchema(
            instance[j],
            $contains,
            dialect,
            lookup,
            options,
            recursiveAnchor,
            `${instanceLocation}/${j}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          if (result.valid) {
            evaluated[j] = true;
            contained++;
          } else {
            errors.push(...result.errors);
          }
        }

        if (contained >= ($minContains || 0)) {
          errors.length = errorsLength;
        }

        if ($minContains === undefined && contained === 0) {
          errors.splice(errorsLength, 0, {
            instanceLocation,
            keyword: 'contains',
            keywordLocation,
            error: `Array does not contain item matching schema.`
          });
        } else if ($minContains !== undefined && contained < $minContains) {
          errors.push({
            instanceLocation,
            keyword: 'minContains',
            keywordLocation: `${schemaLocation}/minContains`,
            error: `Array must contain at least ${$minContains} items matching schema. Only ${contained} items were found.`
          });
        } else if ($maxContains !== undefined && contained > $maxContains) {
          errors.push({
            instanceLocation,
            keyword: 'maxContains',
            keywordLocation: `${schemaLocation}/maxContains`,
            error: `Array may contain at most ${$maxContains} items matching schema. ${contained} items were found.`
          });
        }
      }
    }

    if (!stop && $unevaluatedItems !== undefined) {
      const keywordLocation = `${schemaLocation}/unevaluatedItems`;
      for (i; i < length; i++) {
        if (evaluated[i]) {
          continue;
        }
        const result = evaluateSchema(
          instance[i],
          $unevaluatedItems,
          dialect,
          lookup,
          options,
          recursiveAnchor,
          `${instanceLocation}/${i}`,
          keywordLocation,
          undefined,
          dynamicScope
        );
        evaluated[i] = true;
        if (!result.valid) {
          errors.push(
            {
              instanceLocation,
              keyword: 'unevaluatedItems',
              keywordLocation,
              error: `Items did not match unevaluated items schema.`
            },
            ...result.errors
          );
        }
      }
    }

    if ($uniqueItems) {
      for (let j = 0; j < length; j++) {
        const a = instance[j];
        const ao = typeof a === 'object' && a !== null;
        for (let k = 0; k < length; k++) {
          if (j === k) {
            continue;
          }
          const b = instance[k];
          const bo = typeof b === 'object' && b !== null;
          if (a === b || (ao && bo && deepCompareStrict(a, b))) {
            errors.push({
              instanceLocation,
              keyword: 'uniqueItems',
              keywordLocation: `${schemaLocation}/uniqueItems`,
              error: `Duplicate items at indexes ${j} and ${k}.`
            });
            j = Number.MAX_SAFE_INTEGER;
            k = Number.MAX_SAFE_INTEGER;
          }
        }
      }
    }
  } else if (instanceType === 'number' && validation) {
    const {
      minimum: $minimum,
      maximum: $maximum,
      exclusiveMinimum: $exclusiveMinimum,
      exclusiveMaximum: $exclusiveMaximum,
      multipleOf: $multipleOf
    } = validation;

    if (draft === '4') {
      if (
        $minimum !== undefined &&
        (($exclusiveMinimum === true && instance <= $minimum) ||
          instance < $minimum)
      ) {
        errors.push({
          instanceLocation,
          keyword: 'minimum',
          keywordLocation: `${schemaLocation}/minimum`,
          error: `${instance} is less than ${
            $exclusiveMinimum ? 'or equal to ' : ''
          }${$minimum}.`
        });
      }
      if (
        $maximum !== undefined &&
        (($exclusiveMaximum === true && instance >= $maximum) ||
          instance > $maximum)
      ) {
        errors.push({
          instanceLocation,
          keyword: 'maximum',
          keywordLocation: `${schemaLocation}/maximum`,
          error: `${instance} is greater than ${
            $exclusiveMaximum ? 'or equal to ' : ''
          }${$maximum}.`
        });
      }
    } else {
      if ($minimum !== undefined && instance < $minimum) {
        errors.push({
          instanceLocation,
          keyword: 'minimum',
          keywordLocation: `${schemaLocation}/minimum`,
          error: `${instance} is less than ${$minimum}.`
        });
      }
      if ($maximum !== undefined && instance > $maximum) {
        errors.push({
          instanceLocation,
          keyword: 'maximum',
          keywordLocation: `${schemaLocation}/maximum`,
          error: `${instance} is greater than ${$maximum}.`
        });
      }
      if ($exclusiveMinimum !== undefined && instance <= $exclusiveMinimum) {
        errors.push({
          instanceLocation,
          keyword: 'exclusiveMinimum',
          keywordLocation: `${schemaLocation}/exclusiveMinimum`,
          error: `${instance} is less than or equal to ${$exclusiveMinimum}.`
        });
      }
      if ($exclusiveMaximum !== undefined && instance >= $exclusiveMaximum) {
        errors.push({
          instanceLocation,
          keyword: 'exclusiveMaximum',
          keywordLocation: `${schemaLocation}/exclusiveMaximum`,
          error: `${instance} is greater than or equal to ${$exclusiveMaximum}.`
        });
      }
    }
    if ($multipleOf !== undefined) {
      if (!isMultipleOf(instance, $multipleOf)) {
        errors.push({
          instanceLocation,
          keyword: 'multipleOf',
          keywordLocation: `${schemaLocation}/multipleOf`,
          error: `${instance} is not a multiple of ${$multipleOf}.`
        });
      }
    }
  } else if (instanceType === 'string') {
    const $minLength = validation?.minLength;
    const $maxLength = validation?.maxLength;
    const $pattern = validation?.pattern;
    const length =
      $minLength === undefined && $maxLength === undefined
        ? 0
        : ucs2length(instance);
    if ($minLength !== undefined && length < $minLength) {
      errors.push({
        instanceLocation,
        keyword: 'minLength',
        keywordLocation: `${schemaLocation}/minLength`,
        error: `String is too short (${length} < ${$minLength}).`
      });
    }
    if ($maxLength !== undefined && length > $maxLength) {
      errors.push({
        instanceLocation,
        keyword: 'maxLength',
        keywordLocation: `${schemaLocation}/maxLength`,
        error: `String is too long (${length} > ${$maxLength}).`
      });
    }
    if ($pattern !== undefined && !regExp($pattern).test(instance)) {
      errors.push({
        instanceLocation,
        keyword: 'pattern',
        keywordLocation: `${schemaLocation}/pattern`,
        error: `String does not match pattern.`
      });
    }
    if (
      $format !== undefined &&
      Object.hasOwn(formats, $format) &&
      !formats[$format]!(instance)
    ) {
      errors.push({
        instanceLocation,
        keyword: 'format',
        keywordLocation: `${schemaLocation}/format`,
        error: `String does not match format "${$format}".`
      });
    }
  }

  if (enteredResource && dynamicScope !== null) {
    dynamicScope.pop();
  }

  if (
    errors.length &&
    lookup[absoluteBases] &&
    schemaLocation !== '#' &&
    (draft === '4' ? schema.id : schema.$id)
  ) {
    locateErrors(errors, schemaLocation, lookup, schema);
  }

  return { valid: errors.length === 0, errors };
}
