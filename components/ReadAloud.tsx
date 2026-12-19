'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Read-aloud for topic pages, using the browser's built-in speech engine (Web Speech API).
 * - "Listen" in the hero reads the whole topic; a play button on each section heading starts there.
 * - Selecting text shows a floating "Listen" button that reads only the selection.
 * - A player bar controls play/pause, previous/next sentence, speed and voice.
 * The sentence being read is highlighted with the CSS Custom Highlight API (or the whole block
 * as a fallback) and kept in view.
 */

interface Item { text: string; range: Range; block: Element; section: string }
interface Settings { rate: number; voiceURI: string | null }

const SETTINGS_KEY = 'sch-speech';
const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
// Not read aloud: code, diagram drawings and their controls, tab bars, buttons and the reader's own UI.
const SKIP = 'pre, svg, .diagram-controls, .depth-tabs, .dt-bar, .level, button, .ra-ui, script, style';
// Elements whose children are separate cells, read as "a, b, c." so the cells do not run together.
const ROWLIKE = 'tr, .cb-row, .incident-head';
const BLOCKISH = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'H1', 'H2', 'H3', 'H4', 'FIGURE', 'PRE', 'SECTION', 'ASIDE', 'BLOCKQUOTE', 'HEADER', 'FIGCAPTION']);

function loadSettings(): Settings {
  try {
    return { rate: 1, voiceURI: null, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { rate: 1, voiceURI: null };
  }
}

/** Text nodes of an element in document order, leaving out skipped parts. */
function textNodes(root: Node, within?: Range): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.parentElement?.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      if (within && !within.intersectsNode(n)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

// Chrome stops speaking utterances longer than about 15 seconds, so long sentences are cut into parts.
const MAX_CHARS = 200;

/** [start, end) offsets of the sentences in [text]: Intl.Segmenter where available, else a simple rule. */
function sentenceSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('en', { granularity: 'sentence' });
    for (const s of seg.segment(text)) spans.push([s.index, s.index + s.segment.length]);
  } else {
    // A sentence ends at . ! or ? (plus closing quotes or brackets) followed by whitespace.
    const re = /[.!?]+["')\]]*(?=\s)/g;
    let last = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) { spans.push([last, m.index + m[0].length]); last = m.index + m[0].length; }
    if (last < text.length) spans.push([last, text.length]);
  }
  // Cut long sentences after "; ", ": " or ", " so each part stays under MAX_CHARS.
  const out: [number, number][] = [];
  for (let [a, b] of spans) {
    while (b - a > MAX_CHARS) {
      const part = text.slice(a, a + MAX_CHARS);
      const cut = Math.max(part.lastIndexOf('; '), part.lastIndexOf(': '), part.lastIndexOf(', '));
      if (cut < 40) break;
      out.push([a, a + cut + 1]);
      a = a + cut + 1;
    }
    out.push([a, b]);
  }
  // Attach fragments too short to read on their own ("Never one.") to the next part.
  const merged: [number, number][] = [];
  for (let i = 0; i < out.length; i++) {
    const [a, b] = out[i];
    if (text.slice(a, b).replace(/\W/g, '').length < 8 && i + 1 < out.length) { out[i + 1] = [a, out[i + 1][1]]; continue; }
    merged.push([a, b]);
  }
  return merged;
}

/** Splits the text of [nodes] (optionally clipped to a range) into sentence items with DOM ranges. */
function sentencesOf(nodes: Text[], block: Element, section: string, clip?: Range): Item[] {
  // Concatenate text, remembering where each character came from.
  const map: { node: Text; offset: number }[] = [];
  let full = '';
  for (const node of nodes) {
    const start = clip && node === clip.startContainer ? clip.startOffset : 0;
    const end = clip && node === clip.endContainer ? clip.endOffset : node.data.length;
    for (let i = start; i < end; i++) { full += node.data[i]; map.push({ node, offset: i }); }
  }
  const items: Item[] = [];
  for (const [segStart, segEnd] of sentenceSpans(full)) {
    let a = segStart; while (a < segEnd && /\s/.test(full[a])) a++;
    let b = segEnd; while (b > a && /\s/.test(full[b - 1])) b--;
    const text = full.slice(a, b);
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    const range = document.createRange();
    range.setStart(map[a].node, map[a].offset);
    range.setEnd(map[b - 1].node, map[b - 1].offset + 1);
    items.push({ text: spoken(text), range, block, section });
  }
  return items;
}

