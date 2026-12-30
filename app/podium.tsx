"use client";

import { useEffect, useRef } from "react";

type Leader = { name: string; points: number };
const order = [1, 0, 2];
const delays = [430, 740, 180];

export default function Podium({ leaders }: { leaders: Leader[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const replay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = stage.current!;
    const button = replay.current!;
    const canvas = root.querySelector("canvas")!;
    const blocks = Array.from(root.querySelectorAll("article"));
    const scores = blocks.map(el => el.querySelector("output")!);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let fade: Animation | undefined;

    function stop() {
      cancelAnimationFrame(frame);
      root.getAnimations({ subtree: true }).forEach(a => a.cancel());
      canvas.width = 0;
      scores.forEach((el, i) => { el.value = String(leaders[order[i]].points); });
    }

    function play() {
      stop();
      if (motion.matches) return;
      const start = performance.now();
      const draw = confetti(canvas);
      blocks.forEach((el, i) => {
        el.animate([
          { transform: "translateY(105px)", opacity: 0, easing: "cubic-bezier(.2,.8,.25,1)" },
          { transform: "translateY(-5px)", opacity: 1, offset: .66, easing: "ease-in-out" },
          { transform: "none", opacity: 1 },
        ], { delay: delays[i], duration: i === 1 ? 870 : 740, fill: "backwards" });
      });
      function tick(now: number) {
        const elapsed = now - start;
        scores.forEach((el, i) => {
          const fraction = Math.min(1, Math.max(0, (elapsed - delays[i]) / 740));
          const value = String(Math.round(leaders[order[i]].points * (1 - (1 - fraction) ** 3)));
          if (el.value !== value) el.value = value;
        });
        if (elapsed >= 1330) draw(elapsed - 1330);
        if (elapsed < 4800) frame = requestAnimationFrame(tick);
        else canvas.width = 0;
      }
      tick(start);
    }

    function restart() {
      if (motion.matches) return;
      const opacity = getComputedStyle(root).opacity;
      fade?.cancel();
      const current = root.animate([{ opacity }, { opacity: 0 }], { duration: 160, fill: "forwards" });
      fade = current;
      current.onfinish = () => { if (fade === current) play(); };
    }

    // Defer until mounted so a discarded Strict Mode effect cannot consume the reveal.
    frame = requestAnimationFrame(() => {
      try {
        if (sessionStorage.getItem("podium-2026")) return;
        sessionStorage.setItem("podium-2026", "seen");
      } catch { /* Storage may be blocked. Replay still works. */ }
      play();
    });
    button.addEventListener("click", restart);
    motion.addEventListener("change", stop);
    return () => {
      button.removeEventListener("click", restart);
      motion.removeEventListener("change", stop);
      stop();
    };
  }, [leaders]);

  return <section className="stadium ceremony" aria-label="Final podium">
    <div className="frame ceremony-tools">USA / Canada / Mexico<button ref={replay} type="button">↻ Replay</button></div>
    <div className="stage" ref={stage}>
      <canvas aria-hidden="true" />
      <div className="podium">{order.map(i => (
        <article key={i}>
          <strong>{i + 1}</strong><span>{leaders[i].name}</span>
          <b><span className="sr-only">{leaders[i].points}</span><output aria-hidden="true">{leaders[i].points}</output> PTS</b>
        </article>
      ))}</div>
    </div>
  </section>;
}

function confetti(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const scale = Math.min(devicePixelRatio, 1.5);
  canvas.width = w * scale;
  canvas.height = h * scale;
  ctx?.scale(scale, scale);
  const random = Math.random;
  const pieces = Array.from({ length: w < 600 ? 85 : 170 }, (_, i) => ({
    side: i % 2 ? 1 : -1, delay: random() ** 2 * 400, life: 1950 + random() * 1100,
    height: h * (.52 + random() * .24), speed: w * (random() * .43 - .14),
    phase: random() * Math.PI * 2, spin: random() * 9 + 5, size: 4 + random() * 5,
    color: ["#ffd039", "#fff5bc", "#ffdb64"][i % 3],
  }));
  return (time: number) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    for (const p of pieces) {
      const u = (time - p.delay) / p.life;
      if (u < 0 || u >= 1) continue;
      const angle = u * p.spin + p.phase;
      const fall = Math.max(0, (u - .26) / .74);
      const x = w / 2 + p.side * (Math.min(w * .29, 212) + p.speed * (1 - Math.exp(-4 * u)));
      const y = .78 * h - p.height * (1 - Math.max(0, 1 - u / .26) ** 2) + fall ** 1.42 * (p.height + .33 * h);
      ctx.save();
      ctx.translate(x + Math.sin(angle * 1.35) * 34 * Math.min(1, u * 4), y + Math.cos(angle * 2) * 8);
      ctx.rotate(angle * p.side * 1.6);
      ctx.globalAlpha = Math.min(1, (1 - u) * 6);
      ctx.fillStyle = p.color;
      const width = p.size * (.22 + .78 * Math.abs(Math.sin(angle * 2.5)));
      ctx.fillRect(-width / 2, -p.size, width, p.size * 1.85);
      ctx.restore();
    }
  };
}
