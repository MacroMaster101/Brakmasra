"use client";

import { useEffect, useRef } from "react";

const HEIGHT = 170;
const GRAVITY = 260;
const REACH = 46;

type Bulb = { x: number; y: number; red: boolean; phase: number; angle: number; speed: number; flare: number; rest: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; span: number; red: boolean };

/** A string of glass bulbs under the announcement bar. Bulbs twinkle, now and then one pops and
    drops sparks, and they swing away from the pointer. Purely visual, so it never takes a click. */
export function ChristmasLights() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const root = document.documentElement;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let size = 1;
    let swags = 1;
    let sag = 12;
    let bulbs: Bulb[] = [];
    let sparks: Spark[] = [];
    let frame = 0;
    let last = 0;
    let visible = true;
    let nextPop = 1;
    let clock = 0;

    const layout = () => {
      width = canvas.clientWidth;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = HEIGHT * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const small = width < 992;
      size = small ? 0.78 : 1;
      sag = small ? 7 : 12;
      swags = Math.max(2, Math.round(width / (small ? 190 : 300)));
      const span = width / swags;
      const each = Math.max(3, Math.round(span / (small ? 38 : 46)));
      bulbs = Array.from({ length: swags * each }, (_, index) => {
        const along = ((index % each) + 0.5) / each;
        return {
          x: (Math.floor(index / each) + along) * span,
          y: 1 + 4 * sag * along * (1 - along),
          red: index % 2 === 0,
          phase: (index * 2.4) % (Math.PI * 2),
          angle: 0, speed: 0, flare: 0, rest: 0,
        };
      });
      // Leave room for the Santa hat on the logo.
      const logo = canvas.parentElement?.querySelector(".brand span")?.getBoundingClientRect();
      const hat = logo ? logo.left - canvas.getBoundingClientRect().left + 3 : -100;
      bulbs = bulbs.filter(({ x }) => Math.abs(x - hat) > 26 * size);
    };

    const tip = (bulb: Bulb) => ({ x: bulb.x + Math.sin(bulb.angle) * 11 * size, y: bulb.y + Math.cos(bulb.angle) * 11 * size });

    const pop = (bulb: Bulb, amount: number) => {
      const from = tip(bulb);
      bulb.flare = 1;
      bulb.rest = 1.1;
      for (let index = 0; index < amount && sparks.length < 90; index += 1) {
        const turn = Math.random() * Math.PI * 2;
        const force = 30 + Math.random() * 70;
        const span = 0.5 + Math.random() * 0.6;
        sparks.push({ ...from, vx: Math.cos(turn) * force, vy: Math.sin(turn) * force - 25, life: span, span, red: bulb.red || index % 3 === 0 });
      }
    };

    const star = (x: number, y: number, reach: number) => {
      ctx.beginPath();
      for (let point = 0; point < 8; point += 1) {
        const turn = (point * Math.PI) / 4;
        const length = point % 2 ? reach * 0.13 : reach;
        ctx.lineTo(x + Math.cos(turn) * length, y + Math.sin(turn) * length);
      }
      ctx.closePath();
      ctx.fill();
    };

    const draw = () => {
      const light = root.dataset.theme === "light";
      const wire = light ? "#3a3a40" : "#77777f";
      ctx.clearRect(0, 0, width, HEIGHT);
      ctx.strokeStyle = wire;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      for (let index = 0; index < swags; index += 1) {
        const span = width / swags;
        ctx.quadraticCurveTo((index + 0.5) * span, 1 + sag * 2, (index + 1) * span, 1);
      }
      ctx.stroke();

      for (const bulb of bulbs) {
        // A bright pulse runs along the wire over the steady twinkle.
        const pulse = Math.max(0, 1 - Math.abs(((clock * 260) % (width + 700)) - bulb.x) / 90);
        const glow = Math.min(1, 0.42 + 0.3 * Math.sin(clock * 1.9 + bulb.phase) + pulse * 0.5 + bulb.flare);
        const colour = bulb.red ? "226, 32, 48" : light ? "120, 120, 132" : "255, 250, 240";
        const end = tip(bulb);
        const radius = (15 + bulb.flare * 16) * size;
        const halo = ctx.createRadialGradient(end.x, end.y, 1, end.x, end.y, radius);
        halo.addColorStop(0, `rgba(${colour}, ${(light && !bulb.red ? 0.28 : 0.6) * glow})`);
        halo.addColorStop(1, `rgba(${colour}, 0)`);
        ctx.fillStyle = halo;
        ctx.fillRect(end.x - radius, end.y - radius, radius * 2, radius * 2);

        ctx.save();
        ctx.translate(bulb.x, bulb.y);
        ctx.rotate(-bulb.angle);
        ctx.scale(size, size);
        ctx.fillStyle = wire;
        ctx.fillRect(-2.4, 0, 4.8, 5);
        ctx.beginPath();
        ctx.moveTo(-2.4, 5);
        ctx.bezierCurveTo(-7, 9, -4.6, 16, 0, 19);
        ctx.bezierCurveTo(4.6, 16, 7, 9, 2.4, 5);
        ctx.closePath();
        const glass = ctx.createRadialGradient(0, 11, 0.5, 0, 11, 8);
        glass.addColorStop(0, bulb.red ? `rgb(255, ${70 + glow * 130}, ${70 + glow * 120})` : "#fff");
        glass.addColorStop(1, bulb.red ? (light ? "#a30d18" : "#b91b28") : light ? "#d6d6de" : `rgba(236, 236, 242, ${0.55 + glow * 0.45})`);
        ctx.fillStyle = glass;
        ctx.fill();
        if (light && !bulb.red) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = "#85858f";
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
        ctx.beginPath();
        ctx.ellipse(-2, 9.5, 0.9, 2.2, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (bulb.flare > 0.05) {
          ctx.fillStyle = light ? `rgba(200, 24, 38, ${bulb.flare})` : `rgba(255, 255, 255, ${bulb.flare})`;
          star(end.x, end.y, (7 + bulb.flare * 13) * size);
        }
      }

      ctx.lineCap = "round";
      for (const spark of sparks) {
        const fade = spark.life / spark.span;
        ctx.lineWidth = 0.8 + fade * 1.8;
        ctx.strokeStyle = spark.red ? `rgba(${light ? "200, 24, 38" : "255, 84, 92"}, ${fade})` : `rgba(${light ? "70, 70, 80" : "255, 255, 255"}, ${fade})`;
        ctx.beginPath();
        ctx.moveTo(spark.x, spark.y);
        ctx.lineTo(spark.x - spark.vx * 0.06, spark.y - spark.vy * 0.06);
        ctx.stroke();
        ctx.fillStyle = spark.red ? `rgba(226, 32, 48, ${fade * 0.22})` : `rgba(${light ? "70, 70, 80" : "255, 255, 255"}, ${fade * 0.16})`;
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, 2 + fade * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const passed = now - last;
      if (passed < 24) return;
      last = now;
      const time = Math.min(passed / 1000, 0.05);
      clock += time;
      nextPop -= time;
      if (nextPop <= 0 && bulbs.length) {
        pop(bulbs[Math.floor(Math.random() * bulbs.length)], 16);
        nextPop = 1.3 + Math.random() * 1.7;
      }
      for (const bulb of bulbs) {
        const breeze = Math.sin(clock * 1.2 + bulb.phase) * 0.07;
        bulb.speed += ((breeze - bulb.angle) * 38 - bulb.speed * 2.6) * time;
        bulb.angle = Math.max(-1.1, Math.min(1.1, bulb.angle + bulb.speed * time));
        bulb.flare = Math.max(0, bulb.flare - time * 1.9);
        bulb.rest = Math.max(0, bulb.rest - time);
      }
      for (const spark of sparks) {
        spark.vy += GRAVITY * time;
        spark.x += spark.vx * time;
        spark.y += spark.vy * time;
        spark.life -= time;
      }
      sparks = sparks.filter(({ life }) => life > 0);
      draw();
    };

    const restart = () => {
      cancelAnimationFrame(frame);
      if (still.matches) {
        sparks = [];
        draw();
      } else if (visible && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    };

    const nudge = (event: PointerEvent) => {
      if (still.matches || !visible) return;
      const box = canvas.getBoundingClientRect();
      const y = event.clientY - box.top;
      if (y < -REACH || y > REACH * 2) return;
      for (const bulb of bulbs) {
        const gap = Math.hypot(event.clientX - box.left - bulb.x, y - bulb.y - 10);
        if (gap > REACH) continue;
        bulb.speed += Math.max(-40, Math.min(40, event.movementX)) * 0.09 * (1 - gap / REACH);
        if (!bulb.rest) pop(bulb, 9);
      }
    };

    const resize = new ResizeObserver(() => { layout(); draw(); });
    const theme = new MutationObserver(draw);
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; restart(); });
    layout();
    canvas.dataset.lit = "true";
    resize.observe(canvas);
    theme.observe(root, { attributeFilter: ["data-theme"] });
    seen.observe(canvas);
    still.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    window.addEventListener("pointermove", nudge, { passive: true });
    restart();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
      seen.disconnect();
      still.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
      window.removeEventListener("pointermove", nudge);
    };
  }, []);

  return <canvas className="christmas-lights" ref={ref} aria-hidden="true" />;
}
