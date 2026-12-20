// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { ensureDepth, isWebGLSupported } from '@/lib/atmosphere/depth';
import { getAtmosphereQualityProfile } from '@/lib/atmosphere/lite-mode';
import { getSceneLight, onSceneLight } from '@/lib/atmosphere/scene-light';
import type { SceneLight } from '@/lib/atmosphere/scene-light';

/** Which DepthPainting instance currently owns `data-atm-quality`. */
let qualityOwner: symbol | null = null;

interface DepthPaintingProps {
  src: string;
  /** Painting key — re-derives a depth map when this changes. */
  paintingKey: string;
  /** Image opacity at idle (matches the plain <img> opacity). */
  opacity?: number;
  className?: string;
  /** Inline style passthrough (used for filter, mask, etc.). */
  style?: React.CSSProperties;
  /** Lite / performance mode — skip ALL WebGL (depth shader, render loop)
   *  and show only the static painting <img>. The same code path as the
   *  WebGL-unavailable fallback, so weak GPUs aren't asked to run a
   *  full-screen shader every frame. */
  forceStatic?: boolean;
}

/**
 * DepthPainting — paintings rendered as a true 3D bas-relief.
 *
 * Pipeline:
 *  1. ensureDepth() computes / fetches a depth map per painting via
 *     Depth Anything v2 small (cached in the Cache API; ML only after the
 *     local-AI opt-in on capable devices, procedural fallback otherwise).
 *  2. We build a real Three.js scene: a 192×128 subdivided PlaneGeometry,
 *     a CustomShaderMaterial that samples the painting as base color
 *     and displaces each vertex along Z by the depth value, and a
 *     PerspectiveCamera that orbits subtly with the cursor.
 *  3. A DirectionalLight at 30°/-20° plus AmbientLight gives the
 *     bas-relief surface real Lambert shading — peaks catch light,
 *     valleys fall into shadow.
 *  4. Slow time-driven Z bias adds a faint breathing motion.
 *
 * Unlike a UV-displacement shader, the camera + lighting are real, so
 * the painting reads as actual surface, not a parallax trick.
 *
 * Falls back to a plain <img> while depth computes / when WebGL2 is
 * unavailable / when the GPU initialization fails.
 */
