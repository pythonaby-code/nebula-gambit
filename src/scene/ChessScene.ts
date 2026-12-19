import {
  ACESFilmicToneMapping,
  AmbientLight,
  Color,
  DirectionalLight,
  FogExp2,
  HalfFloatType,
  HemisphereLight,
  MOUSE,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Scene,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { CoachConfig } from '../data/coaches';
import { BOARD_TOP_Y } from './boardCoords';
import { BoardController } from './BoardController';
import { DragController, type DragCallbacks } from './DragController';
import { EnvironmentBuilder } from './EnvironmentBuilder';
import { HandAnimator } from './HandAnimator';
import { SeatedOpponent } from './SeatedOpponent';

export type SceneTheme = 'light' | 'dark';

interface CameraGoal {
  pos: Vector3;
  target: Vector3;
  t: number;
  dur: number;
  startPos: Vector3;
  startTarget: Vector3;
}

export class ChessScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly board = new BoardController();
  readonly hand: HandAnimator;
  readonly env = new EnvironmentBuilder();
  readonly opponent = new SeatedOpponent();

  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private drag: DragController | null = null;
  private container: HTMLElement;

  private pmrem: PMREMGenerator;
  private hdriLight: Texture | null = null;
  private hdriDark: Texture | null = null;
  private theme: SceneTheme = 'dark';
  private bloomEnabled = true;

  private keyLight: DirectionalLight;
  private fillLight: DirectionalLight;
  private rimLight: PointLight;
  private hemiLight: HemisphereLight;
  private ambientLight: AmbientLight;
  private astraGlowLight: PointLight;

  private rafId: number | null = null;
  private lastTime = 0;
  private menuOrbit = true;
  private menuOrbitAngle = 0.25;
  private camGoal: CameraGoal | null = null;
  private resizeObserver: ResizeObserver;

  // FPS telemetry
  private frameAccum = 0;
  private frameCount = 0;
  private currentFps = 0;
  private onFpsUpdate?: (fps: number) => void;

  constructor(container: HTMLElement, onFpsUpdate?: (fps: number) => void) {
    this.container = container;
    this.onFpsUpdate = onFpsUpdate;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(40, w / h, 0.04, 24);
    this.camera.position.set(0.0, BOARD_TOP_Y + 0.56, 0.72);

    // OrbitControls: RMB rotates camera, wheel zooms, touch 1-finger on empty space / 2-finger pinch zooms
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.38;
    this.controls.maxDistance = 1.95;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = 1.4;
    this.controls.target.set(0, BOARD_TOP_Y + 0.03, 0);
    this.controls.mouseButtons = {
      LEFT: null as unknown as MOUSE,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.ROTATE,
    };
    this.controls.touches = {
      ONE: TOUCH.ROTATE,
      TWO: TOUCH.DOLLY_ROTATE,
    };
    this.controls.update();

    // Prevent browser context menu on canvas so RMB orbit feels seamless
    this.renderer.domElement.addEventListener('contextmenu', this.preventContext);

    // Postprocessing composer with MSAA render target + selective UnrealBloomPass (Astra glow)
    const rt = new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(w, h), 0.32, 0.32, 1.45);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.pmrem = new PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    // Lighting rig
    this.hemiLight = new HemisphereLight('#fff6e8', '#2c221d', 0.45);
    this.ambientLight = new AmbientLight('#ffffff', 0.18);

    this.keyLight = new DirectionalLight('#fff1d6', 2.4);
    this.keyLight.position.set(1.6, 2.55, 1.35);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 7.0;
    const sc = 1.35;
    this.keyLight.shadow.camera.left = -sc;
    this.keyLight.shadow.camera.right = sc;
    this.keyLight.shadow.camera.top = sc;
    this.keyLight.shadow.camera.bottom = -sc;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.015;
    this.keyLight.shadow.radius = 2.6;

    this.fillLight = new DirectionalLight('#b9d0ff', 0.85);
    this.fillLight.position.set(-1.5, 1.75, -1.1);

    this.rimLight = new PointLight('#ffe3b5', 1.4, 5.5, 1.6);
    this.rimLight.position.set(0, 1.98, 0);

    this.astraGlowLight = new PointLight('#9333ea', 0, 1.8, 2.2);
    this.astraGlowLight.position.set(0.55, BOARD_TOP_Y + 0.35, -1.12);

    this.scene.add(
      this.hemiLight,
      this.ambientLight,
      this.keyLight,
      this.fillLight,
      this.rimLight,
      this.astraGlowLight
    );

    this.hand = new HandAnimator(this.board);
    this.scene.add(this.env.group, this.board.group, this.opponent.group, this.hand.group);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.startLoop();
  }

  private preventContext = (e: MouseEvent): void => {
    e.preventDefault();
  };

  attachDrag(callbacks: DragCallbacks): void {
    this.drag?.dispose();
    this.drag = new DragController(
      this.renderer.domElement,
      this.camera,
      this.controls,
      this.board,
      callbacks
    );
  }

  clearSelection(): void {
    this.drag?.clearSelection();
  }

  async loadAssets(onProgress?: (stage: 'scene' | 'hand') => void): Promise<void> {
    const gltfLoader = new GLTFLoader();
    const rgbeLoader = new RGBELoader();

    onProgress?.('scene');
    const [lightHdr, darkHdr] = await Promise.all([
      rgbeLoader.loadAsync('./assets/hdri/anniversary_lounge_1k.hdr'),
      rgbeLoader.loadAsync('./assets/hdri/billiard_hall_1k.hdr'),
      this.env.loadFurniture(gltfLoader),
      this.board.load(gltfLoader),
      this.opponent.load(gltfLoader),
    ]);

    this.hdriLight = this.pmrem.fromEquirectangular(lightHdr).texture;
    this.hdriDark = this.pmrem.fromEquirectangular(darkHdr).texture;
    lightHdr.dispose();
    darkHdr.dispose();

    onProgress?.('hand');
    await this.hand.load(gltfLoader);

    this.applyTheme(this.theme);
  }

  applyTheme(theme: SceneTheme): void {
    this.theme = theme;
    this.env.applyTheme(theme);
    this.board.applyTheme(theme);

    if (theme === 'light') {
      this.scene.background = new Color('#dcd3c4');
      this.scene.fog = new FogExp2('#dcd3c4', 0.032);
      if (this.hdriLight) this.scene.environment = this.hdriLight;
      this.scene.environmentIntensity = 0.72;
      this.renderer.toneMappingExposure = 0.90;
      this.keyLight.color.set('#fff4e0');
      this.keyLight.intensity = 1.65;
      this.fillLight.color.set('#c4d8ff');
      this.fillLight.intensity = 0.55;
      this.hemiLight.intensity = 0.45;
      this.ambientLight.intensity = 0.12;
      this.rimLight.intensity = 0.35;
    } else {
      this.scene.background = new Color('#0d1018');
      this.scene.fog = new FogExp2('#0d1018', 0.055);
      if (this.hdriDark) this.scene.environment = this.hdriDark;
      this.scene.environmentIntensity = 0.85;
      this.renderer.toneMappingExposure = 0.96;
      this.keyLight.color.set('#ffe7c2');
      this.keyLight.intensity = 1.45;
      this.fillLight.color.set('#8ab4f8');
      this.fillLight.intensity = 0.42;
      this.hemiLight.intensity = 0.25;
      this.ambientLight.intensity = 0.08;
      this.rimLight.intensity = 0.95;
    }
  }

  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
  }

  setCoachVisual(coach: CoachConfig | null): void {
    this.opponent.applyCoach(coach);
    this.astraGlowLight.intensity = coach?.isGalaxy ? 0.25 : 0;
  }

  setMenuOrbit(active: boolean): void {
    this.menuOrbit = active;
    if (active) {
      this.camGoal = null;
      this.controls.target.set(0, BOARD_TOP_Y + 0.06, 0);
    }
  }

  focusSide(side: 'w' | 'b', duration = 0.85): void {
    this.menuOrbit = false;
    const zSign = side === 'w' ? 1 : -1;
    const target = new Vector3(0, BOARD_TOP_Y + 0.04, 0);
    const goalPos = new Vector3(0, BOARD_TOP_Y + 0.64, 0.90 * zSign);
    this.camGoal = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      pos: goalPos,
      target,
      t: 0,
      dur: duration,
    };
  }

  flipCamera(): void {
    this.menuOrbit = false;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.x = -offset.x;
    offset.z = -offset.z;
    const nextPos = this.controls.target.clone().add(offset);
    this.camGoal = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      pos: nextPos,
      target: this.controls.target.clone(),
      t: 0,
      dur: 0.72,
    };
  }

  getFps(): number {
    return this.currentFps;
  }

  getMemoryStats(): { geometries: number; textures: number; calls: number; triangles: number } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      if (this.menuOrbit) {
        this.menuOrbitAngle += dt * 0.14;
        const r = 1.04;
        this.camera.position.set(
          Math.sin(this.menuOrbitAngle) * r,
          BOARD_TOP_Y + 0.48 + Math.sin(this.menuOrbitAngle * 0.7) * 0.04,
          Math.cos(this.menuOrbitAngle) * r
        );
        this.controls.target.set(0, BOARD_TOP_Y + 0.08, -0.04);
      } else if (this.camGoal) {
        this.camGoal.t += dt;
        const uRaw = Math.min(1, this.camGoal.t / this.camGoal.dur);
        const u = 1 - Math.pow(1 - uRaw, 3);
        this.camera.position.lerpVectors(this.camGoal.startPos, this.camGoal.pos, u);
        this.controls.target.lerpVectors(this.camGoal.startTarget, this.camGoal.target, u);
        if (uRaw >= 1) this.camGoal = null;
      }

      this.controls.update();
      this.board.update(dt);
      this.hand.update(dt);
      this.opponent.update(dt);

      if (this.bloomEnabled) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      this.frameAccum += dt;
      this.frameCount++;
      if (this.frameAccum >= 0.5) {
        this.currentFps = Math.round(this.frameCount / this.frameAccum);
        this.frameAccum = 0;
        this.frameCount = 0;
        this.onFpsUpdate?.(this.currentFps);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('contextmenu', this.preventContext);
    this.drag?.dispose();
    this.board.dispose();
    this.hand.dispose();
    this.opponent.dispose();
    this.env.dispose();
    this.hdriLight?.dispose();
    this.hdriDark?.dispose();
    this.pmrem.dispose();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
