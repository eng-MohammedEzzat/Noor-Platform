import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile('.env');
// Database fixtures exercise both multi-school legacy records and explicit single-school mode.
delete process.env.PLATFORM_SCHOOL_ID;

export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.js'],
    // Each suite creates and migrates a PostgreSQL database.
    maxWorkers: 2,
    hookTimeout: 20_000,
    testTimeout: 20_000,
  },
});