/** Small fixes so the speech engine reads technical text naturally. */
function spoken(t: string) {
  return t
    .replace(/→/g, ' to ')
    .replace(/←/g, ' from ')
    .replace(/≈/g, ' about ')
    .replace(/×/g, ' times ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/µs/g, ' microseconds')
    .replace(/\be\.g\./g, 'for example')
    .replace(/\bi\.e\./g, 'that is')
    .replace(/\s+/g, ' ');
}

/** Turns a part of the page into sentences to read, block by block. */
function collect(root: Element, section: string, out: Item[], clip?: Range) {
  if (root.matches(SKIP)) return;
  if (clip && !clip.intersectsNode(root)) return;
  if (root.matches(ROWLIKE)) {
    // Read a table row (or a bar-chart row, an incident title) as one sentence: "cell, cell, cell."
    const cells = Array.from(root.children).map((c) => textNodes(c, clip).map((n) => n.data).join('').trim()).filter(Boolean);
    if (cells.length) {
      const range = document.createRange();
      range.selectNodeContents(root);
      const row = cells.join(', ') + '.';
      for (const [a, b] of sentenceSpans(row)) out.push({ text: spoken(row.slice(a, b)), range, block: root, section });
    }
    return;
  }
  if (root.tagName === 'FIGURE' && root.classList.contains('diagram')) {
    const title = root.querySelector('.diagram-title');
    if (title && !clip) {
      const range = document.createRange();
      range.selectNodeContents(title);
      out.push({ text: `Diagram: ${title.textContent}. Use the step controls to explore it.`, range, block: title, section });
    }
    return;
  }
  const hasBlockChildren = Array.from(root.children).some((c) => BLOCKISH.has(c.tagName) && !c.matches(SKIP));
  if (!hasBlockChildren) {
    const nodes = textNodes(root, clip);
    if (nodes.length) out.push(...sentencesOf(nodes, root, section, clip && clip.intersectsNode(root) ? clip : undefined));
    return;
  }
  for (const child of Array.from(root.children)) collect(child, section, out, clip);
}

function headingText(h: Element) {
  return textNodes(h).map((n) => n.data).join('').trim();
}

/** All sentences of the topic, optionally starting at one section heading. */
function topicItems(fromHeading?: Element): Item[] {
  const out: Item[] = [];
  const prose = document.querySelector('.prose');
  if (!prose) return out;
  if (!fromHeading) {
    const hero = document.querySelector('.topic-hero');
    hero?.querySelectorAll(':scope > h1, :scope > p').forEach((el) => collect(el, 'Introduction', out));
  }
  let section = 'Introduction';
  let started = !fromHeading;
  for (const child of Array.from(prose.children)) {
    if (child === fromHeading) started = true;
    if (child.tagName === 'H2') section = headingText(child);
    if (started) collect(child, section, out);
  }
  return out;
}

function selectionItems(range: Range): Item[] {
  const out: Item[] = [];
  const prose = document.querySelector('.prose');
  if (!prose) return out;
  let section = 'Selection';
  for (const child of Array.from(prose.children)) {
    if (child.tagName === 'H2') section = headingText(child);
    if (range.intersectsNode(child)) collect(child, section, out, range);
  }
  // The selection may be in the hero.
  document.querySelectorAll('.topic-hero > h1, .topic-hero > p').forEach((el) => {
    if (range.intersectsNode(el)) collect(el, 'Introduction', out, range);
  });
  return out;
}

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const highlights = (): HighlightRegistry | null =>
  typeof CSS !== 'undefined' && 'highlights' in CSS ? (CSS as unknown as { highlights: HighlightRegistry }).highlights : null;

export default function ReadAloud() {
  const [supported, setSupported] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [settings, setSettings] = useState<Settings>({ rate: 1, voiceURI: null });
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [sel, setSel] = useState<{ x: number; y: number; range: Range } | null>(null);
  const [anchors, setAnchors] = useState<{ heading: Element; slot: HTMLElement }[]>([]);
  const [heroSlot, setHeroSlot] = useState<HTMLElement | null>(null);
  const token = useRef(0);
  const state = useRef({ items, index, status, settings, voices });
  state.current = { items, index, status, settings, voices };

  // Feature detection, saved settings, voices, and the play buttons on headings.
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    setSupported(true);
    setSettings(loadSettings());
    const loadVoices = () => setVoices(speechSynthesis.getVoices());
    loadVoices();
    speechSynthesis.addEventListener('voiceschanged', loadVoices);

    const slots: { heading: Element; slot: HTMLElement }[] = [];
    document.querySelectorAll('.prose > h2[id]').forEach((h) => {
      const slot = document.createElement('span');
      slot.className = 'ra-ui ra-slot';
      h.appendChild(slot);
      slots.push({ heading: h, slot });
    });
    setAnchors(slots);
    const meta = document.querySelector('.topic-hero .th-meta');
    let hs: HTMLElement | null = null;
    if (meta) {
      hs = document.createElement('span');
      hs.className = 'ra-ui ra-hero-slot';
      meta.appendChild(hs);
      setHeroSlot(hs);
    }
    return () => {
      speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      speechSynthesis.cancel();
      slots.forEach((s) => s.slot.remove());
      hs?.remove();
      highlights()?.delete('ra-sentence');
    };
  }, []);

  const voice = useCallback(() => {
    const { voices: vs, settings: s } = state.current;
    if (s.voiceURI) {
      const v = vs.find((x) => x.voiceURI === s.voiceURI);
      if (v) return v;
    }
    return defaultVoice(vs);
  }, []);

  const highlight = useCallback((item: Item | undefined) => {
    const reg = highlights();
    document.querySelectorAll('.ra-reading').forEach((e) => e.classList.remove('ra-reading'));
    if (!item) { reg?.delete('ra-sentence'); return; }
    if (reg && typeof Highlight !== 'undefined') reg.set('ra-sentence', new Highlight(item.range));
    else item.block.classList.add('ra-reading');
    // Keep the sentence in view, above the player bar.
    const r = item.range.getBoundingClientRect();
    if (r.height && (r.top < 90 || r.bottom > window.innerHeight - 110)) {
      window.scrollTo({ top: window.scrollY + r.top - window.innerHeight / 3, behavior: 'smooth' });
    }
  }, []);

  const speakFrom = useCallback((list: Item[], i: number) => {
    const my = ++token.current;
    speechSynthesis.cancel();
    if (i >= list.length) {
      setStatus('idle'); setIndex(0); highlight(undefined);
      return;
    }
    setItems(list); setIndex(i); setStatus('playing');
    highlight(list[i]);
    const u = new SpeechSynthesisUtterance(list[i].text);
    const v = voice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = state.current.settings.rate;
    u.onend = () => { if (token.current === my) speakFrom(list, i + 1); };
    u.onerror = (e) => {
      if (token.current !== my || e.error === 'interrupted' || e.error === 'canceled') return;
      speakFrom(list, i + 1);
    };
    // Chrome sometimes ignores speak() right after cancel(); a tick later is reliable.
    setTimeout(() => { if (token.current === my) speechSynthesis.speak(u); }, 30);
  }, [highlight, voice]);

  const stop = useCallback(() => {
    token.current++;
    speechSynthesis.cancel();
    setStatus('idle'); setItems([]); setIndex(0);
    highlight(undefined);
  }, [highlight]);

  // Pause is implemented as stop-and-remember: speechSynthesis.pause() is unreliable on Android and Chrome.
  const pause = useCallback(() => { token.current++; speechSynthesis.cancel(); setStatus('paused'); }, []);
  const resume = useCallback(() => speakFrom(state.current.items, state.current.index), [speakFrom]);

  const updateSettings = (next: Partial<Settings>) => {
    const s = { ...state.current.settings, ...next };
    setSettings(s);
    state.current.settings = s;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    if (state.current.status === 'playing') speakFrom(state.current.items, state.current.index);
  };

  // Floating "Listen" button for selected text.
  useEffect(() => {
    if (!supported) return;
    const update = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount || !s.toString().trim()) { setSel(null); return; }
      const range = s.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container.nodeType === 1 ? (container as Element) : container.parentElement;
      if (!el?.closest('.topic') || el.closest('.ra-ui, pre, .search-modal')) { setSel(null); return; }
      const rects = range.getClientRects();
      const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
      const first = rects[0] ?? last;
      const touch = window.matchMedia('(pointer: coarse)').matches;
      // The AI assistant's "Explain selection" button sits above the selection, so go below it then.
      const below = touch || !!document.querySelector('ai-page-assistant');
      // Above the selection with a mouse; below it on touch screens, where the system menu sits above.
      const y = below ? last.bottom + 10 : first.top - 46;
      const x = Math.min(window.innerWidth - 120, Math.max(10, (below ? last.right : first.left + (first.width || 0) / 2) - 50));
      setSel({ x, y: Math.max(70, y), range: range.cloneRange() });
    };
    let t: ReturnType<typeof setTimeout>;
    const onChange = () => { clearTimeout(t); t = setTimeout(update, 120); };
    document.addEventListener('selectionchange', onChange);
    window.addEventListener('scroll', onChange, { passive: true });
    return () => {
      document.removeEventListener('selectionchange', onChange);
      window.removeEventListener('scroll', onChange);
      clearTimeout(t);
    };
  }, [supported]);

  if (!supported) return null;

  const current = items[index];
  const playing = status === 'playing';
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const voiceList = english.length ? english : voices;

  return (
    <>
      {heroSlot && createPortal(
        <button className="ra-hero-btn" onClick={() => speakFrom(topicItems(), 0)} aria-label="Listen to this topic">
          <PlayIcon /> Listen
        </button>,
        heroSlot,
      )}

      {anchors.map(({ heading, slot }) => createPortal(
        <button
          className={`ra-sec-btn ${playing && current?.section === headingText(heading) ? 'on' : ''}`}
          onClick={() => speakFrom(topicItems(heading), 0)}
          aria-label={`Listen from “${headingText(heading)}”`}
          title="Listen from here"
        >
          <SpeakerIcon />
        </button>,
        slot,
      ))}

      {sel && (
        <button
          className="ra-ui ra-sel-btn"
          style={{ left: sel.x, top: sel.y }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const list = selectionItems(sel.range);
            window.getSelection()?.removeAllRanges();
            setSel(null);
            if (list.length) speakFrom(list, 0);
          }}
        >
          <SpeakerIcon /> Listen
        </button>
      )}

      {status !== 'idle' && (
        <div className="ra-ui ra-player" role="region" aria-label="Read aloud player">
          <button className="ra-btn" onClick={() => speakFrom(items, Math.max(0, index - 1))} aria-label="Previous sentence" disabled={index === 0}>
            <PrevIcon />
          </button>
          <button className="ra-btn ra-main" onClick={playing ? pause : resume} aria-label={playing ? 'Pause' : 'Resume'}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button className="ra-btn" onClick={() => speakFrom(items, index + 1)} aria-label="Next sentence">
            <NextIcon />
          </button>
          <div className="ra-now">
            <b>{current?.section ?? ''}</b>
            <span>Sentence {index + 1} of {items.length}</span>
            <i style={{ width: `${(100 * (index + 1)) / Math.max(1, items.length)}%` }} />
          </div>
          <select aria-label="Speed" value={settings.rate} onChange={(e) => updateSettings({ rate: Number(e.target.value) })}>
            {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
          </select>
          {voiceList.length > 1 && (
            <select aria-label="Voice" className="ra-voice" value={voice()?.voiceURI ?? ''} onChange={(e) => updateSettings({ voiceURI: e.target.value })}>
              {voiceList.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name.replace(/^(Microsoft|Google) /, '').replace(/ - .*$/, '')} ({v.lang})</option>)}
            </select>
          )}
          <button className="ra-btn" onClick={stop} aria-label="Stop reading"><StopIcon /></button>
        </div>
      )}
    </>
  );
}

/** Prefer natural-sounding English voices that ship with common browsers and systems. */
function defaultVoice(vs: SpeechSynthesisVoice[]) {
  const en = vs.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const prefs = [/natural/i, /google us english/i, /samantha/i, /daniel/i, /google uk english/i, /aria|jenny|guy/i];
  for (const p of prefs) {
    const v = en.find((x) => p.test(x.name));
    if (v) return v;
  }
  return en.find((v) => v.default) ?? en[0] ?? vs.find((v) => v.default) ?? vs[0] ?? null;
}

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const PlayIcon = () => <Svg><path d="M7 4.5v15l12-7.5z" fill="currentColor" /></Svg>;
const PauseIcon = () => <Svg><path d="M8 5v14M16 5v14" /></Svg>;
const StopIcon = () => <Svg><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></Svg>;
const PrevIcon = () => <Svg><path d="M18 5 9 12l9 7zM6 5v14" /></Svg>;
const NextIcon = () => <Svg><path d="m6 5 9 7-9 7zM18 5v14" /></Svg>;
const SpeakerIcon = () => <Svg><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></Svg>;
