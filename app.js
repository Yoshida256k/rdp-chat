'use strict';

const $ = (id) => document.getElementById(id);
const input = $('input');
const output = $('output');
const stats = $('stats');
const toast = $('toast');
const customJoiner = $('customJoiner');

const OPTION_IDS = ['trim', 'dropEmpty', 'continuation', 'dropComments', 'autoCopy'];
const JOINERS = { space: ' ', semicolon: '; ', and: ' && ', none: '' };
const STORAGE_KEY = 'nolinebreak-settings';

function getJoiner() {
  const mode = document.querySelector('input[name="joiner"]:checked').value;
  return mode === 'custom' ? customJoiner.value : JOINERS[mode];
}

/**
 * 複数行テキストを1行に変換する。
 * - 行末が "\" の行（行継続）は、次の行とスペースでつなぐ
 * - それ以外の行は選択されたつなぎ文字で連結する
 */
function flatten(text, opt) {
  let lines = text.replace(/\r\n?/g, '\n').split('\n');

  if (opt.trim) lines = lines.map((l) => l.trim());
  if (opt.dropComments) lines = lines.filter((l) => !/^\s*#/.test(l));

  // 行継続 "\" の処理: 継続行をひとかたまりにまとめる
  const groups = [];
  let buf = null;
  for (const line of lines) {
    let l = line;
    let continues = false;
    if (opt.continuation && /\\\s*$/.test(l) && !/\\\\\s*$/.test(l)) {
      l = l.replace(/\s*\\\s*$/, '');
      continues = true;
    }
    if (buf === null) buf = l;
    else buf = l === '' ? buf : (buf === '' ? l : buf + ' ' + l);
    if (!continues) { groups.push(buf); buf = null; }
  }
  if (buf !== null) groups.push(buf);

  let parts = groups;
  if (opt.dropEmpty) parts = parts.filter((l) => l.trim() !== '');

  // 1行にすると "#" 以降が全部コメント扱いになるので、最後の行以外にあれば警告
  const hasComment = parts.slice(0, -1).some((l) => /(^|\s)#/.test(l));
  return { text: parts.join(opt.joiner), hasComment };
}

function readOptions() {
  const o = { joiner: getJoiner() };
  for (const id of OPTION_IDS) o[id] = $(id).checked;
  return o;
}

function update() {
  const opt = readOptions();
  const { text: result, hasComment } = flatten(input.value, opt);
  output.value = result;
  const warn = $('warn');
  warn.hidden = !hasComment;
  warn.textContent = hasComment
    ? '⚠ 途中の行に # コメントが含まれています。1行にすると # 以降のコマンドがすべてコメント扱いになり実行されません。'
    : '';
  const lineCount = input.value === '' ? 0 : input.value.replace(/\r\n?/g, '\n').split('\n').length;
  stats.textContent = input.value ? `${lineCount}行 → 1行 / ${result.length}文字` : '';
  saveSettings();
  return result;
}

let toastTimer;
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1600);
}

async function copyOutput(silent = false) {
  const text = output.value;
  if (!text) { if (!silent) showToast('コピーする内容がありません'); return; }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // フォールバック（非HTTPS環境など）
    output.focus();
    output.select();
    document.execCommand('copy');
    output.setSelectionRange(0, 0);
  }
  showToast('1行にしてコピーしました');
}

function saveSettings() {
  const s = {
    joiner: document.querySelector('input[name="joiner"]:checked').value,
    custom: customJoiner.value,
  };
  for (const id of OPTION_IDS) s[id] = $(id).checked;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

function loadSettings() {
  let s;
  try { s = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { s = null; }
  if (!s) return;
  const radio = document.querySelector(`input[name="joiner"][value="${s.joiner}"]`);
  if (radio) radio.checked = true;
  if (typeof s.custom === 'string') customJoiner.value = s.custom;
  for (const id of OPTION_IDS) if (typeof s[id] === 'boolean') $(id).checked = s[id];
}

// --- イベント ---
let copyTimer;
function updateAndAutoCopy() {
  update();
  if ($('autoCopy').checked && input.value) {
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => copyOutput(true), 300);
  }
}
input.addEventListener('input', updateAndAutoCopy);

document.querySelectorAll('.options input').forEach((el) => {
  el.addEventListener('change', updateAndAutoCopy);
  el.addEventListener('input', updateAndAutoCopy);
});
customJoiner.addEventListener('focus', () => {
  document.querySelector('input[name="joiner"][value="custom"]').checked = true;
  update();
});

$('copy').addEventListener('click', () => copyOutput());
$('clear').addEventListener('click', () => { input.value = ''; update(); input.focus(); });
$('paste').addEventListener('click', async () => {
  try {
    input.value = await navigator.clipboard.readText();
    update();
    await copyOutput();
  } catch {
    showToast('クリップボードを読めません。Ctrl+V で貼り付けてください');
    input.focus();
  }
});

// Ctrl+Enter / Cmd+Enter でコピー
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); copyOutput(); }
});

loadSettings();
update();
input.focus();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
