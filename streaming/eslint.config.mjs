import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

/**
 * ESLint flat config.
 *
 * `next lint` was removed in Next.js 16, so linting runs through the ESLint CLI
 * (`npm run lint`) against this file.
 */
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    rules: {
      // Artwork is served and resized by the provider CDN; the built-in image
      // pipeline is intentionally not used for remote catalog artwork.
      '@next/next/no-img-element': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      // Data fetching genuinely belongs in an effect: these components load from
      // authenticated /api/* routes on mount and on dependency changes, and the
      // alternative (threading server data through props everywhere) would
      // duplicate state the server already owns. The rule's real concern —
      // cascading renders — is handled by guarding on loading/error state and by
      // keeping the fetch callbacks stable.
      'react-hooks/set-state-in-effect': 'off',

      // Only meaningful when the React Compiler is enabled; it is not (see
      // next.config.ts). Manual memoization is kept deliberately where it keeps
      // effect dependencies stable.
      'react-hooks/preserve-manual-memoization': 'off',
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'node_modules/**',
    'coverage/**',
  ]),
]);

export default eslintConfig;