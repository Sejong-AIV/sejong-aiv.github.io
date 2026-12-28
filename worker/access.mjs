// Cloudflare Access enforces one Allow policy: Google sign-in and the exact email list.
// Do not trust an email address, a user ID, or a cookie supplied by the browser.
import {createRemoteJWKSet, jwtVerify} from 'jose'

let cache
export function settings(env) {
  const issuer = env.ACCESS_ISSUER
  const audience = env.ACCESS_AUD
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      !/^[a-f0-9]{64}$/.test(audience)) throw new Error('Access settings missing')
  if (cache?.issuer !== issuer) {
    const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), {timeoutDuration: 5000})
    cache = {issuer, keys}
  }
  return {...cache, audience}
}

export async function identify(request, {issuer, audience, keys}) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token || token.length > 16384) return null
  const {payload} = await jwtVerify(token, keys, {
    algorithms: ['RS256'], issuer, audience,
    requiredClaims: ['sub', 'iat', 'exp', 'email', 'type']
  })
  if (payload.type !== 'app' || typeof payload.sub !== 'string' || !payload.sub.trim() ||
      typeof payload.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(payload.email) ||
      payload.iat > Date.now()/1000 + 30 || payload.exp <= payload.iat) return null
  // Keep email addresses out of IndexedDB keys, commit metadata and request headers.
  const key = new TextEncoder().encode(JSON.stringify([issuer, payload.sub]))
  const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', key)),
    n => n.toString(16).padStart(2, '0')).join('')
  return {user: {id, name: payload.email}, expiresAt: payload.exp * 1000}
}
