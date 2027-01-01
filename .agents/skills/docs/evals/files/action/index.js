import { appendFileSync, readFileSync } from 'node:fs'

const input = name => process.env[`INPUT_${name.toUpperCase()}`] ?? ''
const api = process.env.GITHUB_API_URL ?? 'https://api.github.com'

async function request(method, path, body) {
  const response = await fetch(`${api}/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${input('token')}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}`)
  return response.status === 204 ? undefined : response.json()
}

function sizeOf(lines, smallMax, largeMin) {
  if (lines <= smallMax) return 'small'
  return lines >= largeMin ? 'large' : 'medium'
}

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const pull = event.pull_request
  if (!pull) {
    console.log('This event has no pull request, so there is nothing to label.')
    return
  }
  const smallMax = Number(input('small-max'))
  const largeMin = Number(input('large-min'))
  if (!Number.isInteger(smallMax) || !Number.isInteger(largeMin) || smallMax >= largeMin) {
    throw new Error(
      'small-max and large-min must be integers, and small-max must be less than large-min.'
    )
  }
  const prefix = input('prefix')
  const lines = pull.additions + pull.deletions
  const size = sizeOf(lines, smallMax, largeMin)
  const wanted = `${prefix}${size}`
  const labels = await request('GET', `/issues/${pull.number}/labels?per_page=100`)
  for (const { name } of labels) {
    if (name.startsWith(prefix) && name !== wanted) {
      await request('DELETE', `/issues/${pull.number}/labels/${encodeURIComponent(name)}`)
    }
  }
  if (!labels.some(({ name }) => name === wanted)) {
    await request('POST', `/issues/${pull.number}/labels`, { labels: [wanted] })
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `size=${size}\nlines=${lines}\n`)
  console.log(`${lines} changed lines: ${wanted}`)
}

main().catch(error => {
  console.log(`::error::${error.message}`)
  process.exitCode = 1
})
