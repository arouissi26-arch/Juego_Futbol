import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'dist/**', 'reports/**', 'public/**', 'standalone-*.js'],
  },
  js.configs.recommended,
  {
    files: ['tests/**'],
    languageOptions: { globals: { __footballDebug: 'readonly' } },
  },
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': 'warn',
      'no-cond-assign': 'off',
      'no-sparse-arrays': 'off',
      'no-useless-escape': 'off',
      'no-prototype-builtins': 'off',
      'no-fallthrough': 'warn',
      'no-case-declarations': 'off',
      'no-constant-condition': 'off',
      'no-unsafe-finally': 'warn',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
    },
  },
];
