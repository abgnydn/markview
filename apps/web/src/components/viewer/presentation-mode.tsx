
import { useState, useEffect, useMemo, useCallback, useRef, useLayoutEffect, memo, type Ref } from 'react';
import {
  ChevronLeft, ChevronRight, X, Maximize2, Minimize2, LayoutGrid, Timer,
  Palette, Keyboard, StickyNote, Search, Image, Link2, Volume2, VolumeX,
  SkipBack, SkipForward, Download, BarChart3, Captions, MoreHorizontal,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { splitSlides } from '@/lib/markdown/slide-split';
// deckTitle comes from textContent (raw text) — it must be re-escaped
// before being interpolated into export HTML strings.
import { escapeHtml } from '@/lib/plugins/plugin-registry';
import { getAudioContextCtor } from '@/lib/audio-context';
import { useFocusReturn } from '@/hooks/use-focus-return';
import { useThemeStore } from '@/stores/theme-store';

interface PresentationModeProps {
  html: string;
  onClose: () => void;
}

type DeckTheme = 'midnight' | 'aurora' | 'sand' | 'noir' | 'forest' | 'paper' | 'contrast';
type Aspect = '16x9' | '16x10' | '4x3';
const ASPECTS: Aspect[] = ['16x9', '16x10', '4x3'];
type Transition = 'slide' | 'fade' | 'zoom' | 'flip' | 'none';

const THEMES: DeckTheme[] = ['midnight', 'aurora', 'sand', 'noir', 'forest', 'paper', 'contrast'];
const TRANSITIONS: Transition[] = ['slide', 'fade', 'zoom', 'flip', 'none'];
// Auto-fit bounds. A slide needing less than FIT_FLOOR is an outlier — it
// takes its own smaller scale instead of shrinking the whole deck to its size.
// Below MIN_FIT type stops being readable from the back of a room, so a slide
// that dense scrolls rather than shrinking further.
const MIN_FIT = 0.45;
const FIT_FLOOR = 0.8;
const MAX_FIT = 1.15;
const lsGet = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const stripTags = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function isCoverSlide(slideHtml: string): boolean {
  const doc = new DOMParser().parseFromString(`<div>${slideHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  const children = Array.from(root.children);
  const headings = children.filter((c) => /^H[1-3]$/.test(c.tagName));
  const rich = children.filter((c) => /^(UL|OL|PRE|TABLE|BLOCKQUOTE|FIGURE|HR)$/.test(c.tagName));
  if (headings.length === 0 || rich.length > 0) return false;
  const bodyText = children.filter((c) => !/^H[1-3]$/.test(c.tagName)).map((c) => c.textContent || '').join(' ').trim();
  return bodyText.length <= 180;
}

/** Pull a full-bleed background (`![bg](url)`), speaker notes (a blockquote
 *  starting "Note:" or a [!note] alert), the title, and a clean body out of
 *  one slide's HTML. */
function parseSlide(slideHtml: string) {
  const doc = new DOMParser().parseFromString(`<div>${slideHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement;
  let bg = '';
  root.querySelectorAll('img').forEach((img) => {
    if (/^bg\b/i.test(img.getAttribute('alt') || '')) { bg = img.getAttribute('src') || ''; img.remove(); }
  });
  const notes: string[] = [];
  root.querySelectorAll('blockquote, .markdown-alert-note, .markdown-alert').forEach((el) => {
    const t = (el.textContent || '').trim();
    if (/^note:/i.test(t) || el.className.includes('note')) { notes.push(t.replace(/^note:\s*/i, '')); el.remove(); }
  });
  const title = (root.querySelector('h1, h2, h3')?.textContent || 'Slide').trim();
  return { body: root.innerHTML, bg, notes: notes.join('\n\n'), title, words: stripTags(slideHtml).split(' ').length };
}

/**
 * A slide's rendered HTML body, kept stable across deck re-renders.
 *
 * React compares `dangerouslySetInnerHTML` by reference, so an inline
 * `{ __html }` literal re-assigns innerHTML (re-parsing the slide and
 * discarding any DOM state) on every render of PresentationMode — and the
 * deck re-renders on every timer tick, progress-bar hover and chrome wake.
 * Memoizing both the prop object and the component means the slide DOM is
 * only rebuilt when its body actually changes.
 */
const SlideBody = memo(function SlideBody({
  body,
  innerRef,
}: {
  body: string;
  innerRef?: Ref<HTMLDivElement>;
}) {
  const innerHtml = useMemo(() => ({ __html: body }), [body]);
  return <div className="presentation-slide-body" ref={innerRef} dangerouslySetInnerHTML={innerHtml} />;
});

export function PresentationMode({ html, onClose }: PresentationModeProps) {
  useFocusReturn(true);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [overview, setOverview] = useState(false);
  const [blank, setBlank] = useState<null | 'black' | 'white'>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [timerOn, setTimerOn] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [clock, setClock] = useState('');
  const [targetMin, setTargetMin] = useState(0);
  const [incremental, setIncremental] = useState(false);
  const [frag, setFrag] = useState(0);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [numBuf, setNumBuf] = useState('');
  const [theme, setTheme] = useState<DeckTheme>(() => lsGet('mv-deck-theme', 'midnight') as DeckTheme);
  const [aspect, setAspect] = useState<Aspect>(() => lsGet('mv-deck-aspect', '16x9') as Aspect);
  const [transition, setTransition] = useState<Transition>(() => lsGet('mv-deck-transition', 'slide') as Transition);
  const [notesOpen, setNotesOpen] = useState(false);
  const [autofit, setAutofit] = useState(true);
  const [deckScale, setDeckScale] = useState(1);
  const [viewport, setViewport] = useState(0);
  const [toc, setToc] = useState(false);
  const [sound, setSound] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [hint, setHint] = useState(() => lsGet('mv-deck-seen', '') !== '1');
  const [hoverPreview, setHoverPreview] = useState<{ i: number; x: number } | null>(null);
  const [agenda, setAgenda] = useState(false);
  const [endSlide, setEndSlide] = useState(false);
  const [sectionHue, setSectionHue] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [caption, setCaption] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const slideRef = useRef<HTMLElement>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const lastWakeAt = useRef(0);
  const progressRef = useRef<HTMLDivElement>(null);
  const hoverRaf = useRef(0);
  const hoverX = useRef(0);
  const numTimer = useRef<number | undefined>(undefined);
  const audioCtx = useRef<AudioContext | null>(null);

  const rawSlides = useMemo(() => splitSlides(html), [html]);

  // Mermaid diagrams are baked into `html` with the theme that was active at
  // render time (light in light mode or under an atmosphere, dark otherwise).
  // The deck's own theme can be the opposite tone, so tag the overlay with the
  // diagram tone and let CSS give diagram cards a matching surface.
  const atmosphere = useThemeStore((s) => s.atmosphere);
  const resolvedTheme = useThemeStore((s) => s.resolved);
  const mermaidTone = atmosphere !== 'none' || resolvedTheme === 'light' ? 'mermaid-light' : 'mermaid-dark';

  const baseParsed = useMemo(() => rawSlides.map(parseSlide), [rawSlides]);
  const baseSections = useMemo(() => rawSlides.map((s) => /^<h1/i.test(s.trim())), [rawSlides]);
  const deckTitle = baseParsed[0]?.title ?? 'Presentation';

  // assemble the effective deck — optional agenda (front) + thank-you (back)
  const parsed = useMemo(() => {
    const items = baseParsed.map((p, i) => ({ ...p, section: baseSections[i] }));
    if (agenda) {
      const titles = baseParsed.map((p) => `<li>${p.title}</li>`).join('');
      items.unshift({ body: `<h2>Agenda</h2><ol>${titles}</ol>`, bg: '', notes: '', title: 'Agenda', words: 0, section: true });
    }
    if (endSlide) {
      items.push({ body: `<h1>Thank you</h1><p>${deckTitle}</p>`, bg: '', notes: '', title: 'Thank you', words: 0, section: true });
    }
    return items;
  }, [baseParsed, baseSections, agenda, endSlide, deckTitle]);

  const slides = useMemo(() => parsed.map((p) => p.body), [parsed]);
  const covers = useMemo(() => parsed.map((p) => isCoverSlide(p.body)), [parsed]);
  const sections = useMemo(() => parsed.map((p) => p.section), [parsed]);
  const totalWords = useMemo(() => parsed.reduce((a, p) => a + p.words, 0), [parsed]);
  const readMin = Math.max(1, Math.round(totalWords / 130));
  const kickers = useMemo(() => {
    let sec = '';
    return parsed.map((p, i) => { if (sections[i]) { sec = p.title; return ''; } return sec; });
  }, [parsed, sections]);

  // keep currentSlide in range when the deck length changes (agenda/end toggles)
  useEffect(() => { setCurrentSlide((s) => Math.min(s, slides.length - 1)); }, [slides.length]);

  const fragCount = useMemo(() => {
    if (!incremental) return 0;
    return new DOMParser().parseFromString(`<div>${slides[currentSlide]}</div>`, 'text/html').querySelectorAll('li').length;
  }, [slides, currentSlide, incremental]);

  const searchMatches = useMemo(() => {
    if (!search) return [] as number[];
    const q = search.toLowerCase();
    return slides.map((s, i) => ({ i, hit: stripTags(s).toLowerCase().includes(q) })).filter((x) => x.hit).map((x) => x.i);
  }, [search, slides]);

  const beep = useCallback(() => {
    if (!sound) return;
    try {
      const AC = getAudioContextCtor();
      if (!AC) return;
      audioCtx.current ??= new AC();
      const ctx = audioCtx.current; const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 660; o.type = 'sine'; g.gain.value = 0.04;
      o.connect(g); g.connect(ctx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12); o.stop(ctx.currentTime + 0.13);
    } catch { /* ignore */ }
  }, [sound]);

  const goNext = useCallback(() => {
    if (incremental && frag < fragCount) { setFrag((f) => f + 1); return; }
    setCurrentSlide((s) => { setDir(1); return Math.min(s + 1, slides.length - 1); }); setFrag(0); beep();
  }, [incremental, frag, fragCount, slides.length, beep]);
  const goPrev = useCallback(() => {
    if (incremental && frag > 0) { setFrag((f) => f - 1); return; }
    setCurrentSlide((s) => { setDir(-1); return Math.max(s - 1, 0); }); setFrag(0); beep();
  }, [incremental, frag, beep]);
  const goTo = useCallback((i: number) => {
    setCurrentSlide((s) => { setDir(i >= s ? 1 : -1); return Math.max(0, Math.min(i, slides.length - 1)); }); setFrag(0); beep();
  }, [slides.length, beep]);

  const toggleFullscreen = useCallback(() => {
    const el = overlayRef.current; if (!el) return;
    if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {});
  }, []);
  const cycleTheme = useCallback(() => setTheme((t) => { const n = THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]; lsSet('mv-deck-theme', n); return n; }), []);
  const toggleAspect = useCallback(() => setAspect((a) => { const n = ASPECTS[(ASPECTS.indexOf(a) + 1) % ASPECTS.length]; lsSet('mv-deck-aspect', n); return n; }), []);
  const jumpSection = useCallback((forward: boolean) => setCurrentSlide((s) => {
    if (forward) { for (let i = s + 1; i < sections.length; i++) if (sections[i]) { setDir(1); return i; } return s; }
    for (let i = s - 1; i >= 0; i--) if (sections[i]) { setDir(-1); return i; } return s;
  }), [sections]);
  const cycleTransition = useCallback(() => setTransition((t) => { const n = TRANSITIONS[(TRANSITIONS.indexOf(t) + 1) % TRANSITIONS.length]; lsSet('mv-deck-transition', n); return n; }), []);

  const exportPng = useCallback(() => {
    const el = slideRef.current; if (!el) return;
    toPng(el, { pixelRatio: 2, backgroundColor: theme === 'paper' ? '#f4efe4' : '#0d0e13' })
      .then((url) => { const a = document.createElement('a'); a.href = url; a.download = `slide-${currentSlide + 1}.png`; a.click(); })
      .catch(() => {});
  }, [currentSlide, theme]);

  const exportHtml = useCallback(() => {
    const doc = `<!doctype html><meta charset=utf8><title>${escapeHtml(deckTitle)}</title><style>body{margin:0;background:#0a0b11;color:#eef1f6;font-family:system-ui,sans-serif}section{min-height:100vh;display:flex;flex-direction:column;justify-content:center;padding:8% 9%;border-bottom:1px solid #222}h1,h2{font-size:3rem;margin:0 0 .4em}p,li{font-size:1.3rem;line-height:1.6;color:#aeb6c4}code{background:#ffffff14;padding:.1em .4em;border-radius:4px}pre{background:#0008;padding:1em;border-radius:8px;overflow:auto}</style>` +
      slides.map((s) => `<section>${s}</section>`).join('');
    const blob = new Blob([doc], { type: 'text/html' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${deckTitle.replace(/\W+/g, '-').toLowerCase()}.html`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, [slides, deckTitle]);

  const copyLink = useCallback(() => { navigator.clipboard?.writeText(window.location.href).catch(() => {}); }, []);

  // deep link
  useEffect(() => { const m = window.location.hash.match(/slide-(\d+)/); if (m) { const n = +m[1] - 1; if (n >= 0 && n < slides.length) setCurrentSlide(n); } }, []);
  useEffect(() => { try { window.history.replaceState(null, '', `#slide-${currentSlide + 1}`); } catch { /* ignore */ } }, [currentSlide]);

  useEffect(() => { const h = () => setIsFullscreen(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);
  useEffect(() => { const zen = getComputedStyle(document.documentElement).getPropertyValue('--zen-accent').trim(); if (zen) overlayRef.current?.style.setProperty('--deck-accent', zen); }, []);

  // timer + clock
  useEffect(() => {
    if (!timerOn) return;
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const id = window.setInterval(() => { setElapsed((e) => e + 1); tick(); }, 1000); tick();
    return () => window.clearInterval(id);
  }, [timerOn]);

  // per-section accent hue
  useEffect(() => {
    if (!sectionHue) {
      // restore the atmosphere accent if present, else let the theme's own accent show
      const zen = getComputedStyle(document.documentElement).getPropertyValue('--zen-accent').trim();
      if (zen) overlayRef.current?.style.setProperty('--deck-accent', zen);
      else overlayRef.current?.style.removeProperty('--deck-accent');
      return;
    }
    const palette = ['#9b7dff', '#3b9ed8', '#e0894a', '#46b98a', '#d65a8a', '#c2563b'];
    const idx = sections.slice(0, currentSlide + 1).filter(Boolean).length;
    overlayRef.current?.style.setProperty('--deck-accent', palette[idx % palette.length]);
  }, [sectionHue, currentSlide, sections]);

  // fragments
  useLayoutEffect(() => {
    const body = bodyRef.current; if (!body) return;
    body.querySelectorAll('li').forEach((li, i) => li.classList.toggle('frag-hidden', incremental && i >= frag));
  }, [incremental, frag, currentSlide, slides]);

  // Card size is viewport-derived, so the fit has to be re-measured on resize
  // (entering fullscreen included).
  useEffect(() => {
    const onResize = () => setViewport((v) => v + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-fit resolves to ONE scale for the whole deck, never one per slide:
  // type that changes size every slide reads as a mistake, not a design. The
  // deck takes the scale of its tightest slide that still clears FIT_FLOOR, so
  // nothing overflows and every slide matches. Measured off-screen, because
  // the live card clips its own body.
  useLayoutEffect(() => {
    if (!autofit) { setDeckScale(1); return; }
    const slide = slideRef.current, overlay = overlayRef.current;
    if (!slide || !overlay || slide.clientWidth < 1) return;
    const cs = getComputedStyle(slide);
    const avail = slide.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
    if (avail < 1) return;

    const probe = document.createElement('article');
    probe.className = 'presentation-slide markdown-content';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;width:${slide.clientWidth}px;height:auto;max-height:none;aspect-ratio:auto;padding:${cs.padding}`;
    const probeBody = document.createElement('div');
    probeBody.className = 'presentation-slide-body';
    probeBody.style.cssText = 'max-height:none;height:auto;overflow:visible';
    probe.appendChild(probeBody);
    overlay.appendChild(probe);

    const needed: number[] = [];
    slides.forEach((body, i) => {
      if (covers[i]) return; // covers set their own, deliberately large, type
      probeBody.innerHTML = body;
      const natural = probeBody.scrollHeight;
      if (natural > 0) needed.push(avail / natural);
    });
    probe.remove();
    const shared = needed.filter((n) => n >= FIT_FLOOR);
    const fit = shared.length ? Math.min(...shared) : needed.length ? Math.min(...needed) : 1;
    setDeckScale(Math.max(MIN_FIT, Math.min(MAX_FIT, fit)));
  }, [autofit, slides, covers, aspect, theme, viewport, overview]);

  // auto-fit — apply the deck-wide scale to the slide on screen
  useLayoutEffect(() => {
    const body = bodyRef.current; if (!body) return;
    body.style.cssText = '';
    const slide = slideRef.current;
    if (!autofit || !slide || covers[currentSlide]) return;
    const cs = getComputedStyle(slide);
    const avail = slide.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
    if (avail < 1) return;
    // The body is a scrolling flex child, so its automatic min-height is 0 and
    // it shrinks to the card: scaling *that* box down showed the same clipped
    // text, smaller. Give the box the height its content needs first, then
    // scale it back onto the card, so shrinking actually reveals the overflow.
    body.style.flexShrink = '0';
    body.style.height = 'auto';
    body.style.maxHeight = 'none';
    const natural = body.scrollHeight;
    const scale = natural > 0 && natural * deckScale > avail
      ? Math.max(MIN_FIT, avail / natural) // an outlier slide, on its own scale
      : deckScale;
    body.style.maxHeight = `${avail / scale}px`; // past this it scrolls
    if (Math.abs(scale - 1) > 0.01) {
      body.style.transformOrigin = 'center center';
      body.style.transform = `scale(${scale})`;
    }
  }, [autofit, currentSlide, deckScale, aspect, theme, frag, slides, covers, viewport, overview]);

  // code copy buttons
  useEffect(() => {
    const body = bodyRef.current; if (!body) return;
    body.querySelectorAll('pre').forEach((pre) => {
      if (!pre.querySelector('.deck-lang')) {
        const m = pre.querySelector('code')?.className.match(/language-([\w-]+)/);
        if (m) { const l = document.createElement('span'); l.className = 'deck-lang'; l.textContent = m[1]; pre.appendChild(l); }
      }
      if (pre.querySelector('.deck-copy')) return;
      const b = document.createElement('button'); b.className = 'deck-copy'; b.textContent = 'Copy';
      b.onclick = () => { const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? ''; navigator.clipboard?.writeText(code).then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1200); }); };
      pre.appendChild(b);
    });
  }, [currentSlide, slides]);

  // Cancel a pending progress-bar hover frame on unmount.
  useEffect(() => () => {
    if (hoverRaf.current) cancelAnimationFrame(hoverRaf.current);
  }, []);

  // idle cinema
  useEffect(() => {
    const wake = () => {
      setChromeHidden(false);
      const now = Date.now();
      // mousemove fires at display rate; a 3.5s chrome-hide timer only needs
      // to re-arm a few times a second (chrome hides 3.5–3.75s after the
      // last input).
      if (now - lastWakeAt.current < 250) return;
      lastWakeAt.current = now;
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => { if (!overview && !showHelp && !toc && search == null) setChromeHidden(true); }, 3500);
    };
    // touchstart/pointerdown too — a phone fires neither mousemove nor keydown,
    // so without these the deck controls fade after 3.5s and never come back
    // (the exit button included), stranding touch users.
    lastWakeAt.current = 0;
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('pointerdown', wake);
    return () => { window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', wake); window.removeEventListener('touchstart', wake); window.removeEventListener('pointerdown', wake); window.clearTimeout(idleTimer.current); };
  }, [overview, showHelp, toc, search]);

  // first-run hint dismiss
  useEffect(() => { if (!hint) return; const id = window.setTimeout(() => { setHint(false); lsSet('mv-deck-seen', '1'); }, 4500); return () => window.clearTimeout(id); }, [hint]);

  const touchX = useRef<number | null>(null); const wheelLock = useRef(false);
  const onTouchStart = useCallback((e: React.TouchEvent) => { touchX.current = e.changedTouches[0]?.clientX ?? null; }, []);
  const onTouchEnd = useCallback((e: React.TouchEvent) => { if (touchX.current == null) return; const dx = (e.changedTouches[0]?.clientX ?? 0) - touchX.current; if (Math.abs(dx) > 60) { if (dx < 0) goNext(); else goPrev(); } touchX.current = null; }, [goNext, goPrev]);
  const onWheel = useCallback((e: React.WheelEvent) => {
    if (overview || wheelLock.current) return;
    // A slide too dense even for MIN_FIT keeps a scrollbar. Let the wheel reach
    // that overflow instead of skipping past text nothing else can get to.
    const body = bodyRef.current;
    if (body && body.contains(e.target as Node) && body.scrollHeight > body.clientHeight + 1) {
      const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
      if (e.deltaY > 0 ? !atEnd : body.scrollTop > 0) return;
    }
    if (Math.abs(e.deltaY) < 24 && Math.abs(e.deltaX) < 24) return;
    wheelLock.current = true; if (e.deltaY > 0 || e.deltaX > 0) goNext(); else goPrev(); window.setTimeout(() => { wheelLock.current = false; }, 650);
  }, [overview, goNext, goPrev]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (search != null) { if (e.key === 'Escape') { e.preventDefault(); setSearch(null); } return; }
      // Never hijack ⌘/Ctrl/⌥ chords — ⌘C must copy and ⌘F
      // must not toggle fullscreen; etc.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (/^[0-9]$/.test(k)) { e.preventDefault(); setNumBuf((b) => (b + k).slice(-3)); window.clearTimeout(numTimer.current); numTimer.current = window.setTimeout(() => setNumBuf(''), 1100); return; }
      if (k === 'Enter' && numBuf) { e.preventDefault(); goTo(+numBuf - 1); setNumBuf(''); return; }
      switch (k) {
        case 'ArrowRight': case ' ': case 'PageDown': e.preventDefault(); goNext(); break;
        case 'ArrowLeft': case 'PageUp': e.preventDefault(); goPrev(); break;
        case 'ArrowDown': if (overview) { e.preventDefault(); goNext(); } break;
        case 'ArrowUp': if (overview) { e.preventDefault(); goPrev(); } break;
        case 'Home': e.preventDefault(); goTo(0); break;
        case 'End': e.preventDefault(); goTo(slides.length - 1); break;
        case 'o': case 'O': e.preventDefault(); setOverview((v) => !v); break;
        case 'g': case 'G': e.preventDefault(); setToc((v) => !v); break;
        case 'f': case 'F': e.preventDefault(); toggleFullscreen(); break;
        case 't': case 'T': e.preventDefault(); setTimerOn((v) => !v); break;
        case 'b': case 'B': e.preventDefault(); setBlank((v) => (v === 'black' ? null : 'black')); break;
        case 'w': case 'W': e.preventDefault(); setBlank((v) => (v === 'white' ? null : 'white')); break;
        case 'i': case 'I': e.preventDefault(); setIncremental((v) => !v); setFrag(0); break;
        case 's': case 'S': e.preventDefault(); setNotesOpen((v) => !v); break;
        case 'a': case 'A': e.preventDefault(); setAutofit((v) => !v); break;
        case 'm': case 'M': e.preventDefault(); cycleTheme(); break;
        case 'r': case 'R': e.preventDefault(); toggleAspect(); break;
        case 'x': case 'X': e.preventDefault(); cycleTransition(); break;
        case '+': case '=': e.preventDefault(); setTargetMin((m) => m + 1); setTimerOn(true); break;
        case '-': e.preventDefault(); setTargetMin((m) => Math.max(0, m - 1)); break;
        case '{': e.preventDefault(); jumpSection(false); break;
        case '}': e.preventDefault(); jumpSection(true); break;
        case '/': e.preventDefault(); setSearch(''); break;
        case '?': case 'h': case 'H': e.preventDefault(); setShowHelp((v) => !v); break;
        case 'Escape':
          e.preventDefault();
          if (moreOpen) setMoreOpen(false);
          else if (showHelp) setShowHelp(false); else if (toc) setToc(false); else if (blank) setBlank(null);
          else if (overview) setOverview(false); else if (!document.fullscreenElement) onClose();
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goNext, goPrev, goTo, onClose, toggleFullscreen, slides.length, overview, showHelp, blank, numBuf, cycleTheme, toggleAspect, cycleTransition, toc, search, jumpSection, moreOpen]);

  // The ⋯ menu shouldn't linger over a new slide.
  useEffect(() => { setMoreOpen(false); }, [currentSlide]);

  const pct = ((currentSlide + 1) / slides.length) * 100;
  const overTime = targetMin > 0 && elapsed > targetMin * 60;
  const transClass = transition === 'slide' ? (dir === 1 ? 'from-right' : 'from-left') : transition === 'none' ? '' : `t-${transition}`;

  const renderSlide = (i: number, thumb = false) => {
    const p = parsed[i];
    return (
      <article
        ref={thumb ? undefined : slideRef}
        className={`presentation-slide markdown-content${thumb ? ' is-thumb' : ` ${transClass}`}${covers[i] ? ' is-cover' : ''}${p.bg ? ' has-bg' : ''}`}
        style={p.bg ? { backgroundImage: `linear-gradient(rgba(8,9,14,0.62),rgba(8,9,14,0.62)), url(${p.bg})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
      >
        <span className="presentation-accent" aria-hidden />
        {!thumb && kickers[i] && !covers[i] && <span className="presentation-kicker">{kickers[i]}</span>}
        {!thumb && <span className="presentation-slide-watermark" aria-hidden>{String(i + 1).padStart(2, '0')}</span>}
        <SlideBody body={p.body} innerRef={thumb ? undefined : bodyRef} />
        {!thumb && <span className="presentation-slide-no">{String(i + 1).padStart(2, '0')}</span>}
      </article>
    );
  };

  return (
    <div
      ref={overlayRef}
      className={`presentation-overlay theme-${theme} aspect-${aspect}${overview ? ' is-overview' : ''}${chromeHidden ? ' chrome-hidden' : ''} ${mermaidTone}`}
      onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onWheel={onWheel}
    >
      <span className="presentation-orb o1" aria-hidden />
      <span className="presentation-orb o2" aria-hidden />
      <span className="presentation-orb o3" aria-hidden />
      <div className="presentation-progress" aria-hidden ref={progressRef}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); goTo(Math.floor(((e.clientX - r.left) / r.width) * slides.length)); }}
        onMouseMove={(e) => {
          // Coalesce mousemove bursts into one rect read + state update per
          // frame; high-rate mice used to read layout and re-render the deck
          // on every event.
          hoverX.current = e.clientX;
          if (hoverRaf.current) return;
          hoverRaf.current = requestAnimationFrame(() => {
            hoverRaf.current = 0;
            const bar = progressRef.current;
            if (!bar) return;
            const r = bar.getBoundingClientRect();
            const i = Math.max(0, Math.min(slides.length - 1, Math.floor(((hoverX.current - r.left) / r.width) * slides.length)));
            const x = hoverX.current;
            setHoverPreview((prev) => (prev && prev.i === i && prev.x === x ? prev : { i, x }));
          });
        }}
        onMouseLeave={() => {
          if (hoverRaf.current) { cancelAnimationFrame(hoverRaf.current); hoverRaf.current = 0; }
          setHoverPreview(null);
        }}>
        <span style={{ width: `${pct}%` }} />
        {sections.map((isSec, i) => isSec && i > 0 ? <i key={i} className="presentation-tick" style={{ left: `${(i / slides.length) * 100}%` }} /> : null)}
      </div>
      {hoverPreview && (
        <div className="presentation-hoverpeek" style={{ left: Math.max(120, Math.min(window.innerWidth - 120, hoverPreview.x)) }}>
          {renderSlide(hoverPreview.i, true)}
          <span>{hoverPreview.i + 1}</span>
        </div>
      )}

      {/* Calm chrome: five primary controls + one ⋯ menu. Everything else
          stays keyboard-reachable (see ? help) and lives in the menu —
          nineteen always-visible icons read as clutter over a slide. */}
      <div className="presentation-controls">
        {timerOn && <span className={`presentation-timer${overTime ? ' is-over' : ''}`}><Timer size={13} /> {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}{targetMin > 0 && ` / ${targetMin}:00`} · {clock}</span>}
        <span className="presentation-counter">{currentSlide + 1}<em>/</em>{slides.length}</span>
        <button className={`presentation-btn${overview ? ' is-on' : ''}`} onClick={() => setOverview((v) => !v)} title="Overview (O)"><LayoutGrid size={15} /></button>
        <button className="presentation-btn" onClick={cycleTheme} title="Theme (M)"><Palette size={15} /></button>
        <div className="presentation-more-wrap">
          <button className={`presentation-btn${moreOpen ? ' is-on' : ''}`} onClick={() => setMoreOpen((v) => !v)} title="More tools" aria-haspopup="menu" aria-expanded={moreOpen}><MoreHorizontal size={15} /></button>
          {moreOpen && (
            <div className="presentation-more-menu" role="menu" onClick={() => setMoreOpen(false)}>
              <button className="presentation-more-item" onClick={() => setTimerOn((v) => !v)}><Timer size={14} /> Timer{timerOn && ' ✓'}</button>
              <button className="presentation-more-item" onClick={() => setNotesOpen((v) => !v)}><StickyNote size={14} /> Speaker notes{notesOpen && ' ✓'}</button>
              <button className="presentation-more-item" onClick={() => setSearch('')}><Search size={14} /> Search slides</button>
              <hr className="presentation-more-sep" />
              <button className="presentation-more-item" onClick={exportPng}><Image size={14} /> Slide → PNG</button>
              <button className="presentation-more-item" onClick={exportHtml}><Download size={14} /> Deck → HTML</button>
              <button className="presentation-more-item" onClick={copyLink}><Link2 size={14} /> Copy slide link</button>
              <hr className="presentation-more-sep" />
              <button className="presentation-more-item" onClick={() => setSound((v) => !v)}>{sound ? <Volume2 size={14} /> : <VolumeX size={14} />} Advance sound{sound && ' ✓'}</button>
              <button className="presentation-more-item" onClick={() => setCaption((v) => !v)}><Captions size={14} /> Caption{caption && ' ✓'}</button>
              <button className="presentation-more-item" onClick={() => setStatsOpen((v) => !v)}><BarChart3 size={14} /> Stats & options</button>
              <button className="presentation-more-item" onClick={() => setShowHelp((v) => !v)}><Keyboard size={14} /> Shortcuts (?)</button>
            </div>
          )}
        </div>
        <button className="presentation-btn" onClick={toggleFullscreen} title="Fullscreen (F)">{isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        <button className="presentation-btn" onClick={onClose} title="Exit (Esc)"><X size={16} /></button>
      </div>

      {overview ? (
        <div className="presentation-grid">
          {slides.map((_, i) => (
            <button key={i} className={`presentation-thumb${i === currentSlide ? ' is-active' : ''}`} onClick={() => { goTo(i); setOverview(false); }} aria-label={`Slide ${i + 1}`}>
              {renderSlide(i, true)}<span className="presentation-thumb-no">{i + 1}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="presentation-stage" ref={stageRef}>
          <div key={currentSlide} className="presentation-slide-wrap">{renderSlide(currentSlide)}</div>
        </div>
      )}

      {!overview && !blank && currentSlide < slides.length - 1 && (
        <div className="presentation-peek" aria-hidden><span className="presentation-peek-label">Next</span>{renderSlide(currentSlide + 1, true)}</div>
      )}

      <div className="presentation-nav">
        <button className="presentation-nav-btn is-edge" onClick={() => goTo(0)} disabled={currentSlide === 0} aria-label="First"><SkipBack size={18} /></button>
        <button className="presentation-nav-btn" onClick={goPrev} disabled={currentSlide === 0 && frag === 0} aria-label="Previous"><ChevronLeft size={22} /></button>
        <div className="presentation-dots" role="tablist">
          {slides.map((_, i) => <button key={i} className={`presentation-dot${i === currentSlide ? ' is-active' : ''}${sections[i] && i > 0 ? ' is-section' : ''}`} onClick={() => goTo(i)} role="tab" title={parsed[i]?.title} aria-label={parsed[i]?.title || `Slide ${i + 1}`} aria-selected={i === currentSlide} />)}
        </div>
        <button className="presentation-nav-btn" onClick={goNext} disabled={currentSlide === slides.length - 1 && frag >= fragCount} aria-label="Next"><ChevronRight size={22} /></button>
        <button className="presentation-nav-btn is-edge" onClick={() => goTo(slides.length - 1)} disabled={currentSlide === slides.length - 1} aria-label="Last"><SkipForward size={18} /></button>
      </div>

      <div className="mv-sr-only" role="status">
        {`Slide ${currentSlide + 1} of ${slides.length}${parsed[currentSlide]?.title ? ` — ${parsed[currentSlide].title}` : ''}`}
      </div>

      <div className="presentation-footer">
        <span>{deckTitle}</span>
        <span className="presentation-footer-meta">
          {autofit && <em>fit</em>}{incremental && <em>reveal</em>}{transition !== 'slide' && <em>{transition}</em>}{aspect !== '16x9' && <em>{aspect === '4x3' ? '4:3' : '16:10'}</em>}
          {Math.round(pct)}% · {readMin} min read · markview.ai
        </span>
      </div>

      <p className="presentation-hint">← → navigate · O overview · ? shortcuts</p>

      {notesOpen && (
        <div className="presentation-notes">
          <h4>Speaker notes</h4>
          <p>{parsed[currentSlide]?.notes || 'No notes for this slide. Add a blockquote starting "Note:" in your markdown.'}</p>
        </div>
      )}

      {search != null && (
        <div className="presentation-search">
          <Search size={15} />
          <input autoFocus value={search} placeholder="Search slides…" onChange={(e) => { setSearch(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && searchMatches.length) { const nx = searchMatches.find((m) => m > currentSlide) ?? searchMatches[0]; goTo(nx); } }} />
          <span>{search ? `${searchMatches.length} match${searchMatches.length === 1 ? '' : 'es'}` : ''}</span>
        </div>
      )}

      {numBuf && <div className="presentation-numbuf">→ {numBuf}</div>}
      {hint && <div className="presentation-firsthint">Press <kbd>?</kbd> for shortcuts</div>}
      {blank && <div className={`presentation-blank is-${blank}`} onClick={() => setBlank(null)} />}

      {toc && (
        <div className="presentation-help" onClick={() => setToc(false)}>
          <div className="presentation-help-card presentation-toc" onClick={(e) => e.stopPropagation()}>
            <h3>Contents</h3>
            <ol>{parsed.map((p, i) => <li key={i} className={i === currentSlide ? 'is-active' : ''}><button onClick={() => { goTo(i); setToc(false); }}><span>{i + 1}</span>{p.title}</button></li>)}</ol>
          </div>
        </div>
      )}

      {caption && (
        <div className="presentation-caption"><strong>{deckTitle}</strong>{kickers[currentSlide] && <span> · {kickers[currentSlide]}</span>}</div>
      )}

      {statsOpen && (
        <div className="presentation-help" onClick={() => setStatsOpen(false)}>
          <div className="presentation-help-card presentation-stats" onClick={(e) => e.stopPropagation()}>
            <h3>Deck stats & options</h3>
            <div className="presentation-stat-grid">
              <div><b>{slides.length}</b><span>slides</span></div>
              <div><b>{sections.filter(Boolean).length}</b><span>sections</span></div>
              <div><b>{totalWords.toLocaleString()}</b><span>words</span></div>
              <div><b>{readMin}</b><span>min read</span></div>
            </div>
            <div className="presentation-opts">
              <button className={agenda ? 'is-on' : ''} onClick={() => setAgenda((v) => !v)}>Agenda slide</button>
              <button className={endSlide ? 'is-on' : ''} onClick={() => setEndSlide((v) => !v)}>Thank-you slide</button>
              <button className={sectionHue ? 'is-on' : ''} onClick={() => setSectionHue((v) => !v)}>Per-section accent</button>
              <button className={autofit ? 'is-on' : ''} onClick={() => setAutofit((v) => !v)}>Auto-fit text</button>
            </div>
          </div>
        </div>
      )}

      {showHelp && (
        <div className="presentation-help" onClick={() => setShowHelp(false)}>
          <div className="presentation-help-card" onClick={(e) => e.stopPropagation()}>
            <h3>Keyboard shortcuts</h3>
            <dl>
              {[
                ['→ Space', 'Next / reveal'], ['←', 'Previous'], ['1–9 ↵', 'Jump to slide'], ['Home End', 'First / last'],
                ['O', 'Overview'], ['G', 'Contents'], ['/', 'Search'],
                ['S', 'Speaker notes'], ['F', 'Fullscreen'], ['A', 'Auto-fit'],
                ['T', 'Timer'], ['+ −', 'Time target'], ['I', 'Incremental'],
                ['B / W', 'Blank black / white'], ['M', 'Theme'], ['R', 'Aspect'], ['X', 'Transition'],
                ['? H', 'This help'], ['Esc', 'Back / exit'],
              ].map(([key, desc]) => <div key={key}><dt>{key}</dt><dd>{desc}</dd></div>)}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
