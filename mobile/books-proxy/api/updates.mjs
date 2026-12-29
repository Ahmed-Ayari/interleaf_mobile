const releaseUrl = 'https://api.github.com/repos/Ahmed-Ayari/interleaf_mobile/releases/latest'

export default async function updates(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  res.setHeader('Cache-Control', 'no-store')
  try {
    const response = await fetch(releaseUrl, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Interleaf-Updates' },
      signal: AbortSignal.timeout(9000),
      redirect: 'error'
    })
    if (response.status === 404) return res.status(204).end()
    if (!response.ok) return res.status(response.status === 403 || response.status === 429 ? 429 : 502).end()
    const release = await response.json()
    const { tag_name, draft, prerelease, assets } = release
    if (typeof tag_name !== 'string' || !Array.isArray(assets)) return res.status(502).end()
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600')
    return res.status(200).json({
      tag_name, draft, prerelease,
      assets: assets.map(({ name, size, digest }) => ({ name, size, digest }))
    })
  } catch {
    return res.status(502).end()
  }
}
