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
  bright: boolean;
};

type AmbientStar = {
  x: number;
  y: number;
  r: number;
  hue: number;
  speed: number;
  phase: number;
  vx: number;
  vy: number;
};

type GalaxyBackgroundProps = {
  /**
   * - `hero`: Thiên hà xoắn ốc đầy đủ (nhân sáng, tinh vân đa lớp, hành tinh có vành,
   *   chòm sao nối nhẹ, sao băng) dành cho trang đăng nhập / trang lỗi.
   * - `ambient`: Bầu trời sao & tinh vân cực quang dịu nhẹ, không gây rối mắt khi làm bài
   *   hay quản lý đề; tự thích ứng giữa giao diện Sáng và Tối.
   */
  variant?: 'hero' | 'ambient';
  className?: string;
};

/**
 * Canvas không gian vũ trụ sống động cho THTEDUexam.
 * - Tôn trọng prefers-reduced-motion và tự tạm dừng khi tab bị ẩn để tiết kiệm pin/CPU.
 */
export function GalaxyBackground({ variant = 'hero', className }: GalaxyBackgroundProps) {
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
    let isVisible = !document.hidden;

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const isDarkTheme = () => document.documentElement.classList.contains('dark');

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

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (variant === 'ambient') {
      const count = reduceMotion ? 45 : 95;
      const ambientStars: AmbientStar[] = Array.from({ length: count }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.45 + 0.35,
        hue: [195, 225, 260, 175, 295][Math.floor(Math.random() * 5)],
        speed: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        vx: (Math.random() - 0.5) * 0.00008,
        vy: -0.00004 - Math.random() * 0.00008,
      }));

      const renderAmbient = () => {
        if (isVisible) {
          time += reduceMotion ? 0 : 0.008;
          pointer.x += (pointer.tx - pointer.x) * 0.03;
          pointer.y += (pointer.ty - pointer.y) * 0.03;

          const dark = isDarkTheme();
          ctx.clearRect(0, 0, width, height);

          // Lớp tinh vân cực quang mềm ở hai góc chéo.
          const ox1 = width * 0.14 + Math.sin(time * 0.35) * 35 + pointer.x * 18;
          const oy1 = height * 0.12 + Math.cos(time * 0.3) * 24 + pointer.y * 14;
          const g1 = ctx.createRadialGradient(ox1, oy1, 0, ox1, oy1, Math.max(width, height) * 0.55);
          if (dark) {
            g1.addColorStop(0, 'rgba(99, 102, 241, 0.16)');
            g1.addColorStop(0.45, 'rgba(139, 92, 246, 0.08)');
            g1.addColorStop(1, 'transparent');
          } else {
            g1.addColorStop(0, 'rgba(99, 102, 241, 0.10)');
            g1.addColorStop(0.45, 'rgba(56, 189, 248, 0.06)');
            g1.addColorStop(1, 'transparent');
          }
          ctx.fillStyle = g1;
          ctx.fillRect(0, 0, width, height);

          const ox2 = width * 0.86 + Math.cos(time * 0.28) * 30 - pointer.x * 16;
          const oy2 = height * 0.82 + Math.sin(time * 0.32) * 28 - pointer.y * 12;
          const g2 = ctx.createRadialGradient(ox2, oy2, 0, ox2, oy2, Math.max(width, height) * 0.5);
          if (dark) {
            g2.addColorStop(0, 'rgba(6, 182, 212, 0.14)');
            g2.addColorStop(0.45, 'rgba(16, 185, 129, 0.06)');
            g2.addColorStop(1, 'transparent');
          } else {
            g2.addColorStop(0, 'rgba(168, 85, 247, 0.08)');
            g2.addColorStop(0.5, 'rgba(16, 185, 129, 0.05)');
            g2.addColorStop(1, 'transparent');
          }
          ctx.fillStyle = g2;
          ctx.fillRect(0, 0, width, height);

          // Bụi sao lấp lánh nhẹ.
          for (const star of ambientStars) {
            if (!reduceMotion) {
              star.x = (star.x + star.vx + 1) % 1;
              star.y = (star.y + star.vy + 1) % 1;
            }
            const sx = star.x * width + pointer.x * star.r * 6;
            const sy = star.y * height + pointer.y * star.r * 4;
            const twinkle = reduceMotion ? 0.8 : 0.45 + 0.55 * Math.sin(time * star.speed * 2 + star.phase);
            const alpha = dark ? twinkle * 0.72 : twinkle * 0.28;

            ctx.beginPath();
            ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
            ctx.fillStyle = dark
              ? `hsla(${star.hue}, 88%, 84%, ${alpha})`
              : `hsla(${star.hue}, 72%, 52%, ${alpha})`;
            ctx.fill();

            if (star.r > 1.35) {
              ctx.beginPath();
              ctx.arc(sx, sy, star.r * 3.2, 0, Math.PI * 2);
              ctx.fillStyle = dark
                ? `hsla(${star.hue}, 90%, 78%, ${alpha * 0.15})`
                : `hsla(${star.hue}, 75%, 60%, ${alpha * 0.12})`;
              ctx.fill();
            }
          }
        }
        frame = window.requestAnimationFrame(renderAmbient);
      };

      frame = window.requestAnimationFrame(renderAmbient);
      return () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('resize', resize);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('scroll', onScroll);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };
    }

    // ----------------------------- HERO COSMOS -----------------------------
    const starCount = reduceMotion ? 320 : 900;

    type ShootingStar = { x: number; y: number; vx: number; vy: number; life: number; len: number; hue: number };
    let shootingStars: ShootingStar[] = [];
    let shootingTimer = 35;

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
      doubleRing?: boolean;
      moon?: boolean;
    };

    const planets: Planet[] = [
      { orbitScale: 0.44, phase: 1.55, speed: 0.14, r: 6.5, hue: 192, sat: 78, light: 60, moon: true },
      { orbitScale: 0.62, phase: 0.45, speed: 0.095, r: 10.5, hue: 32, sat: 76, light: 58, ring: true, doubleRing: true, ringTilt: -0.42 },
      { orbitScale: 0.8, phase: 3.15, speed: 0.072, r: 7.5, hue: 318, sat: 66, light: 64 },
      { orbitScale: 0.96, phase: 4.5, speed: 0.052, r: 12.5, hue: 238, sat: 74, light: 58, ring: true, ringTilt: 0.36 },
      { orbitScale: 0.72, phase: 5.5, speed: 0.088, r: 5, hue: 48, sat: 80, light: 66 },
      { orbitScale: 1.12, phase: 2.35, speed: 0.038, r: 14, hue: 168, sat: 70, light: 52, ring: true, ringTilt: -0.22, moon: true },
    ];

    const makeStar = (): Star => {
      const armCount = 4;
      const armSpread = 0.32;
      const armIndex = Math.floor(Math.random() * armCount);
      const armOffset = (armIndex / armCount) * Math.PI * 2;
      const roll = Math.random();
      const inCore = roll < 0.18;
      const backgroundField = roll > 0.78;

      let radius: number;
      let angle: number;
      if (inCore) {
        radius = Math.pow(Math.random(), 2.1) * 0.18;
        angle = Math.random() * Math.PI * 2;
      } else if (backgroundField) {
        radius = 0.25 + Math.random() * 1.45;
        angle = Math.random() * Math.PI * 2;
      } else {
        radius = 0.08 + Math.pow(Math.random(), 0.62) * 0.98;
        angle = armOffset + radius * 3.2 + (Math.random() - 0.5) * armSpread * (0.45 + radius);
      }

      const hueRoll = Math.random();
      const hue =
        hueRoll < 0.34
          ? 185 + Math.random() * 30 // cyan-blue
          : hueRoll < 0.64
            ? 245 + Math.random() * 40 // indigo-violet
            : hueRoll < 0.84
              ? 300 + Math.random() * 35 // magenta-pink
              : 155 + Math.random() * 25; // aurora emerald

      const size = Math.random() * 1.55 + 0.25 + (inCore ? 0.38 : 0);
      return {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.7,
        z: Math.random() * 1 + 0.15,
        size,
        hue,
        speed: Math.random() * 0.45 + 0.25,
        phase: Math.random() * Math.PI * 2,
        bright: size > 1.48 && Math.random() < 0.35,
      };
    };

    const stars: Star[] = Array.from({ length: starCount }, makeStar);

    const drawStarFlare = (x: number, y: number, len: number, hue: number, alpha: number) => {
      ctx.save();
      ctx.strokeStyle = `hsla(${hue}, 95%, 88%, ${alpha})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(x - len, y);
      ctx.lineTo(x + len, y);
      ctx.moveTo(x, y - len);
      ctx.lineTo(x, y + len);
      ctx.stroke();
      ctx.restore();
    };

    const renderHero = () => {
      if (isVisible) {
        time += reduceMotion ? 0 : 0.0016;
        pointer.x += (pointer.tx - pointer.x) * 0.05;
        pointer.y += (pointer.ty - pointer.y) * 0.05;
        scroll += (scrollTarget - scroll) * 0.05;

        // Nền không gian vũ trụ sâu thẳm.
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, '#020412');
        bgGrad.addColorStop(0.5, '#050820');
        bgGrad.addColorStop(1, '#020718');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        const cx = width * 0.48 + pointer.x * 32;
        const cy = height * 0.5 + pointer.y * 24 - scroll * 0.02;
        const baseRadius = Math.max(width, height) * 0.62;

        // Lớp tinh vân 1: Tím-Chàm (Violet/Indigo Nebula) bên trái trên.
        const neb1 = ctx.createRadialGradient(
          width * 0.22 + pointer.x * 24,
          height * 0.24 + pointer.y * 18,
          0,
          width * 0.22 + pointer.x * 24,
          height * 0.24 + pointer.y * 18,
          baseRadius * 0.72,
        );
        neb1.addColorStop(0, 'rgba(139, 92, 246, 0.24)');
        neb1.addColorStop(0.4, 'rgba(99, 102, 241, 0.12)');
        neb1.addColorStop(0.75, 'rgba(192, 38, 211, 0.04)');
        neb1.addColorStop(1, 'transparent');
        ctx.fillStyle = neb1;
        ctx.fillRect(0, 0, width, height);

        // Lớp tinh vân 2: Xanh ngọc - Cyan (Aurora Nebula) bên phải dưới.
        const neb2 = ctx.createRadialGradient(
          width * 0.8 + pointer.x * -22,
          height * 0.76 + pointer.y * -18,
          0,
          width * 0.8 + pointer.x * -22,
          height * 0.76 + pointer.y * -18,
          baseRadius * 0.7,
        );
        neb2.addColorStop(0, 'rgba(6, 182, 212, 0.22)');
        neb2.addColorStop(0.42, 'rgba(16, 185, 129, 0.10)');
        neb2.addColorStop(0.75, 'rgba(59, 130, 246, 0.04)');
        neb2.addColorStop(1, 'transparent');
        ctx.fillStyle = neb2;
        ctx.fillRect(0, 0, width, height);

        // Lớp tinh vân trung tâm thiên hà.
        const nebCenter = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * 0.56);
        nebCenter.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
        nebCenter.addColorStop(0.32, 'rgba(129, 140, 248, 0.10)');
        nebCenter.addColorStop(0.62, 'rgba(192, 38, 211, 0.06)');
        nebCenter.addColorStop(1, 'transparent');
        ctx.fillStyle = nebCenter;
        ctx.fillRect(0, 0, width, height);

        const spreadX = Math.min(width * 0.56, height * 0.94);
        const spreadY = spreadX * 0.7;

        // Nhân thiên hà phát sáng ấm + halo trắng xanh.
        const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, spreadX * 0.24);
        coreGlow.addColorStop(0, 'rgba(255, 248, 230, 0.26)');
        coreGlow.addColorStop(0.35, 'rgba(165, 243, 252, 0.12)');
        coreGlow.addColorStop(0.7, 'rgba(167, 139, 250, 0.05)');
        coreGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = coreGlow;
        ctx.fillRect(0, 0, width, height);

        const angle = time + pointer.x * 0.22 + scroll * -0.0004;
        const shiftX = pointer.x * 42 + scroll * 0.04;
        const shiftY = pointer.y * 34 - scroll * 0.06;

        // Vẽ các vòng quỹ đạo tinh tế quanh nhân thiên hà.
        const planetCx = cx + shiftX * 0.25;
        const planetCy = cy + shiftY * 0.25;
        ctx.save();
        ctx.setLineDash([2, 6]);
        for (const planet of planets) {
          ctx.beginPath();
          ctx.ellipse(
            planetCx,
            planetCy,
            spreadX * planet.orbitScale * 0.5,
            spreadY * planet.orbitScale * 0.5,
            0,
            0,
            Math.PI * 2,
          );
          ctx.strokeStyle = 'rgba(148, 163, 255, 0.07)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();

        // Lưu các ngôi sao sáng để vẽ tia chòm sao mảnh giữa các sao gần nhau.
        const brightPoints: Array<{ x: number; y: number; hue: number; alpha: number }> = [];

        for (const star of stars) {
          const spin = time * star.speed * 0.65 + star.phase * 0.15;
          const cosA = Math.cos(angle + spin);
          const sinA = Math.sin(angle + spin);
          const px = star.x * cosA - star.y * sinA;
          const py = star.x * sinA + star.y * cosA;

          const depthScale = 0.72 + star.z * 0.62;
          const screenX = cx - pointer.x * 14 + px * spreadX * depthScale * 0.5 + shiftX * (1 - star.z * 0.5);
          const screenY = cy - pointer.y * 10 + py * spreadY * depthScale * 0.5 + shiftY * (1 - star.z * 0.5);

          if (screenX < -20 || screenX > width + 20 || screenY < -20 || screenY > height + 20) continue;

          const twinkle = reduceMotion ? 1 : 0.55 + Math.sin(time * 32 + star.phase) * 0.45;
          const alpha = Math.min(1, (0.38 + star.z * 0.62) * twinkle);
          const size = star.size * (0.5 + star.z * 0.7);

          ctx.beginPath();
          ctx.arc(screenX, screenY, size, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${star.hue}, 90%, ${76 + star.z * 14}%, ${alpha})`;
          ctx.fill();

          if (star.size > 1.18) {
            ctx.beginPath();
            ctx.arc(screenX, screenY, size * 2.8, 0, Math.PI * 2);
            ctx.fillStyle = `hsla(${star.hue}, 90%, 82%, ${alpha * 0.11})`;
            ctx.fill();
          }

          if (star.bright) {
            drawStarFlare(screenX, screenY, size * 3.4, star.hue, alpha * 0.55);
            if (brightPoints.length < 28) {
              brightPoints.push({ x: screenX, y: screenY, hue: star.hue, alpha });
            }
          }
        }

        // Vẽ đường nối chòm sao mờ ảo giữa các ngôi sao sáng gần nhau.
        ctx.save();
        ctx.lineWidth = 0.65;
        for (let i = 0; i < brightPoints.length; i += 1) {
          for (let j = i + 1; j < brightPoints.length; j += 1) {
            const dx = brightPoints[i].x - brightPoints[j].x;
            const dy = brightPoints[i].y - brightPoints[j].y;
            const dist = Math.hypot(dx, dy);
            if (dist < 135) {
              const lineAlpha = (1 - dist / 135) * 0.14;
              ctx.strokeStyle = `rgba(165, 180, 252, ${lineAlpha})`;
              ctx.beginPath();
              ctx.moveTo(brightPoints[i].x, brightPoints[i].y);
              ctx.lineTo(brightPoints[j].x, brightPoints[j].y);
              ctx.stroke();
            }
          }
        }
        ctx.restore();

        // Các hành tinh xoay theo quỹ đạo với khí quyển phát sáng, vành đôi và vệ tinh.
        for (const planet of planets) {
          const ang = time * planet.speed + planet.phase + pointer.x * 0.06 - scroll * 0.00015;
          const orbitRadiusX = spreadX * planet.orbitScale * 0.5;
          const orbitRadiusY = spreadY * planet.orbitScale * 0.5;
          const px = planetCx + Math.cos(ang) * orbitRadiusX;
          const py = planetCy + Math.sin(ang) * orbitRadiusY;
          const radius = planet.r * (0.88 + planet.orbitScale * 0.12);

          if (planet.ring) {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(planet.ringTilt ?? -0.4);
            ctx.scale(1, 0.3);
            ctx.beginPath();
            ctx.arc(0, 0, radius * 1.85, 0, Math.PI * 2);
            ctx.strokeStyle = `hsla(${planet.hue + 18}, 68%, 80%, 0.42)`;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            if (planet.doubleRing) {
              ctx.beginPath();
              ctx.arc(0, 0, radius * 2.25, 0, Math.PI * 2);
              ctx.strokeStyle = `hsla(${planet.hue + 34}, 60%, 84%, 0.24)`;
              ctx.lineWidth = 1.1;
              ctx.stroke();
            }
            ctx.restore();
          }

          // Khí quyển tỏa sáng (halo).
          const halo = ctx.createRadialGradient(px, py, radius * 0.45, px, py, radius * 2.6);
          halo.addColorStop(0, `hsla(${planet.hue}, 88%, ${planet.light + 18}%, 0.28)`);
          halo.addColorStop(0.55, `hsla(${planet.hue}, 85%, ${planet.light + 8}%, 0.08)`);
          halo.addColorStop(1, 'transparent');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(px, py, radius * 2.6, 0, Math.PI * 2);
          ctx.fill();

          // Bề mặt hành tinh có đổ bóng khối cầu 3D.
          const body = ctx.createRadialGradient(
            px - radius * 0.38,
            py - radius * 0.38,
            radius * 0.1,
            px,
            py,
            radius * 1.08,
          );
          body.addColorStop(0, `hsla(${planet.hue}, ${planet.sat}%, ${Math.min(95, planet.light + 32)}%, 1)`);
          body.addColorStop(0.42, `hsla(${planet.hue}, ${planet.sat}%, ${planet.light}%, 1)`);
          body.addColorStop(0.85, `hsla(${planet.hue + 12}, ${planet.sat}%, ${Math.max(14, planet.light - 28)}%, 1)`);
          body.addColorStop(1, `hsla(${planet.hue + 16}, ${planet.sat}%, 10%, 1)`);
          ctx.fillStyle = body;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();

          // Viền sáng khí quyển mỏng (rim light).
          ctx.beginPath();
          ctx.arc(px, py, radius, -Math.PI * 0.85, -Math.PI * 0.15);
          ctx.strokeStyle = `hsla(${planet.hue}, 95%, 88%, 0.45)`;
          ctx.lineWidth = 0.9;
          ctx.stroke();

          if (planet.ring) {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(planet.ringTilt ?? -0.4);
            ctx.scale(1, 0.3);
            ctx.beginPath();
            ctx.arc(0, 0, radius * 1.85, -0.15, Math.PI - 0.1);
            ctx.strokeStyle = `hsla(${planet.hue + 18}, 72%, 86%, 0.62)`;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
          }

          // Vệ tinh nhỏ xoay quanh hành tinh.
          if (planet.moon) {
            const mAng = time * 1.4 + planet.phase * 2;
            const mx = px + Math.cos(mAng) * radius * 2.1;
            const my = py + Math.sin(mAng) * radius * 1.3;
            ctx.beginPath();
            ctx.arc(mx, my, Math.max(1.8, radius * 0.22), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
            ctx.fill();
          }
        }

        // Sao băng lướt qua kèm đầu sao sáng.
        if (!reduceMotion) {
          shootingTimer -= 1;
          if (shootingTimer <= 0) {
            shootingTimer = 65 + Math.random() * 160;
            const speed = 6 + Math.random() * 6;
            const slope = 0.3 + Math.random() * 0.45;
            shootingStars.push({
              x: Math.random() * width * 0.78,
              y: Math.random() * height * 0.45,
              vx: speed,
              vy: speed * slope,
              life: 1,
              len: 80 + Math.random() * 110,
              hue: [185, 220, 275, 165][Math.floor(Math.random() * 4)],
            });
          }
          shootingStars = shootingStars.filter((star) => star.life > 0);
          for (const star of shootingStars) {
            star.x += star.vx;
            star.y += star.vy;
            star.life -= 0.016;
            const mag = Math.sqrt(star.vx * star.vx + star.vy * star.vy) || 1;
            const tx = star.x - (star.vx * star.len) / mag;
            const ty = star.y - (star.vy * star.len) / mag;
            const alpha = Math.max(0, star.life);
            const grad = ctx.createLinearGradient(star.x, star.y, tx, ty);
            grad.addColorStop(0, `rgba(255, 255, 255, ${alpha * 0.95})`);
            grad.addColorStop(0.25, `hsla(${star.hue}, 95%, 80%, ${alpha * 0.75})`);
            grad.addColorStop(1, 'transparent');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(star.x, star.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(star.x, star.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.fill();
          }
        }
      }

      frame = window.requestAnimationFrame(renderHero);
    };

    frame = window.requestAnimationFrame(renderHero);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={
        className ??
        (variant === 'ambient'
          ? 'pointer-events-none fixed inset-0 z-0 size-full'
          : 'pointer-events-none absolute inset-0 z-0 size-full')
      }
    />
  );
}
