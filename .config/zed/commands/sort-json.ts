#!/usr/bin/env node
// Sorts the object keys of a JSON or JSONC file in place and keeps its comments.
// Usage: sort-json.ts [--deep] <file>   --deep also sorts arrays.

import { readFileSync, writeFileSync } from 'node:fs'

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Scalar = Exclude<Json, object>
type Compare<T> = (a: T, b: T) => number

interface Node {
  text: string
  value: Json
}

interface Item extends Node {
  key: string
  lead: string
  tail: string
}

const args = process.argv.slice(2)
const deep = args.includes('--deep')
const file = args.find(arg => arg !== '--deep')

const TRIVIA = /(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y
const SAME_LINE = /(?:[^\S\n]|\/\/[^\n]*|\/\*[^\n]*?\*\/)*/y
const SCALAR = /"(?:[^"\\\n]|\\.)*"|-?\d[\d.eE+-]*|true|false|null/y
const TYPES = ['null', 'boolean', 'number', 'string', 'array', 'object']

function compareScalars(a: Scalar, b: Scalar) {
  if (a === null || b === null || a === b) return 0
  return a < b ? -1 : 1
}

function compareLists<T>(a: T[], b: T[], compare: Compare<T>) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compare(a[i]!, b[i]!)
    if (order) return order
  }
  return a.length - b.length
}

function typeOf(value: Json) {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'array' : typeof value
}

function isObject(value: Json): value is { [key: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function compareValues(a: Json, b: Json): number {
  const order = TYPES.indexOf(typeOf(a)) - TYPES.indexOf(typeOf(b))
  if (order) return order
  if (Array.isArray(a) && Array.isArray(b)) return compareLists(a, b, compareValues)
  if (isObject(a) && isObject(b)) {
    const aKeys = Object.keys(a).sort()
    const bKeys = Object.keys(b).sort()
    return (
      compareLists(aKeys, bKeys, compareScalars) ||
      compareLists(
        aKeys.map(key => a[key]!),
        bKeys.map(key => b[key]!),
        compareValues
      )
    )
  }
  return compareScalars(a as Scalar, b as Scalar)
}

function sortJson(source: string) {
  let position = 0

  const fail: () => never = () => {
    const line = source.slice(0, position).split('\n').length
    throw new SyntaxError(`invalid JSON at line ${line}`)
  }
  const take = (pattern: RegExp) => {
    pattern.lastIndex = position
    const match = pattern.exec(source)
    if (!match) return fail()
    position = pattern.lastIndex
    return match[0]
  }
  const takeScalar = (): { text: string; value: Scalar } => {
    const text = take(SCALAR)
    try {
      return { text, value: JSON.parse(text) }
    } catch {
      return fail()
    }
  }

  const readValue = (): Node => {
    const open = source[position]
    return open === '{' || open === '[' ? readContainer(open) : takeScalar()
  }

  const readItem = (inObject: boolean) => {
    if (!inObject) return { key: '', ...readValue() }
    const key = takeScalar()
    if (typeof key.value !== 'string') return fail()
    const before = take(TRIVIA)
    if (source[position++] !== ':') fail()
    const after = take(TRIVIA)
    const { text, value } = readValue()
    return { key: key.value, text: `${key.text}${before}:${after}${text}`, value }
  }

  const readContainer = (open: string): Node => {
    const inObject = open === '{'
    const close = inObject ? '}' : ']'
    const items: Item[] = []
    let trailingComma = false
    position++
    let lead = take(TRIVIA)

    while (source[position] !== close) {
      const item = { lead, ...readItem(inObject), tail: take(SAME_LINE) }
      items.push(item)
      lead = take(TRIVIA)
      trailingComma = source[position] === ','
      if (trailingComma) {
        position++
        item.tail += lead + take(SAME_LINE)
        lead = take(TRIVIA)
      } else if (source[position] !== close) {
        fail()
      }
      if (!/\/[/*]/.test(item.tail)) {
        lead = item.tail + lead
        item.tail = ''
      }
    }
    position++

    if (inObject) items.sort((a, b) => compareScalars(a.key, b.key))
    else if (deep) items.sort((a, b) => compareValues(a.value, b.value))

    const value = inObject
      ? Object.fromEntries(items.map(item => [item.key, item.value]))
      : items.map(item => item.value)

    let text = open
    let tail = ''
    const append = (next: string) => {
      text += tail.includes('//') && !next.startsWith('\n') ? `\n${next}` : next
    }
    for (const [index, item] of items.entries()) {
      append(item.lead)
      text += item.text
      tail = item.tail
      if (index < items.length - 1 || trailingComma) text += ','
      text += tail
    }
    append(lead)
    return { text: text + close, value }
  }

  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  position = bom.length
  const head = take(TRIVIA)
  const { text } = readValue()
  const foot = take(TRIVIA)
  if (position !== source.length) fail()
  return bom + head + text + foot
}

try {
  if (!file) throw new Error('usage: sort-json.ts [--deep] <file>')
  const source = readFileSync(file, 'utf8')
  const sorted = sortJson(source)
  if (sorted !== source) writeFileSync(file, sorted)
} catch (error) {
  console.error(`sort-json: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
