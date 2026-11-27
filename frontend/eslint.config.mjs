import js from '@eslint/js';

export default [
  { ignores: ['dist/**', '**/*.local.*', '**/*.local/**'] },
  { ...js.configs.recommended, files: ['**/*.mjs'] },
];
