# 番茄作家后台全书正文抓取器
# 用法: python cdp_scrape_content.py
# 流程: 1) 列表 tab 切到《怎么是只蟑螂》抓章节列表(遍历所有分卷)
#       2) 预览 tab 逐章导航, 提取正文段落, 落盘到 style-corpus-online/
import json, urllib.request, time, sys, io, os, re
import websocket

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

BOOKS = [
    {
        'name': '冥渊幽舫',
        'lists': ['chapter_list_mingyuan_v0.json', 'chapter_list_mingyuan_v1.json'],
        'vols': ['v1', 'v2'],
    },
    {
        'name': '怎么是只蟑螂',
        'manage_url': 'https://fanqienovel.com/main/writer/chapter-manage/7427913609235139608&type=1',
        'lists': [],  # 运行时抓
        'vols': [],
    },
]
OUTROOT = 'style-corpus-online'

def connect(url_substr):
    tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list'))
    tab = next(t for t in tabs if t['type'] == 'page' and url_substr in t['url'])
    ws = websocket.create_connection(tab['webSocketDebuggerUrl'], suppress_origin=True)
    state = {'mid': 0}
    def call(method, params=None):
        state['mid'] += 1
        ws.send(json.dumps({'id': state['mid'], 'method': method, 'params': params or {}}))
        while True:
            m = json.loads(ws.recv())
            if m.get('id') == state['mid']:
                return m
    def ev(expr):
        r = call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        res = r['result']['result']
        if res.get('subtype') == 'error':
            raise RuntimeError(res.get('description'))
        return res.get('value')
    return call, ev

ROWS_JS = """(function(){
  return [...document.querySelectorAll('tr.arco-table-tr')].map(tr=>{
    const a = tr.querySelector('a[href*="/main/writer/preview/"]');
    if (!a) return null;
    const tds = [...tr.querySelectorAll('td')].map(td=>td.textContent.trim());
    return {title: a.textContent.trim(), href: a.getAttribute('href'),
            words: tds[2]||'', status: tds[4]||'', date: tds[5]||''};
  }).filter(Boolean);
})()"""

EXTRACT_JS = """(function(){
  let best=null, bestN=0;
  document.querySelectorAll('div,article,section').forEach(d=>{
    const ps = d.querySelectorAll(':scope > p');
    if (ps.length > bestN){ bestN = ps.length; best = d; }
  });
  const paras = best ? [...best.querySelectorAll(':scope > p')].map(p=>p.textContent.trim()).filter(Boolean) : [];
  return {paras, len: paras.join('').length};
})()"""

def sanitize(s):
    return re.sub(r'[\\/:*?"<>|&]', '_', s)[:60]

def scrape_current_volume_list(ev, tag):
    rows_all = []
    for page in range(1, 30):
        rows = ev(ROWS_JS)
        rows_all.extend(rows)
        has_next = ev("""(function(){
          const b = document.querySelector('.arco-pagination-item-next');
          if (!b || b.className.includes('disabled')) return false;
          b.click(); return true;
        })()""")
        if not has_next:
            break
        time.sleep(1.2)
    print(f'  [{tag}] {len(rows_all)} rows')
    return rows_all

