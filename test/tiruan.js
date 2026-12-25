// Server AI tiruan untuk pengujian. Merekam semua yang dikirim aplikasi, lalu menjawab sesuai naskah.
import http from 'node:http';
export function buatTiruan() {
  const diterima = []; const naskah = [];
  const srv = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    if (req.url.endsWith('/models')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ data: [{ id: 'model-a' }, { id: 'model-b' }] })); }
    const isi = b ? JSON.parse(b) : {};
    const anthropic = req.url.includes('/messages');
    if (req.url.includes('count_tokens')) { res.setHeader('content-type', 'application/json'); return res.end('{"input_tokens":10}'); }
    if (!anthropic && !req.url.includes('/chat/completions')) { res.statusCode = 404; return res.end('{}'); }
    diterima.push({ url: req.url, kepala: req.headers, isi, mentah: b });
    const n = naskah.shift() || { teks: 'oke' };
    if (n.status) { res.statusCode = n.status; res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ error: { message: n.pesan } })); }
    res.setHeader('content-type', 'text/event-stream');
    if (anthropic) {
      const e = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
      e('message_start', { message: { id: 'm1', type: 'message', role: 'assistant', model: isi.model, content: [], stop_reason: null, usage: { input_tokens: 5, output_tokens: 1 } } });
      if (n.alat) {
        e('content_block_start', { index: 0, content_block: { type: 'tool_use', id: `t${Date.now()}`, name: `mcp__data__${n.alat}`, input: {} } });
        e('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(n.arg) } });
      } else {
        e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
        for (const t of n.teks.match(/.{1,8}/gs)) e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } });
      }
      e('content_block_stop', { index: 0 });
      e('message_delta', { delta: { stop_reason: n.alat ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } });
      e('message_stop', {}); return res.end();
    }
    const k = (delta) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
    if (n.alat) {
      const a = JSON.stringify(n.arg);
      k({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: n.alat, arguments: a.slice(0, 5) }, extra_content: { google: { thought_signature: 'TTD' } } }] });
      k({ tool_calls: [{ index: 0, function: { arguments: a.slice(5) } }] });
    } else for (const t of n.teks.match(/.{1,8}/gs)) { k({ content: t }); if (n.jeda) await new Promise((o) => { setTimeout(o, n.jeda); }); }
    res.end('data: [DONE]\n\n');
  });
  return new Promise((ok) => { srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, diterima, naskah, tutup: () => { srv.closeAllConnections(); srv.close(); } })); });
}
