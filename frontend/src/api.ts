export async function fetchHealth(signal?: AbortSignal): Promise<void> {
  const response = await fetch('/api/health', { signal })
  if (!response.ok) throw new Error(`Health check failed: ${response.status}`)

  const body: unknown = await response.json()
  const healthy =
    typeof body === 'object' && body !== null && 'status' in body && body.status === 'ok'
  if (!healthy) throw new Error('Unexpected health response')
}
