#!/usr/bin/env node
// 版本号唯一源维护 + 语义化递增 + 提交 + 打标（全局硬规矩，见 CLAUDE.md §5.6）
// 用法：node scripts/bump-version.mjs <major|minor|patch> ["提交说明"]
//   major：破坏性/架构级改动（管线重构、协议不兼容）
//   minor：新功能（新架构层、新工具、新界面能力）
//   patch：修复（bug 修复、文案、小调整）
// 版本号只存在于 src-tauri/Cargo.toml，本脚本是唯一被允许的改入口。
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const level = process.argv[2]
const note = process.argv[3] || ''
if (!['major', 'minor', 'patch'].includes(level)) {
  console.error('用法：node scripts/bump-version.mjs <major|minor|patch> ["提交说明"]')
  process.exit(1)
}

const FILE = 'src-tauri/Cargo.toml'
const LOCK_FILE = 'src-tauri/Cargo.lock'
const raw = fs.readFileSync(FILE, 'utf8')
const m = raw.match(/^version\s*=\s*"(\d+)\.(\d+)\.(\d+)"\s*$/m)
if (!m) { console.error('Cargo.toml 里找不到 version = "x.y.z"'); process.exit(1) }
let [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])]
if (level === 'major') { maj++; min = 0; pat = 0 }
else if (level === 'minor') { min++; pat = 0 }
else pat++
const next = `${maj}.${min}.${pat}`
fs.writeFileSync(FILE, raw.replace(/^version\s*=\s*"[\d.]+"\s*$/m, `version = "${next}"`))
console.log(`版本：${m[1]}.${m[2]}.${m[3]} → ${next}（${level}）`)

const releaseFiles = [FILE]
if (fs.existsSync(LOCK_FILE)) {
  const lock = fs.readFileSync(LOCK_FILE, 'utf8')
  const packageVersion = /(\[\[package\]\]\r?\nname = "omni-factory"\r?\nversion = ")([^"]+)(")/
  if (!packageVersion.test(lock)) {
    console.error('Cargo.lock 里找不到 omni-factory 包版本，停止发布以免版本漂移')
    process.exit(1)
  }
  fs.writeFileSync(LOCK_FILE, lock.replace(packageVersion, `$1${next}$3`))
  releaseFiles.push(LOCK_FILE)
}

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' })
const releaseMessage = `chore(release): v${next}${note ? ` ${note}` : ''}`
run('git', ['add', '--', ...releaseFiles])
run('git', ['commit', '-m', releaseMessage, '-m', 'Co-Authored-By: Kimi Code <noreply@moonshot.cn>'])
run('git', ['tag', '-a', `v${next}`, '-m', `v${next}${note ? ` ${note}` : ''}`])
console.log(`已提交并打标 v${next}（未 push——push 仍需公子明说）`)
