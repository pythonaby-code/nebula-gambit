import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  MeshPhysicalMaterial,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';

export function createStarSpriteTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(218,192,255,0.92)');
  grad.addColorStop(0.55, 'rgba(130,86,255,0.32)');
  grad.addColorStop(1, 'rgba(40,10,90,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a MeshPhysicalMaterial patched via onBeforeCompile to render a swirling
 * animated galaxy nebula with pinpoint stars and bloom-ready emissive veins
 * while preserving full Three.js SkinnedMesh skeletal animation and PBR shadows!
 */
export function createGalaxyMaterial(options?: {
  emissiveBoost?: number;
  roughness?: number;
  metalness?: number;
  fadeForearm?: boolean;
}): {
  material: MeshPhysicalMaterial;
  uniforms: { uTime: { value: number }; uBoost: { value: number } };
} {
  const fadeForearm = Boolean(options?.fadeForearm);
  const uniforms = {
    uTime: { value: 0 },
    uBoost: { value: options?.emissiveBoost ?? 2.45 },
  };

  const material = new MeshPhysicalMaterial({
    color: new Color('#070412'),
    roughness: options?.roughness ?? 0.28,
    metalness: options?.metalness ?? 0.35,
    clearcoat: 0.65,
    clearcoatRoughness: 0.2,
    emissive: new Color('#14082c'),
    emissiveIntensity: 0.22,
    envMapIntensity: 0.9,
    transparent: fadeForearm,
    depthWrite: true,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBoost = uniforms.uBoost;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGalaxyWorldPos;
        varying vec3 vGalaxyLocalPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vGalaxyLocalPos = position;
        vec4 galWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          galWp = instanceMatrix * galWp;
        #endif
        galWp = modelMatrix * galWp;
        vGalaxyWorldPos = galWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uBoost;
        varying vec3 vGalaxyWorldPos;
        varying vec3 vGalaxyLocalPos;

        float galHash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float galNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = galHash31(i + vec3(0.0,0.0,0.0));
          float n100 = galHash31(i + vec3(1.0,0.0,0.0));
          float n010 = galHash31(i + vec3(0.0,1.0,0.0));
          float n110 = galHash31(i + vec3(1.0,1.0,0.0));
          float n001 = galHash31(i + vec3(0.0,0.0,1.0));
          float n101 = galHash31(i + vec3(1.0,0.0,1.0));
          float n011 = galHash31(i + vec3(0.0,1.0,1.0));
          float n111 = galHash31(i + vec3(1.0,1.0,1.0));
          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          float nxy0 = mix(nx00, nx10, f.y);
          float nxy1 = mix(nx01, nx11, f.y);
          return mix(nxy0, nxy1, f.z);
        }

        float galFbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * galNoise(p);
            p = p * 2.07 + vec3(11.3, 7.1, 17.9);
            a *= 0.5;
          }
          return v;
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 gp = vGalaxyLocalPos * 4.5 + vGalaxyWorldPos * 2.2;
        float t = uTime * 0.28;
        float warp = galFbm(gp * 0.8 + vec3(t * 0.4, -t * 0.3, t * 0.25));
        float neb1 = galFbm(gp * 1.4 + vec3(warp * 2.1 + t * 0.2, warp * 1.3, -t * 0.2));
        float neb2 = galFbm(gp * 2.2 - vec3(t * 0.25, warp * 1.8, warp * 0.9));

        vec3 colDeep = vec3(0.02, 0.01, 0.08);
        vec3 colViolet = vec3(0.38, 0.12, 0.85);
        vec3 colMagenta = vec3(0.92, 0.18, 0.66);
        vec3 colCyan = vec3(0.14, 0.78, 1.0);

        vec3 nebula = mix(colDeep, colViolet, smoothstep(0.38, 0.74, neb1));
        nebula = mix(nebula, colMagenta, smoothstep(0.58, 0.90, neb1 * neb2 * 1.65));
        nebula += colCyan * smoothstep(0.68, 0.96, neb2) * 0.65;

        // Smooth circular pinpoint twinkling stars in uniform world space (works cleanly on both hand & body)
        vec3 sp = vGalaxyWorldPos * 36.0;
        vec3 starCell = floor(sp);
        vec3 starLocal = fract(sp) - 0.5;
        float starRnd = galHash31(starCell);
        vec3 jitter = vec3(
          fract(starRnd * 13.7) - 0.5,
          fract(starRnd * 29.3) - 0.5,
          fract(starRnd * 47.1) - 0.5
        ) * 0.45;
        float dist = length(starLocal - jitter);
        float starDot = smoothstep(0.11, 0.015, dist) * step(0.935, starRnd);
        float twinkle = 0.55 + 0.45 * sin(uTime * 4.5 + starRnd * 62.0);
        vec3 starColor = mix(vec3(0.82, 0.92, 1.0), vec3(1.0, 0.80, 0.98), fract(starRnd * 17.3));
        vec3 stars = starColor * starDot * twinkle * 3.4;

        // Celestial Fresnel rim
        vec3 viewDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - max(0.0, dot(normalize(normal), viewDir)), 3.0);
        vec3 rim = mix(colViolet, colCyan, fresnel) * fresnel * 0.92;

        float galFade = ${fadeForearm ? 'smoothstep(0.06, 0.56, vGalaxyLocalPos.y)' : '1.0'};
        totalEmissiveRadiance += (nebula * 0.56 + stars + rim) * uBoost * galFade;`
      );
    if (fadeForearm) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `float galAlphaFade = smoothstep(0.06, 0.56, vGalaxyLocalPos.y);
        gl_FragColor.a *= galAlphaFade;
        #include <dithering_fragment>`
      );
    }
  };

  material.customProgramCacheKey = () =>
    `nebula-galaxy-v2-${options?.emissiveBoost ?? 2.45}-${fadeForearm ? 'fade' : 'solid'}`;
  return { material, uniforms };
}

