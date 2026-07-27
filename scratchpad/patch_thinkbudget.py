"""统一压制"推演吃光输出预算"这一类死法。
v49 校雠官、v50 档案师都是同一种：<think> 写了一万多字，JSON 还没开始就到顶。
光加 maxTokens 治不了——得在 prompt 里直接压推演长度。"""
import io

NL = chr(10)

BRIEF = ('' + NL
         + '★ 输出纪律：**先出 JSON，推演从简**。你的分析过程不要写出来，'
         + '直接给结果——真机实测推演写到一万多字会把输出预算吃光，JSON 根本吐不出来，'
         + '整次调用作废。')


def patch(path, pairs):
    s = io.open(path, encoding='utf-8', newline='').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:70])
        s = s.replace(old, new)
    io.open(path, 'w', encoding='utf-8', newline='').write(s)


# 1) 档案师（v50 实测：15262 字推演，无 JSON）
s = io.open('src/prompts/agents/longform.ts', encoding='utf-8', newline='').read()
anchor = 'export function buildArchivistSystemPrompt(): string {'
assert s.count(anchor) == 1
start = s.index(anchor)
# 找到该函数结束的反引号 + 分号
end = s.index('`;', start) if '`;' in s[start:start + 4000] else s.index('`' + NL + '}', start)
s = s[:end] + BRIEF + s[end:]
io.open('src/prompts/agents/longform.ts', 'w', encoding='utf-8', newline='').write(s)

# 2) 终局条件核销员（2048 预算最紧，最容易被推演吃光）
patch('src/composables/useAutoNovel.ts', [
    ("system: '你是终局条件核销员。据本卷各章摘要，判断给定的终局条件清单里哪些在本卷新集齐（剧情上已兑现，不是「快要兑现」）。只许从给定清单逐字选，不许发明或改写。输出严格 JSON：{ \"newlyMet\": [\"条件原文...\"] }，没有就给空数组。',",
     "system: '你是终局条件核销员。据本卷各章摘要，判断给定的终局条件清单里哪些在本卷新集齐（剧情上已兑现，不是「快要兑现」）。只许从给定清单逐字选，不许发明或改写。输出严格 JSON：{ \"newlyMet\": [\"条件原文...\"] }，没有就给空数组。★ 先出 JSON，不要写推演过程——推演会吃光输出预算导致 JSON 吐不出来。',"),
    ("      temperature: 0.1, maxTokens: 2048" + NL + "    }, 120_000, 'auto-ending-audit')",
     "      temperature: 0.1, maxTokens: AUDIT_MAX_TOKENS" + NL + "    }, 120_000, 'auto-ending-audit')"),
])

print('ok')