export function DepthPainting({ src, paintingKey, opacity = 1, className, style, forceStatic = false }: DepthPaintingProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(true);
  // GPU-recovery nonce — bumped when a lost WebGL context is restored or
  // a failed probe later succeeds, re-running the boot effect.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setReady(false);
    setFallback(true);
    // Lite mode → keep the static <img>, never boot Three.js.
    if (forceStatic) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    // A wedged GPU process fails the WebGL probe browser-wide while the
    // rest of the page works (seen live in a days-old browser instance),
    // and that state can clear without a reload. So a failed probe or
    // boot isn't permanent: re-probe when the tab is next foregrounded,
    // a bounded number of times, and rebuild if WebGL is back.
    const reprobeOnVisible = () => {
      if (!document.hidden && isWebGLSupported()) setAttempt((a) => a + 1);
    };
    const armReprobe = () => {
      if (attempt < 4) document.addEventListener('visibilitychange', reprobeOnVisible);
    };

    // Context loss (GPU reset, VRAM pressure) → show the static <img>;
    // preventDefault tells the browser we want restoration, and the
    // restored event triggers a full clean rebuild via the nonce.
    const canvasEl = canvasRef.current;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setReady(false);
      setFallback(true);
    };
    const onContextRestored = () => setAttempt((a) => a + 1);
    canvasEl?.addEventListener('webglcontextlost', onContextLost);
    canvasEl?.addEventListener('webglcontextrestored', onContextRestored);

    if (!isWebGLSupported()) {
      armReprobe();
      return () => {
        document.removeEventListener('visibilitychange', reprobeOnVisible);
        canvasEl?.removeEventListener('webglcontextlost', onContextLost);
        canvasEl?.removeEventListener('webglcontextrestored', onContextRestored);
      };
    }

    (async () => {
      const depthResult = await ensureDepth(src);
      if (cancelled || !depthResult) { setFallback(true); return; }
      const canvas = canvasRef.current;
      if (!canvas) return;
      // Three.js is lazy-loaded — bundle stays small for users who
      // never enable an atmosphere.
      const THREE = await import('three');
      if (cancelled) return;

      // The fragment shader costs ~37 texture fetches per pixel (7-tap DOF,
      // 4-tap SSAO, 6-tap bloom, 12-step god rays at two fetches a step), so
      // resolution is far and away the most expensive dial here — every extra
      // pixel is paid for 37 times, 60 times a second, full-screen. Hence
      // FULL_DPR is the look and LOW_DPR is the escape hatch; see the quality
      // governor below for when we drop to it. Constrained devices (a phone
      // whose owner explicitly enabled full graphics) cap fill-rate at 1x.
      const quality = getAtmosphereQualityProfile();
      const FULL_DPR = Math.min(window.devicePixelRatio || 1, quality.dpr);
      // Stay meaningfully below FULL_DPR even on a 1x display, otherwise the
      // governor's escape hatch is a no-op there.
      const LOW_DPR = Math.min(FULL_DPR * 0.75, quality.lowDpr);
      let dpr = FULL_DPR;
      // No MSAA. The scene is a single full-screen quad, so there is not one
      // polygon edge for multisampling to smooth — every visible edge comes
      // out of the texture and the shader, which MSAA does not touch. All it
      // bought was a multisampled framebuffer plus a resolve blit on every
      // frame, at DPR-scaled full-screen size.
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
      renderer.setPixelRatio(dpr);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();

      // Perspective camera — moderate FOV, sits at CAM_DIST from the
      // plane. The plane is then SCALED to cover the camera's visible
      // frustum at z=0 (object-fit: cover), with a buffer so depth
      // displacement + orbit can't reveal the edges.
      const FOV_DEG = 40;
      const CAM_DIST = 1.6;
      const camera = new THREE.PerspectiveCamera(FOV_DEG, window.innerWidth / window.innerHeight, 0.1, 10);
      camera.position.set(0, 0, CAM_DIST);
      camera.lookAt(0, 0, 0);

      // Lights. Directional from upper-left gives high-depth peaks a
      // bright rim; the ambient fills shadow so dark valleys aren't lost.
      const ambient = new THREE.AmbientLight(0xffffff, 0.78);
      scene.add(ambient);
      const sun = new THREE.DirectionalLight(0xffffff, 1.15);
      sun.position.set(-0.7, 0.6, 0.9);
      scene.add(sun);

      // Load the still painting as a Three.js texture. (Previous
      // cinemagraph / VideoTexture branch was removed in the cleanup
      // pass — SVD-XT output at 1024×576 looked too soft against the
      // native 1920×1314 JPGs. The depth mesh + Lambert lighting +
      // depth-band motion shader below give the "alive" feel at full
      // source resolution.)
      const texLoader = new THREE.TextureLoader();
      const paintingTex = await new Promise<InstanceType<typeof THREE.Texture>>((resolve, reject) => {
        texLoader.load(src, (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = renderer.capabilities.getMaxAnisotropy();
          t.minFilter = THREE.LinearFilter;
          t.magFilter = THREE.LinearFilter;
          resolve(t);
        }, undefined, reject);
      });
      if (cancelled) { paintingTex.dispose(); renderer.dispose(); return; }
      const paintImg = paintingTex.image as HTMLImageElement;

      // Auto-exposure. Paintings differ in key by a factor of three (a
      // Hokusai sky against a Van Gogh night); the same dimming on both
      // makes the dark one mud. Measure the painting's mean luminance once
      // and expose toward a middle grey; and grain scales with it, since
      // grain on a dark plate is noise, not texture.
      let autoExposure = 1;
      {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        const x = c.getContext('2d');
        if (x) {
          x.drawImage(paintImg, 0, 0, 64, 64);
          const d = x.getImageData(0, 0, 64, 64).data;
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          const mean = sum / (64 * 64 * 255);
          autoExposure = Math.max(0.85, Math.min(1.7, 0.40 / Math.max(0.05, mean)));
          document.documentElement.style.setProperty('--atm-grain', Math.max(0.22, Math.min(0.5, 0.22 + mean * 0.5)).toFixed(3));
        }
      }

      // Depth map as a CanvasTexture (the ImageBitmap from ensureDepth).
      const depthTex = new THREE.CanvasTexture(depthResult.bitmap);
      depthTex.minFilter = THREE.LinearFilter;
      depthTex.magFilter = THREE.LinearFilter;

      // Plane — built at the painting's native aspect (planeH=1,
      // planeW=paintAspect). We then scale the mesh to fully cover
      // the camera's visible frustum (recomputed on resize).
      const paintAspect = paintImg.width / paintImg.height;
      const geom = new THREE.PlaneGeometry(paintAspect, 1, 192, 128);
      // Compute per-vertex normals AFTER displacement — done in the
      // shader via finite-difference on the depth texture.

      const material = new THREE.ShaderMaterial({
        uniforms: {
          uPaint:      { value: paintingTex },
          uDepth:      { value: depthTex },
          uDisplace:   { value: 0.22 },        // Z extents — peaks rise this much
          uTime:       { value: 0.0 },
          uLightDir:   { value: new THREE.Vector3(-0.7, 0.6, 0.9).normalize() },
          uAmbient:    { value: 0.78 },
          // The scene light (scene-light.ts): key and fill as colours, and
          // the weights of everything the light does — bloom, rays, haze,
          // exposure.
          uKeyColor:   { value: new THREE.Vector3(1, 0.97, 0.92) },
          uAmbientColor: { value: new THREE.Vector3(0.7, 0.7, 0.72) },
          uKeyIntensity: { value: 0.9 },
          uExposure:   { value: 1.0 },
          uBloom:      { value: 0.55 },
          uRays:       { value: 0.045 },
          uHazeColor:  { value: new THREE.Vector3(0.86, 0.82, 0.74) },
          // Sun position — drives god-rays direction. Mapped from the
          // current time-of-day phase (dawn = upper-left, day = top,
          // dusk = upper-right, night = below horizon → rays off).
          uSunUv:      { value: new THREE.Vector2(0.5, 0.92) },
          uSunOn:      { value: 1.0 },
          // Echo-location pulse — origin (UV) + start time. While
          // (now - start) is within ~2 s a brightening ring expands
          // through the scene. Origin (-1,-1) = no pulse.
          uPulseUv:    { value: new THREE.Vector2(-1, -1) },
          uPulseTime:  { value: -1000.0 },
          // Depth-of-field — focal plane (0..1 depth) follows scroll;
          // pixels far from it blur. uDofAmount scales the effect and
          // doubles as the 7-tap blur switch (0 = crisp single fetch).
          uFocal:      { value: 0.62 },
          uDofAmount:  { value: quality.constrained ? 0.0 : 0.5 },
          // Dissolve-in — 0 = nothing, 1 = fully assembled. Animated
          // 0→1 on mount so the painting "burns in" from noise.
          uReveal:     { value: 0.0 },
          // Anaglyph 3D — 0 = off, 1 = red/cyan stereo from the depth
          // map. Toggle with the `g` key.
          uAnaglyph:   { value: 0.0 },
          uAspect:     { value: 1.0 },
          // Constrained devices (explicit full graphics on a phone) drop
          // the most expensive post effects: bloom (6 taps) and god rays
          // (24 taps) account for most of the shader's per-pixel cost.
          uLowFx:      { value: quality.constrained ? 1.0 : 0.0 },
        },
        vertexShader: `
          uniform sampler2D uDepth;
          uniform float uDisplace;
          uniform float uTime;
          varying vec2 vUv;
          varying float vDepth;
          varying vec3 vNormal;

          float sampleDepth(vec2 uv) {
            return texture2D(uDepth, vec2(uv.x, 1.0 - uv.y)).r;
          }

          void main() {
            vUv = uv;
            float d = sampleDepth(uv);
            vDepth = d;

            // Small ambient breath via time: low-frequency sine in Z for
            // higher-depth (foreground) zones only — sky stays calm.
            float breath = sin(uTime * 0.18 + d * 6.0) * 0.005 * d;

            // Finite-difference normal from the depth map. Samples
            // four neighbors at 1/192 (texel step on the long axis).
            float e = 1.0 / 192.0;
            float dL = sampleDepth(uv + vec2(-e, 0.0));
            float dR = sampleDepth(uv + vec2( e, 0.0));
            float dD = sampleDepth(uv + vec2(0.0,-e));
            float dU = sampleDepth(uv + vec2(0.0, e));
            vec3 n = normalize(vec3(
              (dL - dR) * uDisplace * 8.0,
              (dD - dU) * uDisplace * 8.0,
              1.0
            ));
            vNormal = n;

            vec3 displaced = position + normal * (d * uDisplace + breath);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
          }
        `,
        transparent: true,
        fragmentShader: `
          precision highp float;
          uniform sampler2D uPaint;
          uniform sampler2D uDepth;
          uniform vec3 uLightDir;
          uniform float uAmbient;
          uniform vec3 uKeyColor;
          uniform vec3 uAmbientColor;
          uniform float uKeyIntensity;
          uniform float uExposure;
          uniform float uBloom;
          uniform float uRays;
          uniform vec3 uHazeColor;
          uniform float uTime;
          uniform vec2 uSunUv;
          uniform float uSunOn;
          uniform vec2 uPulseUv;
          uniform float uPulseTime;
          uniform float uFocal;
          uniform float uDofAmount;
          uniform float uReveal;
          uniform float uAnaglyph;
          uniform float uAspect;
          uniform float uLowFx;
          varying vec2 vUv;
          varying float vDepth;
          varying vec3 vNormal;

          float hash21(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
          }
          float dSamp(vec2 uv) { return texture2D(uDepth, vec2(uv.x, 1.0 - uv.y)).r; }
          float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

          // Depth-of-field sampler — 7-tap rosette blur whose radius is
          // the circle-of-confusion (distance from the focal plane).
          vec3 sampleDof(vec2 uv, float blurR) {
            if (blurR < 0.0008) return texture2D(uPaint, uv).rgb;
            vec3 acc = texture2D(uPaint, uv).rgb;
            for (int i = 0; i < 6; i++) {
              float a = float(i) * 1.0472;
              acc += texture2D(uPaint, uv + vec2(cos(a), sin(a)) * blurR).rgb;
            }
            return acc / 7.0;
          }

          void main() {
            // Living motion bands by depth.
            float far  = smoothstep(0.40, 0.05, vDepth);
            float mid  = smoothstep(0.30, 0.45, vDepth) *
                         (1.0 - smoothstep(0.60, 0.78, vDepth));

            float t = uTime * 0.035;
            vec2 skyOff = vec2(
              (vnoise(vec2(vUv.x * 3.0 + t * 2.4, vUv.y * 1.6)) - 0.5) * 0.018
              + sin(uTime * 0.07 + vUv.y * 1.4) * 0.006,
              (vnoise(vec2(vUv.x * 2.2, vUv.y * 2.4 + t * 1.3)) - 0.5) * 0.006
            );
            vec2 midOff = vec2(
              sin(uTime * 0.55 + vUv.x * 14.0 + vUv.y * 4.0) * 0.0035,
              cos(uTime * 0.42 + vUv.y * 18.0 + vUv.x * 6.0) * 0.0045
            );
            vec2 motion = skyOff * far + midOff * mid;

            // ── Depth-of-field circle-of-confusion ────────────────
            // Wide in-focus dead-zone (0.22) + low blur scale so the
            // subject and most of the mid stay crisp — only the very
            // far / very near edges get a whisper of softness.
            float coc = clamp((abs(vDepth - uFocal) - 0.22) * 1.8, 0.0, 1.0) * uDofAmount;
            float blurR = coc * 0.004;

            // ── Sample painting (anaglyph splits the channels by a
            //    depth-driven horizontal parallax for red/cyan 3D) ──
            vec3 base;
            if (uAnaglyph > 0.5) {
              float sep = (vDepth - 0.5) * 0.018;
              vec2 ax = vec2(sep / uAspect, 0.0);
              vec3 cl = sampleDof(vUv + motion + ax, blurR);
              vec3 cr = sampleDof(vUv + motion - ax, blurR);
              base = vec3(cl.r, cr.g, cr.b);
            } else {
              base = sampleDof(vUv + motion, blurR);
            }

            // ── Lambert + ambient, in colour ──────────────────────
            // The fill is the sky's colour, the key the sun's; a slope
            // toward the sun is warm, one away from it is in the sky's
            // shade. This is what makes a lit scene instead of a dimmed one.
            float ndotl = max(dot(normalize(vNormal), normalize(uLightDir)), 0.0);
            vec3 shadeC = uAmbientColor * 1.15 + uKeyColor * (ndotl * uKeyIntensity * 1.1);

            // ── SSAO (cheap screen-space ambient occlusion) ───────
            // Sample 4 neighbors at increasing radius; pixels with
            // significantly DEEPER neighbors are occluded (in a
            // valley) and darken slightly. Crevices in the painting
            // (rock cracks, eaves) read as having real shade.
            float e = 1.0 / 256.0;
            float dHere = vDepth;
            float ao = 0.0;
            for (int k = 0; k < 4; k++) {
              float ang = float(k) * 1.5708;
              vec2 off = vec2(cos(ang), sin(ang)) * e * 2.0;
              float dN = dSamp(vUv + off);
              ao += max(0.0, dN - dHere);
            }
            float aoTerm = 1.0 - clamp(ao * 1.6, 0.0, 0.35);

            // ── Aerial perspective haze (halved) ──────────────────
            vec3 hazeFull = mix(uHazeColor, base, smoothstep(0.0, 0.55, vDepth));
            vec3 haze = mix(base, hazeFull, 0.5);

            // ── Water surface specular kick ───────────────────────
            float ripple = sin(uTime * 0.55 + vUv.x * 14.0 + vUv.y * 4.0);
            float specMid = pow(max(ripple, 0.0), 6.0) * mid * 0.25;

            vec3 lit = haze * shadeC * aoTerm + vec3(specMid) * uKeyColor;

            // ── Bloom (in-shader 6-tap blur on bright pass) ───────
            // Sample 6 neighbors at offset radii, keep only the
            // bright-pass portion (luma > 0.65), add as additive
            // glow. Way cheaper than a real Kawase chain.
            vec3 bloom = vec3(0.0);
            if (uLowFx < 0.5) {
              for (int b = 0; b < 6; b++) {
                float ba = float(b) * 1.047197;
                vec2 boff = vec2(cos(ba), sin(ba)) * 0.0045;
                vec3 bn = texture2D(uPaint, vUv + boff).rgb;
                float bl = max(0.0, luma(bn) - 0.65);
                bloom += bn * bl;
              }
              bloom *= uBloom;
            }

            // ── God rays (radial samples toward sun) ──────────────
            // Sample 12 points along the line from this pixel to
            // the sun UV; accumulate brightness where depth is low
            // (sky / cloud holes). Sun off (night) → factor 0.
            vec3 rays = vec3(0.0);
            if (uLowFx < 0.5 && uSunOn > 0.0) {
              vec2 dirS = (uSunUv - vUv) / 12.0;
              vec2 sUv = vUv;
              float decay = 1.0;
              for (int g = 0; g < 12; g++) {
                sUv += dirS;
                float dG = dSamp(sUv);
                float skyContrib = smoothstep(0.45, 0.0, dG);
                float lumS = luma(texture2D(uPaint, sUv).rgb);
                rays += uKeyColor * skyContrib * lumS * decay;
                decay *= 0.86;
              }
              rays *= uRays * uSunOn;
            }

            // ── Echo-location pulse ───────────────────────────────
            // Brightens pixels at radius = (time - pulseTime) * 0.45
            // from uPulseUv. Decays after 2s.
            float pulseAge = uTime - uPulseTime;
            float pulseTerm = 0.0;
            if (pulseAge > 0.0 && pulseAge < 2.0 && uPulseUv.x >= 0.0) {
              float ringR = pulseAge * 0.45;
              float dPulse = distance(vUv, uPulseUv);
              float ringW = 0.045;
              float onRing = exp(-pow((dPulse - ringR) / ringW, 2.0));
              pulseTerm = onRing * (1.0 - pulseAge * 0.5);
            }

            vec3 finalColor = (lit + bloom + rays) * uExposure + vec3(pulseTerm) * vec3(0.7, 0.65, 0.95);

            // ── Dissolve-in reveal ────────────────────────────────
            // On mount uReveal animates 0→1. Each pixel "turns on"
            // when uReveal passes its noise value, so the painting
            // assembles out of scattered grain. A bright violet edge
            // rides the reveal front for a particle-shimmer feel.
            float grain = vnoise(vUv * 90.0);
            float rev = smoothstep(grain - 0.10, grain + 0.02, uReveal);
            float edge = (1.0 - abs(rev - 0.5) * 2.0);
            if (uReveal < 0.999) {
              finalColor += vec3(0.55, 0.50, 0.85) * edge * 0.6;
            }
            gl_FragColor = vec4(finalColor, rev);
          }
        `,
      });

      const mesh = new THREE.Mesh(geom, material);
      scene.add(mesh);

      // Cover-fit the plane to the camera frustum at z=0 (5% buffer
      // for the depth-displaced peaks). The camera is now STATIC —
      // cursor-driven orbit removed per user feedback ("don't need
      // the parallax effect"). The painting's life comes from the
      // depth-band motion shader + Lambert lighting, not from the
      // camera moving.
      const fitMesh = () => {
        const visibleH = 2 * CAM_DIST * Math.tan(THREE.MathUtils.degToRad(FOV_DEG) / 2);
        const visibleW = visibleH * camera.aspect;
        const heightToFit = visibleH;
        const heightFromWidth = visibleW / paintAspect;
        const scale = Math.max(heightToFit, heightFromWidth) * 1.05;
        mesh.scale.set(scale, scale, 1);
      };
      fitMesh();

      // Focal plane follows scroll — but the per-frame draw loop must stay
      // free of layout reads. Reading document.scrollHeight forces a reflow,
      // and doing it 60×/sec inside the loop stalled the main thread (and
      // starved every other atmosphere rAF loop — particles visibly hitched)
      // whenever the page scrolled. So: cache the scroll range, recompute the
      // focal *target* from a passive scroll listener (scrollY is cheap, no
      // reflow), and let the loop merely ease toward it.
      // Rack focus on mount: the focus starts on the far plane and pulls
      // to the reading distance over the first second and a half.
      let focalCur = 0.12;
      let focalTarget = 0.62;
      let docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const updateFocalTarget = () => {
        const sp = Math.min(1, Math.max(0, window.scrollY / docMax));
        focalTarget = 0.30 + sp * 0.55; // 0.30 (far/sky) → 0.85 (near/foreground)
      };
      updateFocalTarget();
      window.addEventListener('scroll', updateFocalTarget, { passive: true });
      // Content height changes (doc switch, image/font load) move the scroll
      // range; refresh the cached max off the hot path, not in the loop.
      const focalRO = new ResizeObserver(() => {
        docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        updateFocalTarget();
      });
      focalRO.observe(document.body);

      const resize = () => {
        renderer.setPixelRatio(dpr);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        (material.uniforms.uAspect as { value: number }).value = window.innerWidth / window.innerHeight;
        fitMesh();
        docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        updateFocalTarget();
        relearn();
      };
      (material.uniforms.uAspect as { value: number }).value = window.innerWidth / window.innerHeight;
      window.addEventListener('resize', resize);

      // Anaglyph 3D toggle (key `g`, non-typing) — flips red/cyan stereo.
      const onAnaglyphKey = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key !== 'g' && e.key !== 'G') return;
        const u = material.uniforms.uAnaglyph as { value: number };
        u.value = u.value > 0.5 ? 0.0 : 1.0;
      };
      window.addEventListener('keydown', onAnaglyphKey);

      // Sun position by time-of-day — drives the god-rays shader.
      // Read by reading <html data-time-phase> which time-of-day.ts
      // sets to dawn / day / dusk / night / off. Re-read every draw
      // so manual toggles update without remount.
      const PHASE_SUN: Record<string, { uv: [number, number]; on: number }> = {
        dawn:  { uv: [0.18, 0.88], on: 0.85 },
        day:   { uv: [0.50, 0.95], on: 1.00 },
        dusk:  { uv: [0.82, 0.88], on: 0.95 },
        night: { uv: [0.50, 0.20], on: 0.0 },
        off:   { uv: [0.50, 0.95], on: 0.0 },
      };

      const start = performance.now();

      // The scene light drives the key, the fill, the sun the rays come
      // from, and the exposure. It updates once a minute; the draw loop
      // only adds a slow wobble to the key so the relief keeps moving.
      let sceneLight: SceneLight | null = getSceneLight();
      const applyLight = (l: SceneLight) => {
        sceneLight = l;
        (material.uniforms.uKeyColor.value as InstanceType<typeof THREE.Vector3>).set(l.color[0], l.color[1], l.color[2]);
        (material.uniforms.uAmbientColor.value as InstanceType<typeof THREE.Vector3>).set(l.ambient[0], l.ambient[1], l.ambient[2]);
        (material.uniforms.uKeyIntensity as { value: number }).value = l.intensity;
        (material.uniforms.uExposure as { value: number }).value = l.exposure * autoExposure;
        (material.uniforms.uSunUv.value as InstanceType<typeof THREE.Vector2>).set(l.sunUv[0], l.sunUv[1]);
        (material.uniforms.uSunOn as { value: number }).value = l.sunOn + l.moon * 0.35;
        // Haze is the sky's colour with a little of the key in it.
        (material.uniforms.uHazeColor.value as InstanceType<typeof THREE.Vector3>).set(
          l.ambient[0] * 0.7 + l.color[0] * 0.3, l.ambient[1] * 0.7 + l.color[1] * 0.3, l.ambient[2] * 0.7 + l.color[2] * 0.3);
        (material.uniforms.uRays as { value: number }).value = 0.03 + 0.03 * l.shafts;
      };
      if (sceneLight) applyLight(sceneLight);
      const offLight = onSceneLight(applyLight);

      // Echo-location pulse — click anywhere on the painting and a
      // bright ring expands from the click point over 2 s. Useful as
      // a meditative interaction; reveals the depth structure of the
      // painting as the ring travels through it.
      const onClick = (e: MouseEvent) => {
        // Ignore clicks on interactive chrome — sidebar buttons,
        // toolbar, atmosphere dots, palette, links, etc. The pulse
        // is for the painting space only.
        const target = e.target as HTMLElement | null;
        if (target && target.closest('button, a, input, textarea, [role="button"], .mv-atm-dots, .toolbar, .sidebar, .mv-palette, .mv-cards-overlay, .editor-overlay')) return;
        const u = e.clientX / window.innerWidth;
        const v = 1.0 - e.clientY / window.innerHeight;
        (material.uniforms.uPulseUv.value as InstanceType<typeof THREE.Vector2>).set(u, v);
        (material.uniforms.uPulseTime as { value: number }).value =
          (performance.now() - start) / 1000;
      };
      window.addEventListener('click', onClick);
      // Focal plane follows scroll — top of the doc focuses the far
      // (sky) zone, bottom focuses the near (foreground), so the
      // tilt-shift sweet spot drifts as you read. Eased toward target.
      let rafId = 0;
      // Frame governor.
      //
      // This used to idle at 15fps on the theory that a full-screen shader
      // "spends the frame's GPU budget before a hover or scroll gets a
      // turn". Profiling on real hardware (headed Chromium, ANGLE Metal,
      // M2 Max) disproved that: with the shader rendering every frame the
      // page held 120fps / 8.3ms p50. The heaviness people reported was
      // main-thread ML inference (depth + embeddings), now in workers.
      //
      // 15fps is, however, very visible on the ~39s key-light orbit — the
      // moving light visibly steps. So idle at 60fps: indistinguishable
      // from 120 for a light that takes half a minute to cross, and still
      // half the work of rendering uncapped on a ProMotion display.
      //
      // Anyone who genuinely needs the GPU back has lite mode, which drops
      // the shader entirely.
      let lastRender = -1;
      // …except under prefers-reduced-motion, where a constantly shifting
      // light is the thing the setting exists to suppress.
      const reducedMotion = typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const frameIntervalMs = quality.frameIntervalMs > 0 ? quality.frameIntervalMs : 1000 / 60;
      const IDLE_FRAME_MS = reducedMotion ? 1000 / 10 : frameIntervalMs;
      const reveal = material.uniforms.uReveal as { value: number };

      // ── Quality governor ────────────────────────────────────────────
      // The shader's cost is dominated by resolution, and whether the machine
      // can afford full resolution is not knowable up front: the same laptop
      // is fine with nothing else open and starved with two other browsers
      // holding the GPU. So measure instead of guess.
      //
      // Every rAF callback is a frame the compositor actually delivered, so
      // the gap between callbacks is the real display cadence — no
      // instrumentation needed. `native` learns the display's own interval
      // (8.3ms at 120Hz, 16.7 at 60) as the fastest median we have seen, and
      // a median well above it means frames are being missed. Two bad windows
      // in a row drop us to half resolution; four good ones earn it back.
      // Hysteresis is deliberately asymmetric — dropping is cheap and
      // reversible, oscillating between tiers is what would be visible.
      let native = Infinity;
      let gaps: number[] = [];
      let bad = 0, good = 0, lowered = false, lastFrame = -1;
      // Only one depth layer is expected at a time, but during a painting
      // crossfade the outgoing one may clean up after the incoming one has
      // already published its tier — ownership stops it clearing the new one.
      const qualityToken = Symbol('atmosphere-quality');
      const publishQuality = (tier: '1' | '2') => {
        qualityOwner = qualityToken;
        document.documentElement.setAttribute('data-atm-quality', tier);
      };
      const clearQuality = () => {
        if (qualityOwner !== qualityToken) return;
        qualityOwner = null;
        document.documentElement.removeAttribute('data-atm-quality');
      };
      publishQuality('2');
      const applyDpr = (next: number) => {
        if (next === dpr) return;
        dpr = next;
        renderer.setPixelRatio(dpr);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        // The other layers read this to shed their own cost in order.
        publishQuality(next === FULL_DPR ? '2' : '1');
      };
      const governor = (now: number) => {
        if (lastFrame >= 0) gaps.push(now - lastFrame);
        lastFrame = now;
        if (gaps.length < 90) return;
        gaps.sort((a, b) => a - b);
        const median = gaps[gaps.length >> 1];
        gaps = [];
        // Ignore the pathological gaps a backgrounded or stalled tab produces;
        // they say nothing about whether the shader is affordable.
        if (median > 100) return;
        native = Math.min(native, median);
        if (median > native * 1.6) { bad++; good = 0; } else if (median < native * 1.2) { good++; bad = 0; }
        if (!lowered && bad >= 2) { lowered = true; applyDpr(LOW_DPR); bad = 0; }
        else if (lowered && good >= 4) { lowered = false; applyDpr(FULL_DPR); good = 0; }
        else if (lowered && bad >= 6) {
          // Half resolution did not buy the frames back, so the slow cadence
          // is not ours to fix — a 60Hz display we mistook for a stalled
          // 120Hz one, or a machine busy elsewhere. Re-learn the baseline and
          // give the full-quality image back rather than keeping it degraded
          // for a jank we are not causing.
          native = Infinity; bad = 0; good = 0; lowered = false; applyDpr(FULL_DPR);
        }
      };
      // Moving between displays changes the native cadence out from under the
      // baseline; drop what we learned and measure the new screen.
      const relearn = () => { native = Infinity; gaps = []; bad = 0; good = 0; };

      const draw = (now: number) => {
        rafId = requestAnimationFrame(draw);
        governor(now);
        const tNow = (performance.now() - start) / 1000;

        const active =
          reveal.value < 1 ||                            // dissolve-in on mount
          Math.abs(focalTarget - focalCur) > 0.0008 ||   // scroll-focal still easing
          tNow - (material.uniforms.uPulseTime as { value: number }).value < 2.0; // click ripple
        // 0.75× the target interval, not the interval itself: on a 120Hz
        // display frames arrive every 8.3ms, so a strict `< 16.67` test
        // rejects the 8.3ms gap AND (with any jitter) sometimes the 16.6ms
        // one too, landing at ~48fps instead of 60. The slack makes the
        // every-other-frame cadence stable.
        //
        // But every-other-frame IS the judder on a 120Hz display (the
        // living relief + shader wobble move continuously), so once the
        // governor has learned a fast native cadence and the GPU is coping
        // (not lowered), render every vsync. Any missed frames re-arm the
        // old gate via lowered automatically.
        // Constrained devices keep their reduced cadence even on a 120Hz
        // screen: only the unrestricted profile may chase every vsync.
        const idleMs = quality.frameIntervalMs === 0 && !lowered && native < 12
          ? 0
          : IDLE_FRAME_MS * 0.75;
        if (!active && lastRender >= 0 && now - lastRender < idleMs) return;
        lastRender = now;

        (material.uniforms.uTime as { value: number }).value = tNow;

        // Living relief — the key wobbles slowly around the scene's light
        // so the bas-relief shadows keep shifting, brushstrokes and ridges
        // reading as sculpted rather than painted flat.
        const az = tNow * 0.16;
        const L = sceneLight ? sceneLight.dir : [-0.7, 0.6, 0.9];
        (material.uniforms.uLightDir.value as InstanceType<typeof THREE.Vector3>)
          .set(L[0] + Math.cos(az) * 0.16, L[1] + Math.sin(az * 0.7) * 0.08, L[2] + Math.sin(az) * 0.12).normalize();

        // Dissolve-in over 1.3s on mount.
        if (reveal.value < 1) reveal.value = Math.min(1, tNow / 1.3);

        // Focal plane eased toward the scroll-derived target (computed off
        // the hot path by updateFocalTarget). No layout reads happen here, so
        // the loop never forces a reflow mid-scroll.
        focalCur += (focalTarget - focalCur) * 0.05;
        (material.uniforms.uFocal as { value: number }).value = focalCur;

        if (!sceneLight) {
          const phase = document.documentElement.getAttribute('data-time-phase') || 'day';
          const sun = PHASE_SUN[phase] ?? PHASE_SUN.day;
          (material.uniforms.uSunUv.value as InstanceType<typeof THREE.Vector2>).set(sun.uv[0], sun.uv[1]);
          (material.uniforms.uSunOn as { value: number }).value = sun.on;
        }
        renderer.render(scene, camera);
      };
      rafId = requestAnimationFrame(draw);

      // Pause the render loop when the tab is hidden — no point burning
      // GPU on an off-screen atmosphere. Resume on return.
      const onVis = () => {
        if (document.hidden) {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        } else if (!rafId) {
          rafId = requestAnimationFrame(draw);
        }
      };
      document.addEventListener('visibilitychange', onVis);

      cleanup = () => {
        offLight();
        window.removeEventListener('resize', resize);
        window.removeEventListener('scroll', updateFocalTarget);
        focalRO.disconnect();
        window.removeEventListener('click', onClick);
        window.removeEventListener('keydown', onAnaglyphKey);
        document.removeEventListener('visibilitychange', onVis);
        clearQuality();
        if (rafId) cancelAnimationFrame(rafId);
        geom.dispose();
        material.dispose();
        paintingTex.dispose();
        depthTex.dispose();
        renderer.dispose();
      };

      setReady(true);
      setFallback(false);
    })().catch((err) => {
      // Renderer/context creation can throw on a degraded GPU. Keep the
      // static <img> and retry on the next tab foreground.
      if (cancelled) return;
      console.warn('[atmosphere] depth painting boot failed', err);
      setReady(false);
      setFallback(true);
      armReprobe();
    });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', reprobeOnVisible);
      canvasEl?.removeEventListener('webglcontextlost', onContextLost);
      canvasEl?.removeEventListener('webglcontextrestored', onContextRestored);
      cleanup?.();
    };
  }, [src, paintingKey, forceStatic, attempt]);

  return (
    <>
      {/* Plain image while depth + Three.js scene boot, and as the
          permanent fallback when WebGL/WebGPU/WASM all fail. */}
      {fallback && (
        <img
          className={className}
          src={src}
          alt=""
          loading="eager"
          decoding="async"
          style={{ ...style, opacity }}
        />
      )}
      <canvas
        ref={canvasRef}
        className={className}
        aria-hidden="true"
        style={{
          ...style,
          opacity: ready && !fallback ? opacity : 0,
          transition: 'opacity 700ms ease',
          pointerEvents: 'none',
          position: 'absolute',
          inset: 0,
        }}
      />
    </>
  );
}
