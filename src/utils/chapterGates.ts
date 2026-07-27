// G7.6 期3 余项：三个确定性章级程序闸。都只红标不杀书（与 checkChapterPace 同族）。
//
// 原则：程序能判死的才程序判。判不了的（"这一段是不是设定说明"）用可验证的代理指标，
// 且宁可漏报也不误伤——误伤会让作者不再信任红标，那比没有红标更糟。

import { SEPARATOR_LINE_RE } from './paragraphStyle'

interface BeatLike {
  estWords?: number
}

/** beat 预估字数之和与实际字数的容许偏差 */
const BEAT_DEVIATION_TOLERANCE = 0.5
/** 单段设定说明的字数红线 */
const INFO_DUMP_CHARS = 150

/**
 * beat 预估字数之和 vs 实际成稿字数：偏差超过一半就红标。
 * 短了是章节缩水（节拍没写开），长了是注水（多出来的往往是设定复述）。
 */
export function checkBeatWordDeviation(beats: readonly BeatLike[], actualWords: number): string[] {
  const planned = beats.reduce((sum, b) => sum + (Number(b.estWords) || 0), 0)
  if (planned <= 0) return []
  const deviation = Math.abs(actualWords - planned) / planned
  if (deviation <= BEAT_DEVIATION_TOLERANCE) return []
  return [`本章 beat 预估共 ${planned} 字，实际成稿 ${actualWords} 字，偏差 ${Math.round(deviation * 100)}%（节拍没写开或注水）`]
}

/** 有对白、疑问、感叹的段落是场景，不是干讲解。 */
const SCENE_MARKERS = /[「」“”『』？！?!]/

/**
 * 单段超长且通篇陈述句 = 设定说明倾倒。
 * 代理指标而非语义判断：带任何对白/疑问/感叹标记的段落一律放过。
 */
export function checkInfoDensity(body: string): string[] {
  const warnings: string[] = []
  const paragraphs = String(body || '').split(/\n+/).map(p => p.trim()).filter(Boolean)
  for (const p of paragraphs) {
    if (p.length <= INFO_DUMP_CHARS) continue
    if (SCENE_MARKERS.test(p)) continue
    warnings.push(`单段设定说明 ${p.length} 字（超 ${INFO_DUMP_CHARS} 字红线）：${p.slice(0, 30)}…`)
  }
  return warnings
}

/** 章末钩的收尾标记：对白收、问号收、省略号收、感叹收。 */
const HOOK_ENDINGS = /[」”』？！?!…]$|\.{3}$/
/** 悬念词：即使以句号收，出现这些也算留了钩。 */
const SUSPENSE_WORDS = /本该|竟是|却是|居然|忽然|再也|从未|第一次|最后一次|不该|原来|真正的|究竟|为何|谁也没|没人知道|终究/

/** 章末是否留钩。平铺直叙的收尾（安稳睡下、一切如常）红标。 */
export function checkChapterHook(body: string): string[] {
  const paragraphs = String(body || '').split(/\n+/).map(p => p.trim()).filter(Boolean)
    // v53 实测：15/15 章全报"无钩"，证据却是「---」——史官偶尔用分隔符行收尾
    // （项目允许每章 1 处用于视角切换），闸就拿这行当章末段落。
    // 一个每章必响的闸是噪音不是信号：判钩子要看最后一段**正文**。
    .filter(p => !SEPARATOR_LINE_RE.test(p.replace(/\s+/g, '')))
  const last = paragraphs[paragraphs.length - 1]
  if (!last) return []
  if (HOOK_ENDINGS.test(last)) return []
  if (SUSPENSE_WORDS.test(last)) return []
  return [`章末无钩（既非对白/悬念收尾）：${last.slice(-30)}`]
}
