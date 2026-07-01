import { describe, it, expect } from 'vitest'
import { diffProseByParagraph, diffByLine, summarizeDiff } from './diff'

describe('diffProseByParagraph', () => {
  it('marks identical text as fully unchanged', () => {
    const text = '第一段。\n\n第二段。'
    const chunks = diffProseByParagraph(text, text)
    expect(chunks).toEqual([
      { kind: 'unchanged', text: '第一段。' },
      { kind: 'unchanged', text: '第二段。' }
    ])
  })

  it('detects a single paragraph replacement', () => {
    const oldText = '开头段。\n\n中间段。\n\n结尾段。'
    const newText = '开头段。\n\n改后的中间段。\n\n结尾段。'
    const chunks = diffProseByParagraph(oldText, newText)
    // 顺序（LCS 回溯是稳定的）：保留开头，删除旧中间，加入新中间，保留结尾
    expect(chunks).toEqual([
      { kind: 'unchanged', text: '开头段。' },
      { kind: 'removed', text: '中间段。' },
      { kind: 'added', text: '改后的中间段。' },
      { kind: 'unchanged', text: '结尾段。' }
    ])
  })

  it('detects paragraph insertion at end', () => {
    const oldText = '一。\n\n二。'
    const newText = '一。\n\n二。\n\n新加三。'
    const chunks = diffProseByParagraph(oldText, newText)
    expect(chunks).toEqual([
      { kind: 'unchanged', text: '一。' },
      { kind: 'unchanged', text: '二。' },
      { kind: 'added', text: '新加三。' }
    ])
  })

  it('handles removal at start', () => {
    const chunks = diffProseByParagraph('删掉。\n\n留下。', '留下。')
    expect(chunks).toEqual([
      { kind: 'removed', text: '删掉。' },
      { kind: 'unchanged', text: '留下。' }
    ])
  })

  it('handles empty old text (full addition)', () => {
    const chunks = diffProseByParagraph('', '全新一。\n\n全新二。')
    expect(chunks).toEqual([
      { kind: 'added', text: '全新一。' },
      { kind: 'added', text: '全新二。' }
    ])
  })

  it('trims and drops empty paragraphs', () => {
    const chunks = diffProseByParagraph('  段一。  \n\n\n\n  段二。  ', '段一。\n\n段二。')
    expect(chunks.every(c => c.kind === 'unchanged')).toBe(true)
    expect(chunks).toHaveLength(2)
  })
})

describe('diffByLine', () => {
  it('preserves empty lines and line order', () => {
    const chunks = diffByLine('a\n\nb', 'a\n\nc')
    expect(chunks.map(c => c.kind + ':' + c.text)).toEqual([
      'unchanged:a',
      'unchanged:',
      'removed:b',
      'added:c'
    ])
  })
})

describe('summarizeDiff', () => {
  it('counts each kind', () => {
    const chunks = diffProseByParagraph('一。\n\n二。', '一。\n\n改后二。\n\n三。')
    const s = summarizeDiff(chunks)
    expect(s).toEqual({ unchanged: 1, removed: 1, added: 2 })
  })
})
