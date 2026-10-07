module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:react/recommended',
    'plugin:react/jsx-runtime',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', 'node_modules', '.eslintrc.cjs'],
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  settings: { react: { version: '18.2' } },
  plugins: ['react-refresh'],
  rules: {
    'react/prop-types': 'off',
    // Pages load data in effects keyed on the selection (semester, section),
    // calling fetch functions declared in the component body.
    'react-hooks/exhaustive-deps': 'off',
    // Lines that start with "(" carry a leading ";" on purpose.
    'no-extra-semi': 'off',
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
  },
}
