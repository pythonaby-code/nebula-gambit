import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CoachConfig } from '../data/coaches';
import { createGalaxyMaterial, createStarSpriteTexture } from './GalaxyHandEffect';

interface BoneRest {
  node: Object3D;
  restQuat: Quaternion;
}

const WORLD_X = new Vector3(1, 0, 0);
const WORLD_Y = new Vector3(0, 1, 0);
const WORLD_Z = new Vector3(0, 0, 1);

/**
 * Renders the rigged opponent (CesiumMan.glb, CC-BY 4.0) seated cleanly on the
 * opposite dining chair across the chess table, with subtle breathing, head tracking,
 * and Astra's animated galaxy nebula shader.
 *
 * CesiumMan bone layout (verified from GLB):
 *   Every bone's local Y points along model +X (figure's right side).
 *   Rotating a bone around model +X (pitch) bends forward/back in the sagittal plane:
 *     - Negative angle on legs swings thighs FORWARD toward +Z (seated)
 *     - Positive angle on knees bends shins DOWN toward -Y
 *   World-space axis-angle rotations are converted into each bone's parent-local frame
 *   so Z-up Collada bone twists never tilt the opponent sideways!
 */
export class SeatedOpponent {
  readonly group = new Group();
  private modelPivot = new Group();
  private bones = new Map<string, BoneRest>();
  private mesh: SkinnedMesh | Mesh | null = null;
  private humanMaterial: MeshPhysicalMaterial | null = null;
  private galaxyMat: MeshPhysicalMaterial | null = null;
  private galaxyUniforms: { uTime: { value: number }; uBoost: { value: number } } | null = null;
  private cosmicHalo: Points | null = null;
  private starTex: CanvasTexture;
  private isGalaxy = false;
  private isThinking = false;
  private elapsed = 0;
  private seatSide: 'w' | 'b' = 'b';
  private gazeYaw = 0;
  private targetGazeYaw = 0;

  private tmpParentWorldQ = new Quaternion();
  private tmpNodeWorldQ = new Quaternion();
  private tmpAxisRot = new Quaternion();
  private tmpGroupInvQ = new Quaternion();

  constructor() {
    this.starTex = createStarSpriteTexture();
    this.group.position.set(0, 0, -0.78);
    this.group.add(this.modelPivot);
    this.buildCosmicHalo();
  }

