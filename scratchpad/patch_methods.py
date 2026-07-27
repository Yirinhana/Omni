import io

NL = chr(10)


def patch(path, pairs):
    s = io.open(path, encoding='utf-8', newline='').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:70])
        s = s.replace(old, new)
    io.open(path, 'w', encoding='utf-8', newline='').write(s)


# 1) styleExemplar：手法块改成可注入（保留常量作出厂兜底，spike 实验台仍用它）
patch('src/runtime/spike/styleExemplar.ts', [
    ("""export function buildStyleExemplarBlock(): string {
  return [
    '【文风范本：作者本人作品节选，只学写法不学内容】',
    STYLE_FINGERPRINT,
    STYLE_PATTERN_BLOCK,
    STYLE_METHOD_BLOCK,""",
     """/**
 * @param methodBlock 写法资产池渲染出的手法块（C-5）。不给则用出厂常量，
 *   保证 spike 实验台与旧调用方行为不变。
 */
export function buildStyleExemplarBlock(methodBlock?: string): string {
  return [
    '【文风范本：作者本人作品节选，只学写法不学内容】',
    STYLE_FINGERPRINT,
    STYLE_PATTERN_BLOCK,
    methodBlock && methodBlock.trim() ? methodBlock : STYLE_METHOD_BLOCK,"""),
])

# 2) useAutoNovel：读池 + 注入
patch('src/composables/useAutoNovel.ts', [
    ("import { createPersistGuard } from '@/utils/persistGuard'",
     "import { createPersistGuard } from '@/utils/persistGuard'" + NL
     + "import { WRITING_METHODS_FILE, parseWritingMethods, formatMethodsForPrompt, DEFAULT_WRITING_METHODS, type WritingMethod } from '@/utils/writingMethods'"),

    ("const persistGuard = createPersistGuard()",
     """const persistGuard = createPersistGuard()

/** 写法资产池（C-5）：进程内缓存，开书与每卷首章刷新一次即可，不必每章读盘。 */
let writingMethodsCache: WritingMethod[] = [...DEFAULT_WRITING_METHODS]

async function refreshWritingMethods(): Promise<void> {
  try {
    writingMethodsCache = parseWritingMethods(await readSharedFile(WRITING_METHODS_FILE))
  } catch {
    writingMethodsCache = [...DEFAULT_WRITING_METHODS]  // 没这文件就是出厂池
  }
}"""),

    ("buildStyleExemplarBlock() + String.fromCharCode(10, 10)",
     "buildStyleExemplarBlock(formatMethodsForPrompt(writingMethodsCache, getCurrentBookId())) + String.fromCharCode(10, 10)"),
])

print('ok')
