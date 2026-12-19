import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  Matrix4,
  Mesh,
  type MeshPhysicalMaterial,
  MeshPhysicalMaterial as PhysMat,
  type Object3D,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PieceSymbol, Square } from 'chess.js';
import { BOARD_TOP_Y, squareToWorld } from './boardCoords';
import type { BoardController, PieceVisual } from './BoardController';
import { createGalaxyMaterial, GalaxyParticleSystem } from './GalaxyHandEffect';

type FingerPose = [number, number, number, number]; // [knuckle, mid, distal, spread] in degrees

interface HandPose {
  wrist: [number, number];
  thumb: FingerPose;
  index: FingerPose;
  middle: FingerPose;
  ring: FingerPose;
  pinky: FingerPose;
}

const OPEN_POSE: HandPose = {
  wrist: [14, 0],
  thumb: [14, 16, 10, -16],
  index: [20, 22, 12, -4],
  middle: [24, 26, 14, 0],
  ring: [32, 36, 18, 4],
  pinky: [40, 44, 20, 8],
};

const GRIP_POSE: HandPose = {
  wrist: [18, 0],
  thumb: [42, 38, 24, -22],
  index: [52, 54, 34, -2],
  middle: [56, 56, 36, 0],
  ring: [68, 72, 42, 4],
  pinky: [74, 78, 46, 8],
};

const DEG = Math.PI / 180;

interface BoneRecord {
  node: Object3D;
  restQuat: Quaternion;
}

export interface HandMoveRequest {
  color: 'w' | 'b';
  piece: PieceVisual;
  from: Square;
  to: Square;
  capturedPiece: PieceVisual | null;
  castleRook?: { piece: PieceVisual; from: Square; to: Square };
  promotion?: PieceSymbol;
  isGalaxy: boolean;
  onPickup?: () => void;
  onCaptureRemove?: () => void;
  onPlace?: () => void;
  onPromote?: () => void;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerpPose(a: HandPose, b: HandPose, u: number): HandPose {
  const mix = (x: number, y: number) => x + (y - x) * u;
  const mixF = (fa: FingerPose, fb: FingerPose): FingerPose => [
    mix(fa[0], fb[0]),
    mix(fa[1], fb[1]),
    mix(fa[2], fb[2]),
    mix(fa[3], fb[3]),
  ];
  return {
    wrist: [mix(a.wrist[0], b.wrist[0]), mix(a.wrist[1], b.wrist[1])],
    thumb: mixF(a.thumb, b.thumb),
    index: mixF(a.index, b.index),
    middle: mixF(a.middle, b.middle),
    ring: mixF(a.ring, b.ring),
    pinky: mixF(a.pinky, b.pinky),
  };
}

function createSkinTextures(): { map: CanvasTexture; roughnessMap: CanvasTexture } {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e5be9e';
  ctx.fillRect(0, 0, size, size);

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#a0a0a0';
  rctx.fillRect(0, 0, size, size);

  // Subtle organic skin tone variation + pores
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const tone = Math.random() > 0.5 ? 'rgba(210,130,98,0.06)' : 'rgba(255,228,205,0.07)';
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, 2, 2);

    const rv = Math.floor(138 + Math.random() * 44);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }
  const map = new CanvasTexture(c);
  const roughnessMap = new CanvasTexture(rc);
  return { map, roughnessMap };
}

interface KeyframeTask {
  phase:
    | 'enter'
    | 'descend_pick'
    | 'grip'
    | 'carry'
    | 'release'
    | 'glide_rook'
    | 'descend_rook'
    | 'grip_rook'
    | 'carry_rook'
    | 'release_rook'
    | 'exit';
  dur: number;
  startPos: Vector3;
  endPos: Vector3;
  arcH: number;
  startGrip: number;
  endGrip: number;
  onEnter?: () => void;
  onMid?: () => void;
  onExit?: () => void;
}

/**
 * Rigged 3D Hand (SkinnedMesh, CC0 Blender Studio Human Base Meshes via PabloMesquida/the-hand).
 * Stays completely hidden when idle, enters smoothly from off-frame after a move,
 * grips the piece, transfers it along a graceful arc (and the Rook for castling!),
 * removes captured pieces, releases, and exits frame.
 * Astra uses a custom swirling Galaxy Nebula material with twinkling stars, bloom, and starlight trail!
 */
