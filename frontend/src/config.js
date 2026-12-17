const isDev = process.env.NODE_ENV !== 'production'
// Единая точка входа для API: nginx проксирует /api в BFF.
// Frontend и API — одна и та же точка доступа, поэтому браузерный Origin
// совпадает с allowlist CORS BFF.
export const API_URL = process.env.API_URL || 'http://localhost:3000'
