/** In-memory sliding-window limiter keyed by wallet. Good enough for one relayer instance. */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  constructor(
    private perMinute: number,
    private perDay: number,
    private now: () => number = Date.now,
  ) {}

  /** Returns null when allowed (and records the hit), or a reason string. */
  take(key: string): string | null {
    const t = this.now()
    const day = 86_400_000
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < day)
    const lastMinute = list.filter((x) => t - x < 60_000).length
    if (lastMinute >= this.perMinute) return `rate limit: ${this.perMinute} sponsored tx per minute`
    if (list.length >= this.perDay) return `rate limit: ${this.perDay} sponsored tx per day`
    list.push(t)
    this.hits.set(key, list)
    return null
  }
}