def scrape_book_lists(call, ev, manage_url):
    """导航到书籍章节管理页, 遍历所有分卷抓列表. 返回 [(vol_tag, rows)]"""
    call('Page.enable')
    call('Page.navigate', {'url': manage_url})
    time.sleep(6)
    # 等表格出现
    for _ in range(15):
        n = ev("document.querySelectorAll('tr.arco-table-tr').length")
        if n: break
        time.sleep(1)
    result = []
    # 当前分卷
    vol_name = ev("""(function(){
      const e = document.querySelector('.serial-select .byte-select-view-value');
      return e ? e.textContent.trim() : 'v0';
    })()""")
    result.append((vol_name, scrape_current_volume_list(ev, vol_name)))
    # 其他分卷
    ev("""(function(){ const s=document.querySelector('.serial-select .byte-select-view'); if(s) s.click(); return 1; })()""")
    time.sleep(1)
    other_vols = ev("""(function(){
      return [...document.querySelectorAll('.byte-select-option')]
        .map(e=>e.textContent.trim()).filter(t=>t && !t.includes('""" + vol_name.replace("'", "") + """'));
    })()""")
    for vname in other_vols:
        ev("""(function(){
          const o=[...document.querySelectorAll('.byte-select-option')].find(e=>e.textContent.trim()===%s);
          if(o) o.click(); return 1;
        })()""" % json.dumps(vname))
        time.sleep(2.5)
        result.append((vname, scrape_current_volume_list(ev, vname)))
        # 重新打开下拉准备下一次
        ev("""(function(){ const s=document.querySelector('.serial-select .byte-select-view'); if(s) s.click(); return 1; })()""")
        time.sleep(1)
    # 关掉下拉
    ev("document.body.click()")
    return result

# ---------- 主流程 ----------
list_call, list_ev = connect('chapter-manage')
prev_call, prev_ev = connect('preview')
prev_call('Page.enable')

# 1) 抓《怎么是只蟑螂》列表
book = BOOKS[1]
print('scrape lists for', book['name'])
vol_lists = scrape_book_lists(list_call, list_ev, book['manage_url'])
for i, (vname, rows) in enumerate(vol_lists):
    fn = f'chapter_list_zhanglang_v{i}.json'
    with open(fn, 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    book['lists'].append(fn)
    book['vols'].append(f'v{i+1}-' + sanitize(vname))
print('蟑螂 volumes:', book['vols'])

# 冥渊幽舫的 vol tag 细化
BOOKS[0]['vols'] = ['v1-回归的幽灵', 'v2-乘风破浪']

# 2) 逐章抓正文
for book in BOOKS:
    outdir = os.path.join(OUTROOT, book['name'])
    os.makedirs(outdir, exist_ok=True)
    index_lines = []
    total_chars = 0
    for list_fn, vtag in zip(book['lists'], book['vols']):
        with open(list_fn, encoding='utf-8') as f:
            rows = json.load(f)
        # 章节号排序(完结总结之类排最后)
        def key(r):
            m = re.search(r'第(\d+)章', r['title'])
            return (0, int(m.group(1))) if m else (1, 0)
        rows.sort(key=key)
        for r in rows:
            m = re.search(r'第(\d+)', r['title'])
            num = int(m.group(1)) if m else 0
            url = 'https://fanqienovel.com' + r['href'].replace('&amp;', '&')
            fn = f'{vtag}-ch-{num:03d}_{sanitize(r["title"])}.txt' if num else f'{vtag}-extra_{sanitize(r["title"])}.txt'
            path = os.path.join(outdir, fn)
            if os.path.exists(path) and os.path.getsize(path) > 500:
                total_chars += os.path.getsize(path)
                continue
            ok = False
            for attempt in range(3):
                try:
                    prev_call('Page.navigate', {'url': url})
                    time.sleep(2.2)
                    for _ in range(10):
                        data = prev_ev(EXTRACT_JS)
                        if data['len'] > 200: break
                        time.sleep(1)
                    if data['len'] < 200:
                        raise RuntimeError('too short')
                    text = '\n'.join(data['paras'])
                    with open(path, 'w', encoding='utf-8') as f:
                        f.write(text)
                    total_chars += data['len']
                    index_lines.append(f"{fn}\t{r['title']}\t{r['words']}字\t{r['status']}\t{r['date']}\t抓取{data['len']}字")
                    print(f"  OK {fn} ({data['len']}字)")
                    ok = True
                    break
                except Exception as e:
                    print(f'  RETRY{attempt+1} {url} {e}')
                    time.sleep(3)
            if not ok:
                index_lines.append(f"FAIL\t{r['title']}\t{url}")
                print('  FAIL', r['title'])
    with open(os.path.join(outdir, '_index.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(index_lines))
    print(f"== {book['name']} done, total ~{total_chars} chars ==")

print('ALL DONE')
