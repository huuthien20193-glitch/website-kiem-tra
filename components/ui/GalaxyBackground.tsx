'use client';

import { useEffect, useRef } from 'react';

type Star = {
  x: number;
  y: number;
  z: number;
  size: number;
  hue: number;
  speed: number;
  phase: number;
};

/**
 * Canvas "thiên hà" sống cho trang đăng nhập.
 * - Trường sao xoay chậm kiểu disk thiên hà.
 * - Khi di chuyển chuột, thiên hà xoay + di chuyển theo (parallax); khi scroll, trôi.
 * - Tôn trọng prefers-reduced-motion.
 */
export function GalaxyBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = 1;
    let time = 0;
    let frame = 0;
    let scroll = 0;
    let scrollTarget = window.scrollY;

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const starCount = reduceMotion ? 260 : 700;

    type ShootingStar = { x: number; y: number; vx: number; vy: number; life: number; len: number; hue: number };
    let shootingStars: ShootingStar[] = [];
    let shootingTimer = 40;

    type Planet = {
      orbitScale: number;
      phase: number;
      speed: number;
      r: number;
      hue: number;
      sat: number;
      light: number;
      ring?: boolean;
      ringTilt?: number;
    };

    // Các hành tinh trong thiên hà — quỹ đạo elip quanh nhân, shading + halo + vành.
    const planets: Planet[] = [
      { orbitScale: 0.58, phase: 0.35, speed: 0.11, r: 6, hue: 28, sat: 72, light: 55, ring: true, ringTilt: -0.5 },
      { orbitScale: 0.42, phase: 1.7, speed: 0.15, r: 4, hue: 200, sat: 62, light: 62 },
      { orbitScale: 0.78, phase: 3.1, speed: 0.08, r: 5, hue: 330, sat: 55, light: 65 },
      { orbitScale: 0.9, phase: 4.4, speed: 0.06, r: 7, hue: 212, sat: 58, light: 52, ring: true, ringTilt: 0.45 },
      { orbitScale: 0.66, phase: 5.4, speed: 0.1, r: 3.5, hue: 45, sat: 65, light: 62 },
      { orbitScale: 1.02, phase: 2.4, speed: 0.045, r: 8, hue: 170, sat: 60, light: 55 },
    ];

    const makeStar = (): Star => {
      // Thiên hà xoắn ốc: sao dồn vào nhân + ba nhánh xoắn + scatter.
      const armCount = 3;
      const armSpread = 0.3;
      const armIndex = Math.floor(Math.random() * armCount);
      const armOffset = (armIndex / armCount) * Math.PI * 2;
      const inCore = Math.random() < 0.2;

      let radius: number;
      let angle: number;
      if (inCore) {
        // Nhân sáng dày ở trung tâm.
        radius = Math.pow(Math.random(), 2) * 0.16;
        angle = Math.random() * Math.PI * 2;
      } else {
        radius = 0.08 + Math.pow(Math.random(), 0.6) * 0.92;
        angle = armOffset + radius * 3.4 + (Math.random() - 0.5) * armSpread * (0.4 + radius);
      }

      const hueRoll = Math.random();
      const armShift = armIndex === 1 ? 22 : armIndex === 2 ? 48 : 0;
      return {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.72, // disk hơi tròn bầu
        z: Math.random() * 1 + 0.15,
        size: Math.random() * 1.4 + 0.25 + (inCore ? 0.35 : 0),
        hue:
          hueRoll < 0.45 ? 170 + Math.random() * 45 + armShift * 0.3 : hueRoll < 0.75 ? 255 + Math.random() * 30 : 195 + Math.random() * 20,
        speed: Math.random() * 0.5 + 0.3,
        phase: Math.random() * Math.PI * 2,
      };
    };

    const stars: Star[] = Array.from({ length: starCount }, makeStar);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onMouseMove = (event: MouseEvent) => {
      pointer.tx = (event.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.ty = (event.clientY / Math.max(1, height) - 0.5) * 2;
    };
    const onScroll = () => {
      scrollTarget = window.scrollY;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    const render = () => {
      time += reduceMotion ? 0 : 0.0016;
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      scroll += (scrollTarget - scroll) * 0.05;

      // Nền không gian sâu.
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, width, height);

      // Nebula: lớp sáng nhẹ, hơi lệch theo chuột.
      const cx = width * 0.5 + pointer.x * 30;
      const cy = height * 0.5 + pointer.y * 22 - scroll * 0.02;
      const baseRadius = Math.max(width, height) * 0.55;
      const nebula = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius);
      nebula.addColorStop(0, 'rgba(16,185,129,0.10)');
      nebula.addColorStop(0.32, 'rgba(13,148,136,0.06)');
      nebula.addColorStop(0.55, 'rgba(99,102,241,0.05)');
      nebula.addColorStop(1, 'transparent');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, width, height);

      // Core glow: nhân sáng ấm ở trung tâm.
      const spreadXPreview = Math.min(width * 0.52, height * 0.9);
      const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, spreadXPreview * 0.2);
      coreGlow.addColorStop(0, 'rgba(255, 240, 210, 0.16)');
      coreGlow.addColorStop(0.5, 'rgba(255, 210, 150, 0.06)');
      coreGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      // Khi di chuyển chuột/scroll, thiên hà xoay + lệch.
      const angle = time + pointer.x * 0.22 + scroll * -0.0004;
      const shiftX = pointer.x * 42 + scroll * 0.04;
      const shiftY = pointer.y * 34 - scroll * 0.06;
      const spreadX = Math.min(width * 0.52, height * 0.9);
      const spreadY = spreadX * 0.72;

      for (const star of stars) {
        // Sao xoay quanh tâm theo tốc độ riêng; mật độ core cao hơn.
        const spin = time * star.speed * 0.65 + star.phase * 0.15;
        const rx = star.x;
        const ry = star.y;
        // Xoay điểm quanh tâm.
        const cosA = Math.cos(angle + spin);
        const sinA = Math.sin(angle + spin);
        const px = rx * cosA - ry * sinA;
        const py = rx * sinA + ry * cosA;

        const depthScale = 0.7 + star.z * 0.6;
        const screenX = cx - pointer.x * 14 + px * spreadX * depthScale * 0.5 + shiftX * (1 - star.z * 0.5);
        const screenY = cy - pointer.y * 10 + py * spreadY * depthScale * 0.5 + shiftY * (1 - star.z * 0.5);

        const twinkle = reduceMotion ? 1 : 0.55 + Math.sin(time * 30 + star.phase) * 0.45;
        const alpha = Math.min(1, (0.35 + star.z * 0.65) * twinkle);
        const size = star.size * (0.5 + star.z * 0.7);

        ctx.beginPath();
        ctx.arc(screenX, screenY, size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${star.hue}, 85%, ${72 + star.z * 12}%, ${alpha})`;
        ctx.fill();

        // Vệt sáng mờ cho sao sáng hơn khi di chuyển nhanh.
        if (star.size > 1.15) {
          ctx.beginPath();
          ctx.arc(screenX, screenY, size * 2.4, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${star.hue}, 85%, 80%, ${alpha * 0.08})`;
          ctx.fill();
        }
      }

      // Planets: các hành tinh xoay quanh nhân, shading + halo + vành (Saturn...), phản ứng nhẹ với chuột/scroll.
      const planetCx = cx + shiftX * 0.25;
      const planetCy = cy + shiftY * 0.25;
      for (const planet of planets) {
        const ang = time * planet.speed + planet.phase + pointer.x * 0.06 - scroll * 0.00015;
        const orbitRadiusX = spreadX * planet.orbitScale * 0.5;
        const orbitRadiusY = spreadY * planet.orbitScale * 0.5;
        const px = planetCx + Math.cos(ang) * orbitRadiusX;
        const py = planetCy + Math.sin(ang) * orbitRadiusY;
        const radius = planet.r * (0.85 + planet.orbitScale * 0.12);

        // Vành phía sau cơ thể (mặt trước vẽ trùm lên trên).
        if (planet.ring) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(planet.ringTilt ?? -0.4);
          ctx.scale(1, 0.3);
          ctx.beginPath();
          ctx.arc(0, 0, radius * 1.75, 0, Math.PI * 2);
          ctx.strokeStyle = `hsla(${planet.hue + 18}, 55%, 78%, 0.45)`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }

        // Halo nhẹ quanh hành tinh.
        const halo = ctx.createRadialGradient(px, py, radius * 0.5, px, py, radius * 2.2);
        halo.addColorStop(0, `hsla(${planet.hue}, 80%, ${planet.light + 15}%, 0.18)`);
        halo.addColorStop(1, 'transparent');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(px, py, radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Cơ thể hành tinh với shading từ một light source.
        const body = ctx.createRadialGradient(
          px - radius * 0.4,
          py - radius * 0.4,
          radius * 0.12,
          px,
          py,
          radius * 1.1,
        );
        body.addColorStop(0, `hsla(${planet.hue}, ${planet.sat}%, ${Math.min(92, planet.light + 28)}%, 1)`);
        body.addColorStop(0.45, `hsla(${planet.hue}, ${planet.sat}%, ${planet.light}%, 1)`);
        body.addColorStop(1, `hsla(${planet.hue}, ${planet.sat}%, ${Math.max(12, planet.light - 30)}%, 1)`);
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();

        // Vành phía trước + phần shadow trên 1/4.
        if (planet.ring) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(planet.ringTilt ?? -0.4);
          ctx.scale(1, 0.3);
          ctx.beginPath();
          ctx.arc(0, 0, radius * 1.75, -0.15, Math.PI - 0.1);
          ctx.strokeStyle = `hsla(${planet.hue + 18}, 55%, 85%, 0.55)`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Shooting stars: sao băng lướt qua thiên hà khi di chuyển chuột + không gian.
      if (!reduceMotion) {
        shootingTimer -= 1;
        if (shootingTimer <= 0) {
          shootingTimer = 80 + Math.random() * 200;
          const speed = 5 + Math.random() * 5;
          const slope = 0.35 + Math.random() * 0.45;
          shootingStars.push({
            x: Math.random() * width * 0.7,
            y: Math.random() * height * 0.45,
            vx: speed,
            vy: speed * slope,
            life: 1,
            len: 60 + Math.random() * 90,
            hue: 175 + Math.random() * 70,
          });
        }
        shootingStars = shootingStars.filter((star) => star.life > 0);
        for (const star of shootingStars) {
          star.x += star.vx;
          star.y += star.vy;
          star.life -= 0.018;
          const mag = Math.sqrt(star.vx * star.vx + star.vy * star.vy) || 1;
          const tx = star.x - (star.vx * star.len) / mag;
          const ty = star.y - (star.vy * star.len) / mag;
          const grad = ctx.createLinearGradient(star.x, star.y, tx, ty);
          grad.addColorStop(0, `hsla(${star.hue}, 90%, 85%, ${Math.max(0, star.life) * 0.85})`);
          grad.addColorStop(1, 'transparent');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(star.x, star.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
      }

      frame = window.requestAnimationFrame(render);
    };

    frame = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 size-full" />;
}
