import { describe, it, expect } from 'vitest'
import { renderMdLite } from './mdLite'

describe('renderMdLite XSS 防护', () => {
  it('script 标签被转义，不含可执行标签', () => {
    const out = renderMdLite('<script>alert(1)</script>')
    expect(out).not.toContain('<script>')
    expect(out).not.toContain('</script>')
    expect(out).toContain('&lt;script&gt;')
  })

  it('img onerror 属性注入被转义', () => {
    const out = renderMdLite('<img src=x onerror=alert(1)>')
    expect(out).not.toMatch(/<img[^>]*onerror/i)
    expect(out).toContain('&lt;img')
    expect(out).toContain('&gt;')
  })

  it('markdown 语法内嵌的标签也被转义', () => {
    const out = renderMdLite('**<img src=x onerror=alert(1)>**')
    expect(out).not.toMatch(/<img/i)
    expect(out).toContain('<strong>')
    expect(out).toContain('&lt;img')
  })

  it('引号被转义，防止属性逃逸', () => {
    const out = renderMdLite(`"><script>alert(1)</script>`)
    expect(out).not.toContain('<script>')
    expect(out).toContain('&quot;')
  })
})

describe('renderMdLite 基本 markdown', () => {
  it('粗体', () => {
    expect(renderMdLite('**粗体**')).toBe('<p><strong>粗体</strong></p>')
  })

  it('斜体', () => {
    expect(renderMdLite('*斜体*')).toBe('<p><em>斜体</em></p>')
  })

  it('标题降级为 h4/h5/h6', () => {
    expect(renderMdLite('# 一级')).toBe('<h4>一级</h4>')
    expect(renderMdLite('## 二级')).toBe('<h5>二级</h5>')
    expect(renderMdLite('### 三级')).toBe('<h6>三级</h6>')
  })

  it('无序列表', () => {
    expect(renderMdLite('- 一\n- 二')).toBe('<ul><li>一</li><li>二</li></ul>')
  })

  it('有序列表', () => {
    expect(renderMdLite('1. 一\n2. 二')).toBe('<ol><li>一</li><li>二</li></ol>')
  })

  it('行内代码', () => {
    expect(renderMdLite('用 `const x = 1` 试试')).toBe('<p>用 <code>const x = 1</code> 试试</p>')
  })

  it('围栏代码块', () => {
    expect(renderMdLite('```\nconst x = 1\nconsole.log(x)\n```')).toBe('<pre><code>const x = 1\nconsole.log(x)</code></pre>')
  })

  it('分隔线', () => {
    expect(renderMdLite('上\n\n---\n\n下')).toBe('<p>上</p><hr><p>下</p>')
  })

  it('双换行分段', () => {
    expect(renderMdLite('第一段\n\n第二段')).toBe('<p>第一段</p><p>第二段</p>')
  })

  it('单换行转 br（同段内）', () => {
    expect(renderMdLite('第一行\n第二行')).toBe('<p>第一行<br>第二行</p>')
  })

  it('不支持链接语法，字面保留（转义后）', () => {
    const out = renderMdLite('[点击](http://evil.com)')
    expect(out).toBe('<p>[点击](http://evil.com)</p>')
  })

  it('空字符串返回空', () => {
    expect(renderMdLite('')).toBe('')
  })

  it('围栏代码块内容不做粗体/斜体处理', () => {
    const out = renderMdLite('```\n**not bold**\n```')
    expect(out).toBe('<pre><code>**not bold**</code></pre>')
  })
})

describe('renderMdLite 表格', () => {
  it('基本管道表格渲染为 table', () => {
    const src = '| 流派 | 特点 |\n| --- | --- |\n| 玄幻 | 大世界 |\n| 都市 | 接地气 |'
    expect(renderMdLite(src)).toBe(
      '<table><thead><tr><th>流派</th><th>特点</th></tr></thead>' +
      '<tbody><tr><td>玄幻</td><td>大世界</td></tr><tr><td>都市</td><td>接地气</td></tr></tbody></table>'
    )
  })

  it('单元格内行内格式生效（粗体）', () => {
    const src = '| 名 | 值 |\n| --- | --- |\n| **主角** | 莱娜 |'
    expect(renderMdLite(src)).toBe(
      '<table><thead><tr><th>名</th><th>值</th></tr></thead>' +
      '<tbody><tr><td><strong>主角</strong></td><td>莱娜</td></tr></tbody></table>'
    )
  })

  it('单元格内容被转义（XSS 安全）', () => {
    const src = '| a |\n| --- |\n| <img src=x onerror=alert(1)> |'
    const out = renderMdLite(src)
    expect(out).not.toMatch(/<img/i)
    expect(out).toContain('&lt;img')
    expect(out).toContain('<td>')
  })

  it('表格前的段落不吞掉表头行', () => {
    const src = '给你一张表：\n| a | b |\n| --- | --- |\n| 1 | 2 |'
    const out = renderMdLite(src)
    expect(out).toContain('<p>给你一张表：</p>')
    expect(out).toContain('<table>')
    expect(out).toContain('<td>1</td>')
  })

  it('没有分隔行时不当表格，按普通段落处理', () => {
    const src = '| 这不是表格 |'
    expect(renderMdLite(src)).toBe('<p>| 这不是表格 |</p>')
  })
})
