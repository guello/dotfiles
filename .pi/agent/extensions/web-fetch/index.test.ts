import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import { EventEmitter } from 'node:events'
import { readFile, rm, stat } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { dirname } from 'node:path'
import { Readable } from 'node:stream'
import { mock, test, type TestContext } from 'node:test'
import { loadExtension } from '../../lib/utils.ts'

function load() {
  return loadExtension<typeof import('./index.ts')>('web-fetch/index.ts')
}

test('rejects private, special-use, mapped and non-HTTP URLs without a fallback', async () => {
  const { tool } = await load()
  let requests = 0
  const fetch = mock.method(globalThis, 'fetch', () => {
    requests++
    return new Response('Unexpected request', { headers: { 'content-type': 'text/plain' } })
  })
  try {
    for (const url of [
      'http://127.0.0.1/',
      'http://10.0.0.1/',
      'http://169.254.169.254/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'file:///etc/hosts',
      'ftp://example.com/',
      'https://user:pass@example.com/',
    ]) {
      await assert.rejects(tool.execute('fetch-test', { url }))
    }
    assert.equal(requests, 0)
  } finally {
    fetch.mock.restore()
  }
})

test('address classification blocks special-use IPs and permits public addresses', async () => {
  const { module } = await load()
  for (const address of [
    '0.0.0.0',
    '100.64.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '::',
    'fc00::1',
    'fe80::1',
    '2001:db8::1',
    '2002:7f00:1::',
  ]) {
    assert.equal(module.isPublicAddress(address), false, address)
  }
  assert.equal(module.isPublicAddress('8.8.8.8'), true)
  assert.equal(module.isPublicAddress('2606:4700:4700::1111'), true)
})

test('enforces streaming byte limits without Content-Length', async () => {
  const { module } = await load()
  const response = Readable.from([Buffer.alloc(6), Buffer.alloc(6)])
  await assert.rejects(module.readBody(response, 10), /too large/)
  assert.equal(response.destroyed, true)
})

interface Step {
  status?: number
  headers?: Record<string, string>
  body?: string
  chunks?: Buffer[]
}

interface RequestOptions {
  agent?: unknown
  headers: Record<string, string>
  lookup: (hostname: string, options: object, callback: (error: Error | null) => void) => void
}

function network(t: TestContext, steps: Step[], addresses = [{ address: '8.8.8.8', family: 4 }]) {
  const calls: { url: string; options: RequestOptions }[] = []
  t.mock.method(dns, 'lookup', () => addresses)
  const get = (url: URL, options: RequestOptions, onResponse: (response: Readable) => void) => {
    calls.push({ url: url.href, options })
    const request = new EventEmitter()
    queueMicrotask(() =>
      options.lookup(url.hostname, { all: true }, error => {
        if (error) {
          request.emit('error', error)
          return
        }
        const step = steps.shift()
        if (!step) {
          request.emit('error', new Error('Unexpected request'))
          return
        }
        const response = Object.assign(
          Readable.from(step.chunks ?? [Buffer.from(step.body ?? 'Body')]),
          {
            statusCode: step.status ?? 200,
            headers: step.headers ?? { 'content-type': 'text/plain' },
          }
        )
        onResponse(response)
      })
    )
    return request
  }
  t.mock.method(http, 'get', get as unknown as typeof http.get)
  t.mock.method(https, 'get', get as unknown as typeof https.get)
  return calls
}

test('DNS validation pins public results and blocks private or mixed answers', async t => {
  const { module } = await load()
  for (const addresses of [
    [{ address: '127.0.0.1', family: 4 }],
    [
      { address: '8.8.8.8', family: 4 },
      { address: '10.0.0.1', family: 4 },
    ],
  ]) {
    network(t, [], addresses)
    await assert.rejects(
      module.fetchPublic('https://public.example/', AbortSignal.timeout(1000)),
      /private|special-use/
    )
    t.mock.restoreAll()
  }
  const calls = network(t, [{ body: 'Public body' }])
  const result = await module.fetchPublic('https://public.example/', AbortSignal.timeout(1000))
  assert.equal(result.body.toString(), 'Public body')
  assert.equal(calls[0].options.agent, false)
  assert.equal(calls[0].options.headers['Accept-Encoding'], 'identity')
})

test('revalidates redirected URLs and bounds redirects', async t => {
  const { module } = await load()
  const calls = network(t, [{ status: 302, headers: { location: 'http://127.0.0.1/' } }])
  await assert.rejects(
    module.fetchPublic('https://public.example/', AbortSignal.timeout(1000)),
    /Private/
  )
  assert.equal(calls.length, 1)
  t.mock.restoreAll()
  network(
    t,
    Array.from({ length: 4 }, () => ({ status: 302, headers: { location: '/again' } }))
  )
  await assert.rejects(
    module.fetchPublic('https://public.example/', AbortSignal.timeout(1000)),
    /Too many redirects/
  )
})

test('reads a page with many unclosed tags in linear time', async t => {
  const { tool } = await load()
  const chunk = JSON.stringify('1:["$","p",null,{"children":"Page text"}]').slice(1, -1)
  const push = '<script>self.__next_f.push([1,"'
  network(t, [
    {
      headers: { 'content-type': 'text/html' },
      body: `${push}${chunk}"])</script>${'<title'.repeat(40_000)}${push.repeat(20_000)}`,
    },
  ])
  const start = performance.now()
  await tool.execute('fetch-test', { url: 'https://public.example/' }).catch(() => {})
  assert.ok(performance.now() - start < 2000)
})
