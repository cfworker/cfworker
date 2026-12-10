import { dereference, initialBaseURI } from './dereference.js';
import { Schema, SchemaDraft, ValidationResult } from './types.js';
import { validate } from './validate.js';

export class Validator {
  private readonly lookup: ReturnType<typeof dereference>;

  constructor(
    private readonly schema: Schema | boolean,
    private readonly draft: SchemaDraft = '2019-09',
    private readonly shortCircuit = true
  ) {
    this.lookup = dereference(
      schema,
      undefined,
      undefined,
      undefined,
      undefined,
      draft
    );
  }

  public validate(instance: any): ValidationResult {
    return validate(
      instance,
      this.schema,
      this.draft,
      this.lookup,
      this.shortCircuit
    );
  }

  public addSchema(schema: Schema, id?: string): void {
    let baseURI = initialBaseURI;
    if (id) {
      schema = { ...schema, $id: id };
      // The id is also the base URI, as the $id is ignored beside a $ref in
      // drafts 4 and 7.
      baseURI = new URL(id, initialBaseURI);
      baseURI.hash = '';
    }
    dereference(schema, this.lookup, baseURI, '', true, this.draft);
  }
}