/**
 * Pooled cosmic starlight trail + orbiting dust swarm for Astra's galaxy hand.
 */
export class GalaxyParticleSystem {
  readonly auraPoints: Points;
  readonly trailPoints: Points;
  private auraBasePositions: Float32Array;
  private auraPhases: Float32Array;
  private trailPositions: Float32Array;
  private trailVelocities: Float32Array;
  private trailColors: Float32Array;
  private trailLives: Float32Array;
  private trailCursor = 0;
  private readonly trailCount = 260;
  private readonly auraCount = 96;
  private starTex: CanvasTexture;
  private emitAccum = 0;

  constructor() {
    this.starTex = createStarSpriteTexture();

    // 1. Orbiting starlight aura attached near hand/wrist
    const auraGeo = new BufferGeometry();
    const auraPos = new Float32Array(this.auraCount * 3);
    const auraCol = new Float32Array(this.auraCount * 3);
    this.auraBasePositions = new Float32Array(this.auraCount * 3);
    this.auraPhases = new Float32Array(this.auraCount);

    const palette = [new Color('#c084fc'), new Color('#38bdf8'), new Color('#f472b6'), new Color('#ffffff')];
    for (let i = 0; i < this.auraCount; i++) {
      const r = 0.045 + Math.random() * 0.095;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.35) * 0.14;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      auraPos[i * 3] = x;
      auraPos[i * 3 + 1] = y;
      auraPos[i * 3 + 2] = z;
      this.auraBasePositions[i * 3] = x;
      this.auraBasePositions[i * 3 + 1] = y;
      this.auraBasePositions[i * 3 + 2] = z;
      this.auraPhases[i] = Math.random() * Math.PI * 2;

      const c = palette[i % palette.length];
      auraCol[i * 3] = c.r;
      auraCol[i * 3 + 1] = c.g;
      auraCol[i * 3 + 2] = c.b;
    }

    auraGeo.setAttribute('position', new BufferAttribute(auraPos, 3));
    auraGeo.setAttribute('color', new BufferAttribute(auraCol, 3));

