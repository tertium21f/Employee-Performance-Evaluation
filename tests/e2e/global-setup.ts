import { execSync } from 'node:child_process';

export default function globalSetup() {
  execSync('pnpm exec tsx tests/e2e/prepare-db.ts', { stdio: 'inherit' });
}