  private buildCosmicHalo(): void {
    const count = 84;
    const geo = new BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [new Color('#c084fc'), new Color('#38bdf8'), new Color('#f472b6'), new Color('#ffffff')];
    for (let i = 0; i < count; i++) {
      const r = 0.28 + Math.random() * 0.24;
      const a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 1.0 + (Math.random() - 0.3) * 0.52;
      pos[i * 3 + 2] = Math.sin(a) * r;
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const mat = new PointsMaterial({
      size: 0.044,
      map: this.starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.cosmicHalo = new Points(geo, mat);
    this.cosmicHalo.visible = false;
    this.group.add(this.cosmicHalo);
  }

  async load(loader: GLTFLoader): Promise<void> {
    const gltf = await loader.loadAsync('./assets/models/CesiumMan.glb');
    const model = gltf.scene;
    model.scale.setScalar(0.95);

    model.traverse((obj) => {
      if (obj.name) {
        this.bones.set(obj.name, {
          node: obj,
          restQuat: obj.quaternion.clone(),
        });
      }
      if (obj instanceof SkinnedMesh || obj instanceof Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        this.mesh = obj;
        // Clean tailored silhouette material tinted per coach (avoids bright logo stripes)
        this.humanMaterial = new MeshPhysicalMaterial({
          color: new Color('#33394a'),
          roughness: 0.72,
          metalness: 0.06,
          sheen: 0.35,
          sheenColor: new Color('#64748b'),
          sheenRoughness: 0.65,
          envMapIntensity: 0.75,
        });
        obj.material = this.humanMaterial;
      }
    });

    const gal = createGalaxyMaterial({ emissiveBoost: 0.92, roughness: 0.38, metalness: 0.24 });
    this.galaxyMat = gal.material;
    this.galaxyUniforms = gal.uniforms;

    // Seat hips firmly on dining_chair_02 cushion (chair seat ~0.46m, model hip ~0.68m*0.95=0.646m -> offset y=-0.16)
    this.modelPivot.position.set(0, -0.15, 0.02);
    this.modelPivot.add(model);
    this.applySeatedPose(0, 0);
  }

  setSide(playerColor: 'w' | 'b'): void {
    this.seatSide = playerColor === 'w' ? 'b' : 'w';
    if (playerColor === 'w') {
      // Opponent sits at -Z facing +Z toward board
      this.group.position.set(0, 0, -0.78);
      this.group.rotation.y = 0;
    } else {
      // Opponent sits at +Z facing -Z toward board
      this.group.position.set(0, 0, 0.78);
      this.group.rotation.y = Math.PI;
    }
  }

  getSeatSide(): 'w' | 'b' {
    return this.seatSide;
  }

  applyCoach(coach: CoachConfig | null): void {
    this.isGalaxy = Boolean(coach?.isGalaxy);
    if (!this.mesh) return;
    if (this.isGalaxy && this.galaxyMat) {
      this.mesh.material = this.galaxyMat;
      if (this.cosmicHalo) this.cosmicHalo.visible = true;
    } else if (this.humanMaterial) {
      this.mesh.material = this.humanMaterial;
      if (this.cosmicHalo) this.cosmicHalo.visible = false;
      const tint = coach ? new Color(coach.outfitColor).multiplyScalar(0.72) : new Color('#252d3d');
      this.humanMaterial.color.copy(tint);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  setThinking(thinking: boolean): void {
    this.isThinking = thinking;
  }

  setGazeTargetX(worldX: number): void {
    const dir = this.seatSide === 'b' ? worldX : -worldX;
    this.targetGazeYaw = Math.max(-0.28, Math.min(0.28, dir * 0.55));
  }

  private resetBones(): void {
    for (const b of this.bones.values()) {
      b.node.quaternion.copy(b.restQuat);
    }
    this.group.updateMatrixWorld(true);
  }

  /**
   * Rotates a bone around an axis expressed in the opponent `group` space (where +X = right, +Y = up, +Z = forward toward board).
   */
  private rotateBoneInGroupSpace(name: string, groupAxis: Vector3, angleRad: number): void {
    const rec = this.bones.get(name);
    if (!rec || !rec.node.parent) return;

    this.group.getWorldQuaternion(this.tmpGroupInvQ);
    const worldAxis = groupAxis.clone().applyQuaternion(this.tmpGroupInvQ).normalize();

    rec.node.parent.getWorldQuaternion(this.tmpParentWorldQ);
    rec.node.getWorldQuaternion(this.tmpNodeWorldQ);

    this.tmpAxisRot.setFromAxisAngle(worldAxis, angleRad);
    const targetWorldQ = this.tmpAxisRot.multiply(this.tmpNodeWorldQ);
    rec.node.quaternion.copy(this.tmpParentWorldQ.invert().multiply(targetWorldQ));
    rec.node.updateMatrixWorld(true);
  }

  private applySeatedPose(breath: number, thinkNod: number): void {
    this.resetBones();

    // Upright seated torso leaning very slightly forward toward the chessboard
    this.rotateBoneInGroupSpace('Skeleton_torso_joint_1', WORLD_X, 0.06 + breath * 0.012);
    this.rotateBoneInGroupSpace('Skeleton_torso_joint_2', WORLD_X, 0.06 + thinkNod * 0.05);
    this.rotateBoneInGroupSpace('torso_joint_3', WORLD_X, 0.04 + breath * 0.015);

    // Head looks gently down at the chessboard and tracks active file
    this.rotateBoneInGroupSpace('Skeleton_neck_joint_1', WORLD_Y, this.gazeYaw);
    this.rotateBoneInGroupSpace('Skeleton_neck_joint_1', WORLD_X, 0.16 + thinkNod * 0.12);

    // Legs bent forward (~90° hip) and shins straight down (~90° knee)
    this.rotateBoneInGroupSpace('leg_joint_L_1', WORLD_X, -1.38);
    this.rotateBoneInGroupSpace('leg_joint_L_2', WORLD_X, 1.38);
    this.rotateBoneInGroupSpace('leg_joint_R_1', WORLD_X, -1.38);
    this.rotateBoneInGroupSpace('leg_joint_R_2', WORLD_X, 1.38);

    // Arms lowered close to the sides and elbows bent gently forward onto lap / near table edge
    this.rotateBoneInGroupSpace('Skeleton_arm_joint_L__4_', WORLD_Z, -0.78);
    this.rotateBoneInGroupSpace('Skeleton_arm_joint_L__4_', WORLD_X, -0.25);
    this.rotateBoneInGroupSpace('Skeleton_arm_joint_L__3_', WORLD_X, -0.72);

    this.rotateBoneInGroupSpace('Skeleton_arm_joint_R', WORLD_Z, 0.78);
    this.rotateBoneInGroupSpace('Skeleton_arm_joint_R', WORLD_X, -0.25);
    this.rotateBoneInGroupSpace('Skeleton_arm_joint_R__2_', WORLD_X, -0.72);
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.gazeYaw += (this.targetGazeYaw - this.gazeYaw) * Math.min(1, dt * 4.5);

    const breath = Math.sin(this.elapsed * 1.45);
    const thinkNod = this.isThinking ? 0.5 + Math.sin(this.elapsed * 2.2) * 0.3 : 0;
    this.applySeatedPose(breath, thinkNod);

    if (this.isGalaxy && this.galaxyUniforms) {
      this.galaxyUniforms.uTime.value = this.elapsed;
      if (this.cosmicHalo) {
        this.cosmicHalo.rotation.y = this.elapsed * 0.28;
      }
    }
  }

  dispose(): void {
    this.humanMaterial?.dispose();
    this.galaxyMat?.dispose();
    if (this.cosmicHalo) {
      this.cosmicHalo.geometry.dispose();
      (this.cosmicHalo.material as PointsMaterial).dispose();
    }
    this.starTex.dispose();
  }
}