export class HandAnimator {
  readonly group = new Group();
  private pivot = new Group();
  private modelMount = new Group();
  private skinnedMesh: SkinnedMesh | null = null;
  private bones = new Map<string, BoneRecord>();
  private humanSkinMat: MeshPhysicalMaterial;
  private galaxyMat: MeshPhysicalMaterial;
  private galaxyUniforms: { uTime: { value: number }; uBoost: { value: number } };
  private particles = new GalaxyParticleSystem();
  private skinTextures: { map: CanvasTexture; roughnessMap: CanvasTexture };
  private sleeveGroup = new Group();
  private sleeveMat: MeshPhysicalMaterial;
  private cuffMat: MeshPhysicalMaterial;

  private board: BoardController;
  private pinchLocalOffset = new Vector3(0, 0, 0);
  private thumbTipBone: Object3D | null = null;
  private indexTipBone: Object3D | null = null;

  private active = false;
  private activeIsGalaxy = false;
  private tasks: KeyframeTask[] = [];
  private taskIdx = 0;
  private taskTime = 0;
  private taskMidFired = false;
  private taskEntered = false;
  private carriedPiece: PieceVisual | null = null;
  private carriedOffset = new Vector3();
  private onComplete: (() => void) | null = null;
  private elapsed = 0;
  private tmpWorld = new Vector3();

  constructor(board: BoardController) {
    this.board = board;

    this.skinTextures = createSkinTextures();
    this.humanSkinMat = new PhysMat({
      map: this.skinTextures.map,
      roughnessMap: this.skinTextures.roughnessMap,
      color: new Color('#dfb391'),
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.28,
      sheenColor: new Color('#e8b298'),
      sheenRoughness: 0.72,
      envMapIntensity: 0.65,
    });

    this.sleeveMat = new PhysMat({
      color: new Color('#1f2530'),
      roughness: 0.86,
      metalness: 0.04,
      sheen: 0.42,
      sheenColor: new Color('#475569'),
      sheenRoughness: 0.72,
      envMapIntensity: 0.45,
    });
    this.cuffMat = new PhysMat({
      color: new Color('#e8e4dc'),
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.5,
    });

    // Tailored jacket sleeve + crisp shirt cuff hiding raw forearm cut-off stump for human hands
    const sleeveMesh = new Mesh(new CylinderGeometry(0.175, 0.255, 0.96, 24), this.sleeveMat);
    sleeveMesh.position.set(0, 0.16, 0);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;

    const cuffMesh = new Mesh(new CylinderGeometry(0.158, 0.172, 0.11, 24), this.cuffMat);
    cuffMesh.position.set(0, 0.655, 0);
    cuffMesh.castShadow = true;
    cuffMesh.receiveShadow = true;

    this.sleeveGroup.add(sleeveMesh, cuffMesh);

    const gal = createGalaxyMaterial({
      emissiveBoost: 1.55,
      roughness: 0.26,
      metalness: 0.32,
      fadeForearm: true,
    });
    this.galaxyMat = gal.material;
    this.galaxyUniforms = gal.uniforms;

    this.pivot.visible = false;
    this.pivot.add(this.modelMount);
    this.pivot.add(this.particles.auraPoints);
    this.particles.auraPoints.position.set(0, 0.04, 0.06);

    this.group.add(this.pivot);
    this.group.add(this.particles.trailPoints);
  }