    const auraMat = new PointsMaterial({
      size: 0.022,
      map: this.starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.auraPoints = new Points(auraGeo, auraMat);
    this.auraPoints.frustumCulled = false;

    // 2. World-space motion trail emitted while Astra's hand moves
    const trailGeo = new BufferGeometry();
    this.trailPositions = new Float32Array(this.trailCount * 3);
    this.trailVelocities = new Float32Array(this.trailCount * 3);
    this.trailColors = new Float32Array(this.trailCount * 3);
    this.trailLives = new Float32Array(this.trailCount);

    for (let i = 0; i < this.trailCount; i++) {
      this.trailPositions[i * 3 + 1] = -99; // hidden below scene
    }

    trailGeo.setAttribute('position', new BufferAttribute(this.trailPositions, 3));
    trailGeo.setAttribute('color', new BufferAttribute(this.trailColors, 3));

    const trailMat = new PointsMaterial({
      size: 0.032,
      map: this.starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.trailPoints = new Points(trailGeo, trailMat);
    this.trailPoints.frustumCulled = false;
  }

  emitBurst(worldPos: Vector3, count = 4): void {
    const palette = [
      [0.78, 0.45, 1.0],
      [0.24, 0.84, 1.0],
      [1.0, 0.35, 0.78],
      [1.0, 0.96, 1.0],
    ];
    for (let n = 0; n < count; n++) {
      const i = this.trailCursor;
      this.trailCursor = (this.trailCursor + 1) % this.trailCount;
      this.trailPositions[i * 3] = worldPos.x + (Math.random() - 0.5) * 0.07;
      this.trailPositions[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.05;
      this.trailPositions[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.07;
      this.trailVelocities[i * 3] = (Math.random() - 0.5) * 0.05;
      this.trailVelocities[i * 3 + 1] = 0.02 + Math.random() * 0.055;
      this.trailVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
      this.trailLives[i] = 0.65 + Math.random() * 0.55;
      const c = palette[(i + n) % palette.length];
      this.trailColors[i * 3] = c[0];
      this.trailColors[i * 3 + 1] = c[1];
      this.trailColors[i * 3 + 2] = c[2];
    }
  }

  update(dt: number, elapsed: number, emitting: boolean, emitterWorldPos: Vector3): void {
    // Animate orbiting aura stars
    const auraPos = this.auraPoints.geometry.getAttribute('position') as BufferAttribute;
    const arr = auraPos.array as Float32Array;
    for (let i = 0; i < this.auraCount; i++) {
      const bx = this.auraBasePositions[i * 3];
      const by = this.auraBasePositions[i * 3 + 1];
      const bz = this.auraBasePositions[i * 3 + 2];
      const phase = this.auraPhases[i];
      const angle = elapsed * (0.9 + (i % 5) * 0.16) + phase;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      arr[i * 3] = bx * ca - bz * sa;
      arr[i * 3 + 1] = by + Math.sin(elapsed * 2.1 + phase) * 0.018;
      arr[i * 3 + 2] = bx * sa + bz * ca;
    }
    auraPos.needsUpdate = true;

    // Emit trail particles along the galaxy hand's motion path
    if (emitting) {
      this.emitAccum += dt;
      while (this.emitAccum >= 0.016) {
        this.emitAccum -= 0.016;
        this.emitBurst(emitterWorldPos, 3);
      }
    }

    // Update trail pool
    const trailPosAttr = this.trailPoints.geometry.getAttribute('position') as BufferAttribute;
    const trailColAttr = this.trailPoints.geometry.getAttribute('color') as BufferAttribute;
    let dirty = false;
    for (let i = 0; i < this.trailCount; i++) {
      if (this.trailLives[i] <= 0) continue;
      dirty = true;
      this.trailLives[i] -= dt;
      if (this.trailLives[i] <= 0) {
        this.trailLives[i] = 0;
        this.trailPositions[i * 3 + 1] = -99;
        continue;
      }
      this.trailPositions[i * 3] += this.trailVelocities[i * 3] * dt;
      this.trailPositions[i * 3 + 1] += this.trailVelocities[i * 3 + 1] * dt;
      this.trailPositions[i * 3 + 2] += this.trailVelocities[i * 3 + 2] * dt;
      const fade = Math.max(0.01, this.trailLives[i]);
      this.trailColors[i * 3] *= Math.pow(fade, dt * 1.4);
      this.trailColors[i * 3 + 1] *= Math.pow(fade, dt * 1.4);
      this.trailColors[i * 3 + 2] *= Math.pow(fade, dt * 1.4);
    }
    if (dirty) {
      trailPosAttr.needsUpdate = true;
      trailColAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.auraPoints.geometry.dispose();
    (this.auraPoints.material as PointsMaterial).dispose();
    this.trailPoints.geometry.dispose();
    (this.trailPoints.material as PointsMaterial).dispose();
    this.starTex.dispose();
  }
}
