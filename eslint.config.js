import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.vercel'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['public/**/*.js', 'build/sw.js'],
    languageOptions: {
      // Los nombres en mayúsculas los rellena build/site.ts al compilar.
      globals: { ...globals.browser, ...globals.serviceworker, __PAGES__: 'readonly', __FILES__: 'readonly', __OCR_FILES__: 'readonly' },
      sourceType: 'script',
    },
  },
  {
    files: ['*.{js,ts}', 'build/**/*.ts', 'tests/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      // Las expresiones de limpieza de texto necesitan nombrar caracteres de control.
      'no-control-regex': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  }
);
