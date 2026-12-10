// Regenerates the mobile app's typed API client from the FastAPI code.
//   pnpm gen:api
// 1. Exports the OpenAPI schema (no server needed) to services/api/openapi.json
// 2. Generates TypeScript types into apps/mobile/src/lib/api/schema.d.ts
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

run('uv run --package api python -m app.scripts.export_openapi services/api/openapi.json');
run(
  'pnpm exec openapi-typescript ../../services/api/openapi.json -o src/lib/api/schema.d.ts',
  resolve(root, 'apps/mobile'),
);
