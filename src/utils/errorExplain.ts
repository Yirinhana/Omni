// 把管线技术错误翻译成普通用户看得懂的人话 + 针对性的自愈选择。

export interface ErrorExplain {
  summary: string
  options: Array<{ label: string; send: string }>
}

export function explainPipelineError(lastError: string): ErrorExplain {
  const e = lastError || ''
  if (/余额|insufficient|balance|402|quota|欠费|账户/i.test(e)) {
    return {
      summary: 'API 余额不足了，管线已安全停下（进度都在，一个字不丢）。充值后就能接着写。',
      options: [{ label: '充好了，继续', send: '继续写' }]
    }
  }
  if (/canon|设定|圣经|worldbuilder|译官|派生|cards/i.test(e)) {
    return {
      summary: '这本卡在"设定生成"这一步——多半是设定太复杂、或模型这一轮没配合。不是公子的问题，重来一次通常就好。',
      options: [
        { label: '重新定设定', send: '我们把设定重新理一遍' },
        { label: '直接重试', send: '继续写' }
      ]
    }
  }
  if (/网络|timeout|超时|ECONN|EPIPE|abort|中断|连接|truncated/i.test(e)) {
    return {
      summary: '刚才网络/连接出了点岔子，跟公子写的内容无关。重试一下多半就过去了。',
      options: [{ label: '重试续跑', send: '继续写' }]
    }
  }
  return {
    summary: `管线中途停了：${(e || '未知原因').slice(0, 80)}。多数情况重试就能续上；反复不行，公子把现象告诉小女子，我们换个法子。`,
    options: [{ label: '重试续跑', send: '继续写' }]
  }
}
