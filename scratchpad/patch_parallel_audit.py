"""三审并发 + 合并成一次返工。

要点：共享的 streamClient 是模块级单例，一次只能跑一个调用（currentStreamId 会被覆盖），
所以并发的每一路必须自带 useAgentStream 实例——与 dispatchSubagent 同款做法。
"""
import io

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()


def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)


rep("import { resolveOutputBudget, type BudgetTier } from '@/utils/modelOutputBudget'",
    "import { resolveOutputBudget, type BudgetTier } from '@/utils/modelOutputBudget'" + NL
    + "import { mergeAuditFindings, buildMergedDirective, type AuditFinding } from '@/utils/mergedRework'")

# 三个审计函数改为可注入 stream 客户端（默认仍用共享单例，旧调用方不受影响）
rep("async function auditChapterConsistency(chapterText: string): Promise<ConsistencyAuditResult> {",
    "async function auditChapterConsistency(chapterText: string, client = streamClient): Promise<ConsistencyAuditResult> {")
rep("async function auditChapterEmotion(chapterText: string, chapter: AutoOutlineChapter): Promise<EmotionAuditResult> {",
    "async function auditChapterEmotion(chapterText: string, chapter: AutoOutlineChapter, client = streamClient): Promise<EmotionAuditResult> {")

# 各自函数体里把 streamClient 换成注入的 client
import re


def swap_in_function(fn_signature_marker, s):
    start = s.index(fn_signature_marker)
    # 函数体结束：下一处顶格 '}\n' 之后
    end = s.index(NL + '}' + NL, start)
    body = s[start:end]
    body = body.replace('streamClient.reset()', 'client.reset()')
    body = body.replace('await streamClient.invokeStream(', 'await client.invokeStream(')
    return s[:start] + body + s[end:]


s = swap_in_function('async function auditChapterConsistency(chapterText: string, client = streamClient)', s)
s = swap_in_function('async function auditChapterEmotion(chapterText: string, chapter: AutoOutlineChapter, client = streamClient)', s)

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok: 审计函数已可注入 stream 客户端')
