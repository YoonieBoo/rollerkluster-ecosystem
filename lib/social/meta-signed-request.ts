import { createHmac, timingSafeEqual } from 'crypto';
import { metaConfig } from './config';

// Server-only. Meta calls our deauthorize / data-deletion endpoints with a
// form field "signed_request" = base64url(signature).base64url(payload),
// signed with the Meta app secret (HMAC-SHA256). user_id is the person's
// app-scoped Facebook user id (social_connections.meta_user_id).
export function parseMetaSignedRequest(signedRequest: string | null): { user_id?: string } | null {
  if (!signedRequest || !metaConfig.appSecret) return null;
  const [signature, payload] = signedRequest.split('.');
  if (!signature || !payload) return null;
  const expected = createHmac('sha256', metaConfig.appSecret).update(payload).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { user_id?: string };
  } catch {
    return null;
  }
}
