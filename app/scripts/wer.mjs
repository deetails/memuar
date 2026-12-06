#!/usr/bin/env node
// WER (word error rate) between a reference text file and a hypothesis markdown file.
// Usage: node app/scripts/wer.mjs <reference.txt> <hypothesis.md>
// Prints only numbers, never the text itself.

import { readFileSync } from 'node:fs'

function normalize(text) {
  let t = text
  // Strip timestamps at line starts: "00:12:34", "00:12", "[00:12:34]"
  t = t.replace(/^[ \t]*(\[[^\]]*\]|\d{1,2}:\d{2}(:\d{2})?([.,]\d+)?)[ \t]*/gm, '')
  // Strip markdown headers entirely (often "## 00:12 Speaker" or "## Speaker")
  t = t.replace(/^[ \t]*#{1,6}[^\n]*$/gm, '')
  // Strip speaker labels at line starts: up to 3 title-case words followed by a colon
  t = t.replace(/^[ \t]*(\p{Lu}[\p{L}\p{M}'’-]*[ \t]+){0,2}\p{Lu}[\p{L}\p{M}'’-]*:[ \t]*/gmu, '')
  t = t.replace(/[*_`#>~]+/g, ' ')
  // lowercase, ё→е, remove punctuation, split into words
  t = t.toLowerCase().replaceAll('ё', 'е')
  t = t.replace(/[^\p{L}\p{N}\s-]/gu, ' ')
  return t.split(/\s+/).filter(Boolean)
}

function levenshteinOps(ref, hyp) {
  const n = ref.length, m = hyp.length
  // dp[i][j] = distance; track operations
  const d = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = 0; i <= n; i++) d[i][0] = i
  for (let j = 0; j <= m; j++) d[0][j] = j
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (ref[i - 1] === hyp[j - 1]) d[i][j] = d[i - 1][j - 1]
      else d[i][j] = 1 + Math.min(d[i - 1][j - 1], d[i][j - 1], d[i - 1][j])
    }
  }
  // backtrack: count substitutions, insertions, deletions
  let sub = 0, ins = 0, del = 0
  let i = n, j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && ref[i - 1] === hyp[j - 1]) { i--; j-- }
    else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) { sub++; i--; j-- }
    else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { ins++; j-- }
    else { del++; i-- }
  }
  return { dist: d[n][m], sub, ins, del }
}

const [refPath, hypPath] = process.argv.slice(2)
if (!refPath || !hypPath) {
  console.error('usage: node app/scripts/wer.mjs <reference.txt> <hypothesis.md>')
  process.exit(1)
}

const ref = normalize(readFileSync(refPath, 'utf8'))
let hyp = normalize(readFileSync(hypPath, 'utf8'))
const n = ref.length
if (n === 0) {
  console.error('reference is empty after normalization')
  process.exit(1)
}
// compare only the first N words of the hypothesis, N = reference length
hyp = hyp.slice(0, n)
const { dist, sub, ins, del } = levenshteinOps(ref, hyp)
const wer = dist / n
console.log(`WER ${(wer * 100).toFixed(2)}%`)
console.log(`words ${n}`)
console.log(`substitutions ${sub}`)
console.log(`insertions ${ins}`)
console.log(`deletions ${del}`)
