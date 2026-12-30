import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliesToDraft, drafts } from './test/drafts.ts';
import { unsupportedTests } from './test/unsupported.ts';

const packageDir = dirname(
  fileURLToPath(import.meta.resolve('json-schema-test-suite/package.json'))
);
const dir = join(packageDir, 'validation', 'tests');
const files = (await readdir(dir, { recursive: true }))
  .map(file => file.split(sep).join('/'))
  .filter(file => file.endsWith('.json') && !file.startsWith('proposals/'))
  .sort();

const imports = new Set();
const suites = [];
const counts = {};
for (const draft of [...drafts, 'total']) {
  counts[draft] = {
    runnable: 0,
    'of which unsupported': 0,
    'format-annotation': 0,
    blocked: 0
  };
}

// Import each fixture once. Keep the original JSON (including keys such as
// "__proto__") and select only the cases that apply to each draft.
for (const [i, file] of files.entries()) {
  const { tests } = JSON.parse(await readFile(join(dir, file), 'utf8'));
  const id = `suite${i}`;
  for (const draft of drafts) {
    const name = `draft${draft}/${file.slice(0, -5)}`;
    const selected = [];
    const row = counts[draft];
    for (const [index, test] of tests.entries()) {
      if (!appliesToDraft(draft, test.compatibility)) continue;
      const count = test.tests.length;
      if (test.tags?.includes('format-annotation')) {
        row['format-annotation'] += count;
        continue;
      }
      const expected = unsupportedTests[name]?.[test.description];
      if (typeof expected === 'string') {
        row.blocked += count;
      } else {
        row.runnable += count;
        if (expected) {
          row['of which unsupported'] += test.tests.filter(example =>
            Object.hasOwn(expected, example.description)
          ).length;
        }
      }
      selected.push(`${id}.tests[${index}]`);
    }
    if (selected.length) {
      imports.add(
        `import ${id} from 'json-schema-test-suite/validation/tests/${file}';`
      );
      suites.push(
        `  { draft: '${draft}', name: '${name}', tests: [${selected.join(', ')}] as SchemaTest[] }`
      );
    }
  }
}

for (const draft of drafts) {
  if (!counts[draft].runnable) throw new Error(`No tests for draft ${draft}`);
  for (const key of Object.keys(counts.total)) {
    counts.total[key] += counts[draft][key];
  }
}
console.log('JSON Schema examples by draft (format-annotation excluded)');
console.table(counts);

await writeFile(
  'test/json-schema-test-suite.ts',
  `import type { SchemaTest, SchemaTestSuite } from './types.js';\n` +
    [...imports].join('\n') +
    `\nexport const suites: SchemaTestSuite[] = [\n${suites.join(',\n')}\n];\n`
);
