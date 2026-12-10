import createClient from 'openapi-fetch';

import { apiBaseUrl } from './base-url';
import type { components, paths } from './schema';

/** Typed API client. Paths, params and responses come from FastAPI's OpenAPI schema. */
export const api = createClient<paths>({ baseUrl: apiBaseUrl });

export type Schemas = components['schemas'];

/** The API's standard error body: {"error": {"code", "message", "details"}}. */
export type ApiError = { error: { code: string; message: string; details?: unknown } };
