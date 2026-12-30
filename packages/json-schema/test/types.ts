import type { Schema, SchemaDraft } from '../src/types.js';

export interface SchemaTestSuite {
  draft: SchemaDraft;
  name: string;
  tests: SchemaTest[];
}

export interface SchemaTest {
  description: string;
  tags?: string[];
  schema: Schema | boolean;
  externalSchemas?: Record<string, Schema | boolean>;
  tests: SchemaTestCase[];
}

export interface SchemaTestCase {
  description: string;
  data: unknown;
  valid: boolean;
  debug?: true;
}
