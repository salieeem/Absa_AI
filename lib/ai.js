// Menghubungi AI. Dua jalur:
//  - Claude (langganan atau API key) lewat Claude Agent SDK resmi
//  - Penyedia lain lewat format OpenAI (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Ollama, dll.)
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { DIR_KERJA } from './simpan.js';

const MAKS_PUTARAN = 15;

function lingkungan(koneksi) {
  // Bersihkan semua pengaturan Claude/Anthropic dari komputer, supaya langganan tidak diam-diam
  // tertukar dengan API key (atau sebaliknya). Yang dipertahankan hanya kredensial langganan resmi.
  const BOLEH = new Set(['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k) || BOLEH.has(k)));
  delete env.TUNNEL_TOKEN; // token Cloudflare tidak ada urusannya dengan AI
  if (koneksi.jenis === 'claude-api') {
    delete env.CLAUDE_CODE_OAUTH_TOKEN;
    env.ANTHROPIC_API_KEY = koneksi.kunci;
  }
  env.ENABLE_CLAUDEAI_MCP_SERVERS = 'false'; // konektor akun claude.ai tidak ikut terbawa
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
  env.ENABLE_TOOL_SEARCH = 'false';
  if (process.env.ABSA_UJI_URL) env.ANTHROPIC_BASE_URL = process.env.ABSA_UJI_URL; // hanya untuk pengujian
  env.MCP_TOOL_TIMEOUT = String(15 * 60 * 1000); // beri waktu untuk kartu izin
  env.CLAUDE_AGENT_SDK_CLIENT_APP = 'absa-ai/1.0.0';
  return env;
}

const GALAT_CLAUDE = {
  authentication_failed: 'Claude belum masuk atau sesinya habis. Di komputer yang menjalankan aplikasi ini, buka MASUK-CLAUDE.bat (atau perbarui API key di Koneksi AI).',
  oauth_org_not_allowed: 'Akun Claude ini tidak diizinkan oleh organisasinya.',
  billing_error: 'Ada masalah tagihan atau kredit di akun Claude.',
  rate_limit: 'Batas pemakaian Claude sudah tercapai. Coba lagi nanti atau pilih AI lain.',
  overloaded: 'Server Claude sedang penuh. Coba lagi sebentar lagi.',
  model_not_found: 'Model ini tidak tersedia di akun Claude Anda. Pilih model lain.',
};

function zodDari(a) {
  return Object.fromEntries(Object.entries(a.param).map(([n, p]) => {
    let t = p.type === 'integer' ? z.number().int() : z.string();
    t = t.describe(p.description);
    return [n, a.wajib.includes(n) ? t : t.optional()];
  }));
}

export function opsiClaude({ koneksi, model, sesi, kendali }) {
  const alat = sesi.alat.map((a) => tool(a.nama, a.ket, zodDari(a), async (arg) => {
    const h = await sesi.panggil(a.nama, arg);
    return { content: [{ type: 'text', text: h.teks }], isError: !!h.galat };
  }, { alwaysLoad: true }));
  const nama = new Set(sesi.alat.map((a) => `mcp__data__${a.nama}`));
  return {
    model,
    abortController: kendali,
    cwd: DIR_KERJA,
    env: lingkungan(koneksi),
    systemPrompt: sesi.instruksi(),
    tools: [], // semua alat bawaan (baca file, terminal, dll.) dimatikan
    settingSources: [], // jangan muat pengaturan, CLAUDE.md, atau hook dari komputer
    strictMcpConfig: true,
    persistSession: false,
    title: 'chat', // supaya tidak ada permintaan tambahan untuk membuat judul
    mcpServers: alat.length ? { data: createSdkMcpServer({ name: 'data', version: '1.0.0', tools: alat }) } : {},
    canUseTool: async (n, input) => (nama.has(n) ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'Tidak diizinkan.' }),
    includePartialMessages: true,
    maxTurns: MAKS_PUTARAN,
  };
}

function gabungRiwayat(riwayat) {
  const akhir = riwayat.at(-1).content;
  if (riwayat.length === 1) return akhir;
  const lama = riwayat.slice(0, -1).map((p) => `<${p.role === 'user' ? 'pengguna' : 'anda'}>\n${p.content}\n</${p.role === 'user' ? 'pengguna' : 'anda'}>`).join('\n');
  return `<percakapan_sebelumnya>\n${lama}\n</percakapan_sebelumnya>\n\nPesan terbaru dari pengguna:\n${akhir}`;
}

async function* jawabClaude({ koneksi, model, riwayat, sesi, kendali }) {
  let stderr = '';
  const opsi = opsiClaude({ koneksi, model, sesi, kendali });
  opsi.stderr = (d) => { stderr = (stderr + d).slice(-2000); };
  let ada = false; let galat = null;
  try {
    for await (const m of query({ prompt: gabungRiwayat(riwayat), options: opsi })) {
      if (m.type === 'stream_event' && !m.parent_tool_use_id) {
        const e = m.event;
        if (e.type === 'content_block_start' && e.content_block.type === 'text' && ada) yield '\n\n';
        if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { ada = true; yield e.delta.text; }
      } else if (m.type === 'assistant' && m.error) {
        galat = GALAT_CLAUDE[m.error] || m.message?.content?.map((c) => c.text).filter(Boolean).join(' ') || m.error;
      } else if (m.type === 'result' && (m.is_error || m.subtype !== 'success') && !galat) {
        galat = m.subtype === 'error_max_turns' ? 'AI terlalu lama membuka data. Persempit pertanyaannya.' : (m.errors?.join(' ') || m.result || 'Claude berhenti karena kesalahan.');
      }
    }
  } catch (e) {
    if (kendali.signal.aborted) return;
    galat ||= `Claude tidak bisa dijalankan. ${e.message}`;
    if (stderr) console.error('[claude]', stderr.trim());
  }
  if (galat && !kendali.signal.aborted) throw new Error(galat);
}

const alamat = (koneksi, jalur) => `${koneksi.baseUrl.replace(/\/+$/, '')}${jalur}`;
const kepala = (k) => ({ 'content-type': 'application/json', ...(k.kunci ? { authorization: `Bearer ${k.kunci}` } : {}) });

async function galatHttp(r, koneksi) {
  const mentah = (await r.text().catch(() => '')).slice(0, 2000);
  let pesan = mentah;
  try { const j = JSON.parse(mentah); pesan = (Array.isArray(j) ? j[0] : j)?.error?.message || mentah; } catch { /* bukan JSON */ }
  if (koneksi.kunci) pesan = String(pesan).replaceAll(koneksi.kunci, '***');
  const awal = { 401: 'API key ditolak.', 403: 'Akses ditolak.', 404: 'Model atau alamat tidak ditemukan.', 429: 'Batas pemakaian atau kuota tercapai.', 402: 'Saldo tidak cukup.' }[r.status] || `Penyedia AI menjawab dengan kesalahan ${r.status}.`;
  const e = new Error(`${koneksi.nama}: ${awal} ${String(pesan).slice(0, 300)}`.trim());
  e.status = r.status; e.mentah = mentah;
  return e;
}

async function minta(url, opsi, koneksi) {
  try { return await fetch(url, opsi); } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error(`${koneksi.nama}: tidak bisa dihubungi di ${koneksi.baseUrl}. Periksa alamat dan internet.`);
  }
}

