import redis from './_upstashClient.js'

export function getClientIp(req: any): string {
  const fwd = req?.headers?.['x-forwarded-for']
  const raw = Array.isArray(fwd) ? fwd[0] : fwd
  return String(raw || req?.socket?.remoteAddress || 'unknown').split(',')[0].trim()
}

/** Fixed-window counter. Returns how many seconds to wait when the limit is exceeded, otherwise 0. */
export async function hit(key: string, limit: number, windowSeconds: number): Promise<number> {
  const k = `rl:${key}`
  const count = await redis.incr(k)
  if (count === 1) await redis.expire(k, windowSeconds)
  if (count > limit) {
    const ttl = await redis.ttl(k)
    return ttl > 0 ? ttl : windowSeconds
  }
  return 0
}

export async function reset(key: string): Promise<void> {
  await redis.del(`rl:${key}`)
}

/** Replies 429 and returns true when blocked. */
export async function limited(_req: any, res: any, scope: string, id: string, limit: number, windowSeconds: number): Promise<boolean> {
  const wait = await hit(`${scope}:${id}`, limit, windowSeconds)
  if (!wait) return false
  res.setHeader('Retry-After', String(wait))
  res.status(429).json({ error: 'Zbyt wiele prób. Spróbuj ponownie później.', retryAfter: wait })
  return true
}
