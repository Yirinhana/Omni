# 文风指纹提取：对整本书语料做定量分析（句长/段长/对白/语气词/高频口语/章首章尾模式）。
# 用法：python style_profile.py <语料目录>
import re
import sys
from pathlib import Path
from collections import Counter

CORPUS = Path(sys.argv[1] if len(sys.argv) > 1 else 'E:/Omni-Factory-UI/scratchpad/style-corpus-online/冥渊幽舫')

def split_sentences(text):
    return [s.strip() for s in re.split(r'[。！？!?\n]+', text) if s.strip()]

def pct(nums, p):
    nums = sorted(nums)
    return nums[int(len(nums) * p)] if nums else 0

def main():
    files = sorted(CORPUS.glob('*ch-*.txt'))
    total_chars = 0
    sent_lens, para_lens = [], []
    dialog_chars, narr_chars = 0, 0
    dialog_paras, narr_paras = 0, 0
    punct = Counter()
    endings = Counter()
    openings = Counter()
    short_sent = long_sent = 0
    for f in files:
        t = f.read_text(encoding='utf-8', errors='ignore')
        total_chars += len(t)
        paras = [p.strip() for p in t.split('\n') if p.strip()]
        for p in paras:
            para_lens.append(len(p))
            if re.match(r'^[“「『]', p):
                dialog_paras += 1
                dialog_chars += len(p)
            else:
                narr_paras += 1
                narr_chars += len(p)
        for s in split_sentences(t):
            sent_lens.append(len(s))
            if len(s) <= 15:
                short_sent += 1
            elif len(s) > 40:
                long_sent += 1
            last = s[-1] if s else ''
            punct[last] += 1
        # 章首第一句 / 章末最后一句类型
        if paras:
            openings[('对话' if re.match(r'^[“「『]', paras[0]) else '叙述')] += 1
            last_p = paras[-1]
            endings[('对话' if re.match(r'^[“「『]', last_p) else '悬念叙述' if re.search(r'[。…]$', last_p) else '动作')] += 1
    n_sent = len(sent_lens)
    print(f'语料：{len(files)} 章，共 {total_chars} 字')
    print(f'\n【句长】中位数 {pct(sent_lens, 0.5)} 字 | 均值 {sum(sent_lens)/n_sent:.1f} | ≤15字短句 {short_sent/n_sent*100:.0f}% | >40字长句 {long_sent/n_sent*100:.0f}%')
    print(f'【段长】中位数 {pct(para_lens, 0.5)} 字 | ≤30字段 {len([x for x in para_lens if x<=30])/len(para_lens)*100:.0f}% | >100字段 {len([x for x in para_lens if x>100])/len(para_lens)*100:.1f}%')
    dp = dialog_paras + narr_paras
    print(f'【对白】对白段占比 {dialog_paras/dp*100:.0f}% | 对白字数占比 {dialog_chars/(dialog_chars+narr_chars)*100:.0f}%')
    print(f'【句末标点】{dict(punct.most_common(6))}')
    print(f'【章首】{dict(openings)}')
    print(f'【章末】{dict(endings)}')

if __name__ == '__main__':
    main()