  async load(loader: GLTFLoader): Promise<void> {
    const gltf = await loader.loadAsync('./assets/models/hand.glb');
    const model = gltf.scene;

    // Realistic anatomical scale (~18cm palm+fingers beside 9.5cm King)
    model.scale.setScalar(0.195);

    // Exact right-handed basis rotation for hand.glb (left hand rest: +X=pinky, -X=thumb, +Y=fingers, +Z=palm):
    //   palm DOWN (-Y), back of hand UP (+Y), fingers reaching forward (-Z) pitched 26° down toward board.
    const pitch = 26 * DEG;
    const xTarget = new Vector3(-1, 0, 0);
    const yTarget = new Vector3(0, -Math.sin(pitch), -Math.cos(pitch)).normalize();
    const zTarget = new Vector3().crossVectors(xTarget, yTarget).normalize();
    const basisMat = new Matrix4().makeBasis(xTarget, yTarget, zTarget);
    const baseQ = new Quaternion().setFromRotationMatrix(basisMat);

    // Subtle natural pronation roll & inward approach yaw for relaxed chess grip
    const naturalTilt = new Quaternion().setFromEuler(new Euler(0, 8 * DEG, -10 * DEG, 'YXZ'));
    model.quaternion.copy(naturalTilt).multiply(baseQ);

    model.traverse((obj) => {
      if (obj.name) {
        this.bones.set(obj.name, {
          node: obj,
          restQuat: obj.quaternion.clone(),
        });
      }
      if (obj instanceof SkinnedMesh) {
        this.skinnedMesh = obj;
        obj.material = this.humanSkinMat;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
    });

    // Attach sleeve directly to forearm bone so it follows forearm posture cleanly
    const forearmNode = this.bones.get('forearm')?.node;
    if (forearmNode) {
      forearmNode.add(this.sleeveGroup);
    }

    this.thumbTipBone = this.bones.get('thumb_03')?.node ?? null;
    this.indexTipBone = this.bones.get('index_03')?.node ?? null;

    this.modelMount.add(model);
    this.applyPose(GRIP_POSE);
    this.calibratePinchOffset();
    this.applyPose(OPEN_POSE);
  }

  private calibratePinchOffset(): void {
    this.pivot.visible = true;
    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.updateMatrixWorld(true);

    if (this.thumbTipBone && this.indexTipBone) {
      const tPos = new Vector3();
      const iPos = new Vector3();
      this.thumbTipBone.getWorldPosition(tPos);
      this.indexTipBone.getWorldPosition(iPos);
      const mid = tPos.add(iPos).multiplyScalar(0.5);
      // Shift modelMount so the pinch fingertip midpoint sits cleanly at pivot (0, 0, 0)
      mid.y += 0.006;
      this.modelMount.position.sub(mid);
      this.pinchLocalOffset.set(0, 0, 0);
    } else {
      this.modelMount.position.set(0, 0.14, 0.14);
    }

    this.pivot.updateMatrixWorld(true);
    this.pivot.visible = false;
  }

  isAnimating(): boolean {
    return this.active;
  }

  playMove(req: HandMoveRequest): Promise<void> {
    this.cancel();

    this.active = true;
    this.activeIsGalaxy = req.isGalaxy;
    if (this.skinnedMesh) {
      this.skinnedMesh.material = req.isGalaxy ? this.galaxyMat : this.humanSkinMat;
    }
    this.sleeveGroup.visible = !req.isGalaxy;
    this.particles.auraPoints.visible = req.isGalaxy;

    // Orient hand approaching from mover's side: White (+Z -> -Z), Black (-Z -> +Z)
    this.pivot.rotation.set(0, req.color === 'w' ? 0 : Math.PI, 0);

    const sideZ = req.color === 'w' ? 0.56 : -0.56;
    const sideX = req.color === 'w' ? -0.34 : 0.34;
    const fromBase = squareToWorld(req.from);
    const toBase = squareToWorld(req.to);
    const gripH = this.board.getPieceHeight(req.piece.type) * 0.72;

    const fromGrip = fromBase.clone().add(new Vector3(0, gripH, 0));
    const fromHover = fromBase.clone().add(new Vector3(0, gripH + 0.125, 0));
    const toGrip = toBase.clone().add(new Vector3(0, gripH, 0));
    const toHover = toBase.clone().add(new Vector3(0, gripH + 0.115, 0));

    const entryPos = new Vector3(sideX + fromBase.x * 0.3, BOARD_TOP_Y + 0.24, sideZ);
    const exitPos = new Vector3(sideX + toBase.x * 0.3, BOARD_TOP_Y + 0.25, sideZ);

    let captureFired = false;
    let placedFired = false;

    const tasks: KeyframeTask[] = [
      {
        phase: 'enter',
        dur: 0.48,
        startPos: entryPos,
        endPos: fromHover,
        arcH: 0.05,
        startGrip: 0,
        endGrip: 0.1,
      },
      {
        phase: 'descend_pick',
        dur: 0.28,
        startPos: fromHover,
        endPos: fromGrip,
        arcH: 0,
        startGrip: 0.1,
        endGrip: 0.2,
      },
      {
        phase: 'grip',
        dur: 0.22,
        startPos: fromGrip,
        endPos: fromGrip,
        arcH: 0,
        startGrip: 0.2,
        endGrip: 1.0,
        onExit: () => {
          this.carriedPiece = req.piece;
          this.carriedPiece.contactShadow.visible = false;
          this.carriedOffset.set(0, -gripH, 0);
          req.onPickup?.();
        },
      },
      {
        phase: 'carry',
        dur: 0.58,
        startPos: fromGrip,
        endPos: toGrip,
        arcH: req.capturedPiece ? 0.125 : 0.095,
        startGrip: 1.0,
        endGrip: 1.0,
        onMid: () => {
          if (req.capturedPiece && !captureFired) {
            captureFired = true;
            this.board.animateCaptureToTray(req.capturedPiece);
            req.onCaptureRemove?.();
          }
        },
        onExit: () => {
          if (req.capturedPiece && !captureFired) {
            captureFired = true;
            this.board.animateCaptureToTray(req.capturedPiece);
            req.onCaptureRemove?.();
          }
          if (!placedFired) {
            placedFired = true;
            this.board.commitPieceSquare(req.piece, req.to);
            this.carriedPiece = null;
            if (req.promotion) {
              this.board.promotePieceVisual(req.piece, req.promotion);
              req.onPromote?.();
            }
            req.onPlace?.();
          }
        },
      },
      {
        phase: 'release',
        dur: 0.24,
        startPos: toGrip,
        endPos: toHover,
        arcH: 0,
        startGrip: 1.0,
        endGrip: 0.05,
      },
    ];

    if (req.castleRook) {
      const rook = req.castleRook;
      const rGripH = this.board.getPieceHeight('r') * 0.72;
      const rFrom = squareToWorld(rook.from).add(new Vector3(0, rGripH, 0));
      const rFromHover = squareToWorld(rook.from).add(new Vector3(0, rGripH + 0.115, 0));
      const rTo = squareToWorld(rook.to).add(new Vector3(0, rGripH, 0));
      const rToHover = squareToWorld(rook.to).add(new Vector3(0, rGripH + 0.11, 0));

      tasks.push(
        {
          phase: 'glide_rook',
          dur: 0.34,
          startPos: toHover,
          endPos: rFromHover,
          arcH: 0.04,
          startGrip: 0.05,
          endGrip: 0.1,
        },
        {
          phase: 'descend_rook',
          dur: 0.22,
          startPos: rFromHover,
          endPos: rFrom,
          arcH: 0,
          startGrip: 0.1,
          endGrip: 0.2,
        },
        {
          phase: 'grip_rook',
          dur: 0.18,
          startPos: rFrom,
          endPos: rFrom,
          arcH: 0,
          startGrip: 0.2,
          endGrip: 1.0,
          onExit: () => {
            this.carriedPiece = rook.piece;
            this.carriedPiece.contactShadow.visible = false;
            this.carriedOffset.set(0, -rGripH, 0);
          },
        },
        {
          phase: 'carry_rook',
          dur: 0.44,
          startPos: rFrom,
          endPos: rTo,
          arcH: 0.11,
          startGrip: 1.0,
          endGrip: 1.0,
          onExit: () => {
            this.board.commitPieceSquare(rook.piece, rook.to);
            this.carriedPiece = null;
          },
        },
        {
          phase: 'release_rook',
          dur: 0.2,
          startPos: rTo,
          endPos: rToHover,
          arcH: 0,
          startGrip: 1.0,
          endGrip: 0.0,
        },
        {
          phase: 'exit',
          dur: 0.44,
          startPos: rToHover,
          endPos: new Vector3(sideX + squareToWorld(rook.to).x * 0.3, BOARD_TOP_Y + 0.25, sideZ),
          arcH: 0.04,
          startGrip: 0.0,
          endGrip: 0.0,
        }
      );
    } else {
      tasks.push({
        phase: 'exit',
        dur: 0.48,
        startPos: toHover,
        endPos: exitPos,
        arcH: 0.045,
        startGrip: 0.05,
        endGrip: 0.0,
      });
    }

    this.tasks = tasks;
    this.taskIdx = 0;
    this.taskTime = 0;
    this.taskMidFired = false;
    this.taskEntered = false;
    this.pivot.position.copy(entryPos);
    this.pivot.visible = true;
    this.applyPose(OPEN_POSE);

    return new Promise<void>((resolve) => {
      this.onComplete = resolve;
    });
  }

  cancel(): void {
    this.active = false;
    this.tasks = [];
    this.taskIdx = 0;
    this.taskTime = 0;
    this.carriedPiece = null;
    this.pivot.visible = false;
    this.particles.auraPoints.visible = false;
    const cb = this.onComplete;
    this.onComplete = null;
    cb?.();
  }

  private applyPose(pose: HandPose): void {
    this.setBoneEuler('hand', pose.wrist[0] * DEG, 0, pose.wrist[1] * DEG);
    const fingers: Array<keyof Omit<HandPose, 'wrist'>> = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    for (const f of fingers) {
      const [c1, c2, c3, spread] = pose[f];
      this.setBoneEuler(`${f}_01`, c1 * DEG, 0, spread * DEG);
      this.setBoneEuler(`${f}_02`, c2 * DEG, 0, 0);
      this.setBoneEuler(`${f}_03`, c3 * DEG, 0, 0);
    }
  }

  private setBoneEuler(name: string, rx: number, ry: number, rz: number): void {
    const rec = this.bones.get(name);
    if (!rec) return;
    const delta = new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ'));
    rec.node.quaternion.copy(rec.restQuat).multiply(delta);
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.activeIsGalaxy) {
      this.galaxyUniforms.uTime.value = this.elapsed;
    }

    this.pivot.getWorldPosition(this.tmpWorld);
    this.particles.update(dt, this.elapsed, this.active && this.activeIsGalaxy, this.tmpWorld);

    if (!this.active || this.taskIdx >= this.tasks.length) return;

    const task = this.tasks[this.taskIdx];
    if (!this.taskEntered) {
      this.taskEntered = true;
      task.onEnter?.();
    }

    this.taskTime += dt;
    const uRaw = Math.min(1, this.taskTime / Math.max(0.001, task.dur));
    const u = easeInOutCubic(uRaw);

    this.pivot.position.lerpVectors(task.startPos, task.endPos, u);
    this.pivot.position.y += Math.sin(uRaw * Math.PI) * task.arcH;

    const grip = task.startGrip + (task.endGrip - task.startGrip) * u;
    this.applyPose(lerpPose(OPEN_POSE, GRIP_POSE, grip));

    if (this.carriedPiece) {
      this.carriedPiece.group.position.copy(this.pivot.position).add(this.carriedOffset);
    }

    if (!this.taskMidFired && uRaw >= 0.48) {
      this.taskMidFired = true;
      task.onMid?.();
    }

    if (uRaw >= 1) {
      task.onExit?.();
      this.taskIdx++;
      this.taskTime = 0;
      this.taskMidFired = false;
      this.taskEntered = false;

      if (this.taskIdx >= this.tasks.length) {
        this.active = false;
        this.pivot.visible = false;
        this.particles.auraPoints.visible = false;
        const cb = this.onComplete;
        this.onComplete = null;
        cb?.();
      }
    }
  }

  getPinchLocalOffset(): Vector3 {
    return this.pinchLocalOffset.clone();
  }

  dispose(): void {
    this.humanSkinMat.dispose();
    this.sleeveMat.dispose();
    this.cuffMat.dispose();
    this.galaxyMat.dispose();
    this.skinTextures.map.dispose();
    this.skinTextures.roughnessMap.dispose();
    this.particles.dispose();
  }
}
