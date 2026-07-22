# 抓番茄作家后台章节列表（DOM 分页），输出 UTF-8 JSON
import json, urllib.request, time, sys, io
import websocket

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list'))
tab = next(t for t in tabs if t['type'] == 'page' and 'chapter-manage' in t['url'])
print('TAB:', tab['url'])
ws = websocket.create_connection(tab['webSocketDebuggerUrl'], suppress_origin=True)
mid = 0

def call(method, params=None):
    global mid
    mid += 1
    ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
    while True:
        m = json.loads(ws.recv())
        if m.get('id') == mid:
            return m

def ev(expr):
    r = call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
    res = r['result']['result']
    if res.get('subtype') == 'error':
        raise RuntimeError(res.get('description'))
    return res.get('value')

ROWS_JS = """(function(){
  return [...document.querySelectorAll('tr.arco-table-tr')].map(tr=>{
    const a = tr.querySelector('a[href*="/main/writer/preview/"]');
    if (!a) return null;
    const tds = [...tr.querySelectorAll('td')].map(td=>td.textContent.trim());
    return {title: a.textContent.trim(), href: a.getAttribute('href'),
            words: tds[2]||'', status: tds[4]||'', date: tds[5]||''};
  }).filter(Boolean);
})()"""

all_rows = []
for page in range(1, 25):
    rows = ev(ROWS_JS)
    print(f'page {page}: {len(rows)} rows, first={rows[0]["title"] if rows else "-"}')
    all_rows.extend(rows)
    has_next = ev("""(function(){
      const b = document.querySelector('.arco-pagination-item-next');
      if (!b || b.className.includes('disabled')) return false;
      b.click(); return true;
    })()""")
    if not has_next:
        break
    time.sleep(1.5)

out = sys.argv[1] if len(sys.argv) > 1 else 'chapter_list_mingyuan.json'
with open(out, 'w', encoding='utf-8') as f:
    json.dump(all_rows, f, ensure_ascii=False, indent=1)
print('TOTAL', len(all_rows), '->', out)