async function* barisSse(body) {
  const dec = new TextDecoder(); let sisa = '';
  for await (const potong of body) {
    sisa += dec.decode(potong, { stream: true });
    let i;
    while ((i = sisa.indexOf('\n')) >= 0) {
      const b = sisa.slice(0, i).trim(); sisa = sisa.slice(i + 1);
      if (b.startsWith('data:')) yield b.slice(5).trim();
    }
  }
  if (sisa.trim().startsWith('data:')) yield sisa.trim().slice(5).trim();
}

async function* jawabOpenai({ koneksi, model, riwayat, sesi, kendali, kabar }) {
  const pesan = [{ role: 'system', content: sesi.instruksi() }, ...riwayat];
  let alat = sesi.alat.map((a) => ({
    type: 'function',
    function: { name: a.nama, description: a.ket, parameters: { type: 'object', properties: a.param, required: a.wajib } },
  }));
  let ada = false;
  for (let n = 0; n < MAKS_PUTARAN; n++) {
    const kirim = () => minta(alamat(koneksi, '/chat/completions'), {
      method: 'POST', headers: kepala(koneksi), signal: kendali.signal,
      body: JSON.stringify({ model, messages: pesan, stream: true, ...(alat.length ? { tools: alat } : {}) }),
    }, koneksi);
    let r = await kirim();
    if (!r.ok) {
      const e = await galatHttp(r, koneksi);
      if (alat.length && n === 0 && [400, 404, 422].includes(e.status) && /tool|function/i.test(e.mentah)) {
        alat = [];
        pesan[0].content += '\n\nPenting: model ini tidak bisa membuka data pengguna. Kalau pertanyaan memerlukannya, sarankan memilih model lain.';
        kabar('catatan', 'Model ini tidak mendukung pembukaan data, jadi dijawab tanpa data Anda.');
        r = await kirim();
        if (!r.ok) throw await galatHttp(r, koneksi);
      } else throw e;
    }
    let teks = ''; let pikir = ''; const panggilan = []; let baru = true;
    for await (const d of barisSse(r.body)) {
      if (d === '[DONE]') break;
      let j; try { j = JSON.parse(d); } catch { continue; }
      if (j.error) throw new Error(`${koneksi.nama}: ${j.error.message || 'terjadi kesalahan'}`);
      const delta = j.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.reasoning_content === 'string') pikir += delta.reasoning_content;
      if (delta.content) {
        if (baru && ada) yield '\n\n';
        baru = false; ada = true; teks += delta.content; yield delta.content;
      }
      for (const c of delta.tool_calls || []) {
        // Sebagian penyedia mengirim tiap panggilan utuh tanpa nomor urut.
        const i = c.index ?? (c.id ? panggilan.length : Math.max(0, panggilan.length - 1));
        const p = (panggilan[i] ||= { type: 'function', function: { name: '', arguments: '' } });
        const { index, function: f, ...lain } = c;
        for (const [k, v] of Object.entries(lain)) if (v != null) p[k] = v; // termasuk extra_content (tanda tangan Gemini)
        if (f?.name) p.function.name = f.name;
        if (f?.arguments) p.function.arguments += f.arguments;
      }
    }
    const daftar = panggilan.filter(Boolean);
    if (!daftar.length) return;
    daftar.forEach((p, i) => { p.id ||= `panggil_${n}_${i}`; });
    pesan.push({ role: 'assistant', content: teks || null, ...(pikir ? { reasoning_content: pikir } : {}), tool_calls: daftar });
    for (const p of daftar) {
      let arg = {}; let h;
      try { arg = JSON.parse(p.function.arguments || '{}'); } catch { h = { teks: 'Argumen bukan JSON yang sah.' }; }
      h ||= await sesi.panggil(p.function.name, arg);
      if (kendali.signal.aborted) return;
      pesan.push({ role: 'tool', tool_call_id: p.id, content: h.teks });
    }
  }
  throw new Error('AI terlalu lama membuka data. Persempit pertanyaannya.');
}

export const jawab = (o) => (o.koneksi.jenis === 'openai' ? jawabOpenai(o) : jawabClaude(o));

export async function ambilModel(koneksi) {
  const r = await minta(alamat(koneksi, '/models'), { headers: kepala(koneksi), signal: AbortSignal.timeout(20000) }, koneksi);
  if (!r.ok) throw await galatHttp(r, koneksi);
  const j = await r.json();
  return (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean).sort();
}
