import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// IEEE 754 defines these exactly, so every JavaScript engine agrees on them.
const exactMath = 'sqrt|abs|floor|ceil|trunc|min|max|imul|fround|sign';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Hot loops index typed arrays whose bounds are known; `!` documents that.
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `MemberExpression[object.name="Math"]:not([property.name=/^(${exactMath})$/])`,
          message:
            'Not reproducible across engines. Use src/sim/math.ts or src/sim/rng.ts instead (see docs/decisions/0002).',
        },
        { selector: 'BinaryExpression[operator="**"]', message: '** is not reproducible across engines.' },
      ],
      'no-restricted-globals': ['error', 'Date', 'performance', 'window', 'document', 'self'],
      'no-restricted-imports': ['error', { patterns: ['**/ui/*', '**/render/*', '**/worker/*', 'node:*'] }],
    },
  },
);
