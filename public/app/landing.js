// The hero demo: a scripted loop (launcher clicked, panel opens, face picked, message typed, Send, then the same message
// lands in the inbox and in Slack and email). No libraries. Pauses on hover or focus; with reduced motion it shows the end state.
const demo = document.getElementById('demo');
if (demo) {
  const $ = (id) => document.getElementById(id);
  const browser = demo.querySelector('.browser'), page = demo.querySelector('.page');
  const cursor = $('d-cursor'), faces = [...$('d-faces').children], word = $('d-word'), typed = $('d-typed'), text = $('d-text'), send = $('d-send'), launch = $('d-launch');
  const WORDS = ['Awful', 'Poor', 'Okay', 'Good', 'Love it'];
  const MESSAGE = 'Love the kente stole. Checkout was slow on MTN data though.';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = false, running = true;

  const sleep = async (ms) => { let t = 0; while (t < ms) { await new Promise((r) => setTimeout(r, 50)); if (!paused) t += 50; } };
  const set = (...c) => c.forEach((x) => demo.classList.add(x));
  const clear = () => {
    demo.classList.remove('s-cursor', 's-open', 's-sent', 's-inbox', 's-notif', 's-mail');
    faces.forEach((f) => f.classList.remove('on')); word.textContent = ''; typed.textContent = ''; text.classList.remove('focus'); typed.classList.remove('caret');
    send.classList.add('dim'); send.classList.remove('press'); send.textContent = 'Send';
  };
  const at = (el, dx = 0.5, dy = 0.5) => { const a = page.getBoundingClientRect(), b = el.getBoundingClientRect(); return `translate(${b.left - a.left + b.width * dx}px, ${b.top - a.top + b.height * dy}px)`; };
  const move = async (el, dx, dy) => { cursor.style.transform = at(el, dx, dy); await sleep(750); };
  const click = async () => { cursor.classList.remove('click'); void cursor.getBoundingClientRect(); cursor.classList.add('click'); await sleep(260); };

  function finalState() {
    clear();
    set('s-open', 's-sent', 's-inbox', 's-notif', 's-mail');
    faces[4].classList.add('on');
    $('d-panel').querySelector('.thanks circle').style.strokeDasharray = 'none';
    $('d-panel').querySelector('.thanks path').style.strokeDasharray = 'none';
  }

  async function play() {
    clear();
    cursor.style.transform = `translate(${page.clientWidth * 0.45}px, ${page.clientHeight * 0.3}px)`;
    await sleep(600); set('s-cursor'); await sleep(500);
    await move(launch); await click(); set('s-open'); await sleep(700);
    await move(faces[4]); await click(); faces[4].classList.add('on'); word.textContent = WORDS[4]; await sleep(500);
    await move(text, 0.3, 0.4); await click(); text.classList.add('focus'); typed.classList.add('caret');
    for (let i = 1; i <= MESSAGE.length; i++) { typed.textContent = MESSAGE.slice(0, i); if (i === 1) send.classList.remove('dim'); await sleep(34); }
    await sleep(500);
    await move(send, 0.5, 0.5); send.classList.add('press'); await click(); send.textContent = 'Sending…'; await sleep(600);
    set('s-sent'); await sleep(900);
    set('s-inbox'); await sleep(900);
    set('s-notif'); await sleep(800);
    set('s-mail'); demo.classList.remove('s-cursor');
    await sleep(4200);
    demo.style.opacity = '0'; await sleep(450); clear(); demo.style.opacity = ''; await sleep(500);
  }

  if (still) finalState();
  else {
    demo.style.transition = 'opacity .4s';
    demo.addEventListener('pointerenter', () => { paused = true; });
    demo.addEventListener('pointerleave', () => { paused = false; });
    demo.addEventListener('focusin', () => { paused = true; });
    demo.addEventListener('focusout', () => { paused = false; });
    // only run while it is on screen, and stop for good if the tab is hidden for a long time
    const io = new IntersectionObserver((e) => { running = e[0].isIntersecting; }, { threshold: 0.2 });
    io.observe(demo);
    (async () => { for (;;) { while (!running || document.hidden) await sleep(300); await play(); } })();
    window.__demoFrame = (name) => { paused = true; clear(); const steps = { open: ['s-open'], typed: ['s-open'], sent: ['s-open', 's-sent', 's-inbox'], done: ['s-open', 's-sent', 's-inbox', 's-notif', 's-mail'] }[name] || []; set(...steps); if (name === 'typed') { faces[4].classList.add('on'); word.textContent = WORDS[4]; typed.textContent = MESSAGE; send.classList.remove('dim'); } };
  }
}

// the handwritten hint points at the real widget; it goes away once you scroll or after a while
const hint = document.querySelector('.tryit span');
if (hint) {
  const hide = () => { hint.style.transition = 'opacity .4s'; hint.style.opacity = '0'; };
  addEventListener('scroll', () => { if (scrollY > 240) hide(); }, { passive: true });
  setTimeout(hide, 12000);
}
