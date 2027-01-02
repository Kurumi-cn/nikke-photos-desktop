// SPDX-License-Identifier: GPL-3.0-or-later
// Only replace CommonJS boundaries. Keep the post-export adaptive solver intact.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const commit = '074d22e79ec28a129e9d28d92d662c0788892a0e'
const blobs = {
  "LICENSE": "02b60e16c7bcbd53ae6e873997ede4f3b4d23c41",
  "src/affix_solver.js": "0b31a8bf2489720244973f963d3219094c09a500",
  "src/affix_4gear_solver.js": "b52910b3c792e3e9b2e53af472777b5ca1fc2ec8",
  "src/affix_allocation.js": "770fbc4ce74749bf2d643770e174c43146d1d2e5",
  "src/affix_tier_ranges.js": "ae6d1009a6920658cd2dbe778cf231bfb7055a66",
  "tests/affix.test.cjs": "e89b57f362aaddcabe9d545f3b65fb83b02a7c5c"
}
const outputs = {
  'src/affix_solver.js': 'src/zbx/affix_solver.mjs',
  'src/affix_allocation.js': 'src/zbx/affix_allocation.mjs',
  'src/affix_4gear_solver.js': 'src/simulator/affix_4gear_solver.mjs',
}

export function convertZbxSource(original, name = 'src/affix_solver.js') {
  let code = original.replace(/\r\n/g, '\n')
  if (!outputs[name] || code.split('module.exports = {').length !== 2) throw Error('Unexpected zbx exports: '+name)
  code = code.replace('module.exports = {', 'export {')
  if (name === 'src/affix_4gear_solver.js') {
    code = "import { solve, forecast, EFFECT } from '../zbx/affix_solver.mjs'\n" +
      "import { allocate } from '../zbx/affix_allocation.mjs'\n" +
      code.replace(/    if \(typeof require === 'function'\) \{[^]*?    throw new Error\('缺少单装备求解器[^\n]+/, '    return solve;')
          .replace("require('./affix_allocation.js').allocate(", 'allocate(')
          .replace("  const { forecast, EFFECT } = require('./affix_solver.js');\n",'')
  }
  if (/\brequire\s*\(|module\.exports/.test(code)) throw Error('Unexpected zbx dependency: '+name)
  return '// SPDX-License-Identifier: MIT\n// Copyright (c) 2024 zbxzbx98. See ../../vendor/zbx/074d22e/LICENSE. Generated from '+commit+'\n'+code
}

export function generateZbxModule(root) {
  const base = path.join(root, 'tools/equipment-reroll')
  const source = path.join(base, 'vendor/zbx', commit.slice(0,7))
  const hash = value => crypto.createHash('sha256').update(value).digest('hex')
  const files = {}
  for (const [name, expected] of Object.entries(blobs)) {
    const original = fs.readFileSync(path.join(source,name),'utf8').replace(/\r\n/g,'\n')
    const blob = crypto.createHash('sha1').update('blob '+Buffer.byteLength(original)+'\0').update(original).digest('hex')
    if (blob !== expected) throw Error('Pinned zbx source mismatch: '+name)
    files[name] = { originalSha256: hash(original) }
    if (outputs[name]) {
      const generated = convertZbxSource(original,name)
      fs.writeFileSync(path.join(base,outputs[name]),generated)
      Object.assign(files[name],{ output: outputs[name], generatedSha256: hash(generated) })
    }
  }
  fs.writeFileSync(path.join(base, 'vendor/zbx/source.json'), JSON.stringify({
    repository: 'https://github.com/zbxzbx98/zbxzbx98.github.io',
    commit, license: 'MIT', files, changes: ['CommonJS imports and exports converted to static ESM'],
  }, null, 2) + '\n')
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generateZbxModule(path.resolve(import.meta.dirname, '..'))
}
