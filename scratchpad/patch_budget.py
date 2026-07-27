"""把全仓手写的输出预算魔数换成按模型解析的档位。"""
import io
import re

NL = chr(10)
p = 'src/composables/useAutoNovel.ts'
s = io.open(p, encoding='utf-8', newline='').read()

# 导入 + 角色→模型解析
old_imp = "import { createPersistGuard } from '@/utils/persistGuard'"
assert s.count(old_imp) == 1
s = s.replace(old_imp, old_imp + NL
              + "import { resolveOutputBudget, type BudgetTier } from '@/utils/modelOutputBudget'")

anchor = 'const persistGuard = createPersistGuard()'
assert s.count(anchor) == 1
s = s.replace(anchor, """/**
 * 按「角色当前配的模型」解析输出预算（modelOutputBudget.ts 查表）。
 * 取代此前散落全仓的手写魔数——v49/v50 连着两轮死在"推演吃光预算"，就是抠门抠出来的。
 */
function budgetFor(tier: BudgetTier, role: string): number {
  try {
    const model = useFactoryConfigStore().config?.roles?.[role as never] as { model?: string } | undefined
    return resolveOutputBudget(tier, model?.model)
  } catch {
    return resolveOutputBudget(tier)
  }
}

""" + anchor)

# 审计档：AUDIT_MAX_TOKENS 常量改成按角色解析
s = s.replace("const AUDIT_MAX_TOKENS = 8192", "const AUDIT_MAX_TOKENS = 8192  // 保留作兜底；实际调用改走 budgetFor('audit', role)")
s = s.replace("maxTokens: AUDIT_MAX_TOKENS", "maxTokens: budgetFor('audit', 'auditor')")

# 长文档：canon 两层 + 卷展开
s = s.replace("temperature: 0.7, maxTokens: 65536  // 核心层也会超 32K（v32 实测 14k 字截断连挂两次，thinking 计入额度）",
              "temperature: 0.7, maxTokens: budgetFor('longform', 'analyst')  // 核心层曾多次截断杀书，现按模型上限给足")
s = re.sub(r"maxTokens: 32768\n(\s*)\}, 600_000, 'auto-volume-expansion'\)",
           lambda m: "maxTokens: budgetFor('longform', 'chronicler')" + NL + m.group(1) + "}, 600_000, 'auto-volume-expansion')", s)

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('ok; 剩余魔数:')
for m in re.finditer(r'maxTokens: (\d+)', s):
    print('  ', m.group(1))
