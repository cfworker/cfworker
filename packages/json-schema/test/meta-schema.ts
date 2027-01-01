import type { SchemaObject } from '../src/index.js';
import draft4 from './meta-schemas/draft-04/schema.json';
import draft7 from './meta-schemas/draft-07/schema.json';
import draft2019 from './meta-schemas/draft/2019-09/schema.json';
import core2019 from './meta-schemas/draft/2019-09/meta/core.json';
import applicator2019 from './meta-schemas/draft/2019-09/meta/applicator.json';
import validation2019 from './meta-schemas/draft/2019-09/meta/validation.json';
import metaData2019 from './meta-schemas/draft/2019-09/meta/meta-data.json';
import format2019 from './meta-schemas/draft/2019-09/meta/format.json';
import content2019 from './meta-schemas/draft/2019-09/meta/content.json';
import draft2020 from './meta-schemas/draft/2020-12/schema.json';
import core2020 from './meta-schemas/draft/2020-12/meta/core.json';
import applicator2020 from './meta-schemas/draft/2020-12/meta/applicator.json';
import validation2020 from './meta-schemas/draft/2020-12/meta/validation.json';
import metaData2020 from './meta-schemas/draft/2020-12/meta/meta-data.json';
import formatAnnotation2020 from './meta-schemas/draft/2020-12/meta/format-annotation.json';
import content2020 from './meta-schemas/draft/2020-12/meta/content.json';
import unevaluated2020 from './meta-schemas/draft/2020-12/meta/unevaluated.json';

export const metaSchemas = [
  draft4,
  draft7,
  draft2019,
  core2019,
  applicator2019,
  validation2019,
  metaData2019,
  format2019,
  content2019,
  draft2020,
  core2020,
  applicator2020,
  validation2020,
  metaData2020,
  formatAnnotation2020,
  content2020,
  unevaluated2020
] as SchemaObject[];
