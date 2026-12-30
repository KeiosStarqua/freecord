export const SNAPSHOT_TIMEOUT_MS = 90_000
export const ROOMS_TIMEOUT_MS = 45_000

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), ms)
  })
  return Promise.race([promise.finally(() => clearTimeout(timer)), timeout])
}
