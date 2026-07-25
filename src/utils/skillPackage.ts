// NovGen 技能包格式（G11·openwork 采纳期1）：SKILL.md 风格的可分发技能文件。
// 格式：YAML frontmatter（name/description/version，--- 包裹）+ markdown 正文。
// 无 frontmatter 的普通 md/txt 按整篇正文宽容处理（向后兼容现有 import_skill）。

export interface SkillPackageMeta {
  name: string
  description: string
  version: string
}

export interface ParsedSkillPackage {
  meta: SkillPackageMeta | null
  body: string
}

const FRONTMATTER_RE = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?/

/** 解析技能包；frontmatter 存在且含 name 才认定 meta，否则 meta=null（整篇按正文）。 */
export function parseSkillPackage(raw: string): ParsedSkillPackage {
  const text = String(raw || '').trim()
  const m = text.match(FRONTMATTER_RE)
  if (!m) return { meta: null, body: text }
  const fields: Record<string, string> = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*[:：]\s*(.+?)\s*$/)
    if (kv) fields[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, '')
  }
  if (!fields.name) return { meta: null, body: text }
  return {
    meta: {
      name: fields.name,
      description: fields.description || '',
      version: fields.version || '1'
    },
    body: text.slice(m[0].length).trim()
  }
}

/** 序列化为技能包文本（导出/分发用）。 */
export function formatSkillPackage(meta: SkillPackageMeta, body: string): string {
  return `---\nname: ${meta.name}\ndescription: ${meta.description}\nversion: ${meta.version}\n---\n\n${body.trim()}\n`
}
