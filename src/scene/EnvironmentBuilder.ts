import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  type Texture,
} from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TABLE_TOP_Y } from './boardCoords';

function createSoftShadowTexture(): CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createWoodFloorTexture(): { map: CanvasTexture; roughnessMap: CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  cctx.fillStyle = '#5c412d';
  cctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, size, size);

  const plankH = size / 8;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * (size / 2);
    for (let col = -1; col < 3; col++) {
      const x = col * (size / 2) + offset;
      const shade = 0.85 + Math.random() * 0.3;
      const r = Math.min(255, Math.floor(110 * shade));
      const g = Math.min(255, Math.floor(78 * shade));
      const b = Math.min(255, Math.floor(52 * shade));
      cctx.fillStyle = `rgb(${r},${g},${b})`;
      cctx.fillRect(x + 1, y + 1, size / 2 - 2, plankH - 2);

      // subtle grain lines
      for (let s = 0; s < 14; s++) {
        cctx.strokeStyle = `rgba(32,18,8,${0.06 + Math.random() * 0.1})`;
        cctx.lineWidth = 1 + Math.random() * 1.5;
        cctx.beginPath();
        const gy = y + Math.random() * plankH;
        cctx.moveTo(x, gy);
        cctx.bezierCurveTo(x + 80, gy + (Math.random() - 0.5) * 6, x + 170, gy + (Math.random() - 0.5) * 6, x + size / 2, gy);
        cctx.stroke();
      }

      const rv = Math.floor(135 + Math.random() * 48);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + 1, y + 1, size / 2 - 2, plankH - 2);

      // dark plank seam
      cctx.strokeStyle = 'rgba(20,12,6,0.55)';
      cctx.lineWidth = 2;
      cctx.strokeRect(x, y, size / 2, plankH);
    }
  }

  const map = new CanvasTexture(colorCanvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.repeat.set(5, 5);

  const roughnessMap = new CanvasTexture(roughCanvas);
  roughnessMap.wrapS = RepeatWrapping;
  roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.repeat.set(5, 5);

  return { map, roughnessMap };
}

function createRugTexture(): CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#332924';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#6f553c';
  ctx.lineWidth = 18;
  ctx.strokeRect(22, 22, size - 44, size - 44);
  ctx.strokeStyle = '#9a7b56';
  ctx.lineWidth = 4;
  ctx.strokeRect(46, 46, size - 92, size - 92);

  // Subtle woven noise
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,235,205,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 2);
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export class EnvironmentBuilder {
  readonly group = new Group();
  private floorMat: MeshStandardMaterial;
  private wallMat: MeshStandardMaterial;
  private rugMat: MeshStandardMaterial;
  private lampShadeMat: MeshPhysicalMaterial;
  private lampBulbMat: MeshBasicMaterial;
  private chairRefs: Group[] = [];
  private disposedTextures: Texture[] = [];
  private shadowTex: CanvasTexture;

  constructor() {
    this.shadowTex = createSoftShadowTexture();
    this.disposedTextures.push(this.shadowTex);

    const floorTex = createWoodFloorTexture();
    this.disposedTextures.push(floorTex.map, floorTex.roughnessMap);

    const rugTex = createRugTexture();
    this.disposedTextures.push(rugTex);

    // 1. Salon wood floor (y = 0)
    this.floorMat = new MeshStandardMaterial({
      map: floorTex.map,
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      color: new Color('#9e8974'),
    });
    const floor = new Mesh(new PlaneGeometry(10, 10), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // 2. Woven rug beneath the chess table
    this.rugMat = new MeshStandardMaterial({
      map: rugTex,
      roughness: 0.94,
      metalness: 0.0,
      color: new Color('#6e6158'),
    });
    const rug = new Mesh(new BoxGeometry(3.2, 0.008, 2.7), this.rugMat);
    rug.position.y = 0.004;
    rug.receiveShadow = true;
    this.group.add(rug);

    // 3. Subtle architectural room enclosure (keeps reflections & shadows grounded)
    this.wallMat = new MeshStandardMaterial({
      color: new Color('#262832'),
      roughness: 0.92,
      metalness: 0.02,
    });
    const wallRadius = 4.6;
    const wallGeo = new PlaneGeometry(10, 4.4);
    const wallSpecs: Array<{ pos: [number, number, number]; rotY: number }> = [
      { pos: [0, 2.2, -wallRadius], rotY: 0 },
      { pos: [0, 2.2, wallRadius], rotY: Math.PI },
      { pos: [-wallRadius, 2.2, 0], rotY: Math.PI / 2 },
      { pos: [wallRadius, 2.2, 0], rotY: -Math.PI / 2 },
    ];
    for (const spec of wallSpecs) {
      const wall = new Mesh(wallGeo, this.wallMat);
      wall.position.set(...spec.pos);
      wall.rotation.y = spec.rotY;
      wall.receiveShadow = true;
      this.group.add(wall);
    }

    // 4. Overhead brass & glass pendant lamp
    const pendantGroup = new Group();
    pendantGroup.position.set(0, 2.15, 0);
    const cord = new Mesh(
      new CylinderGeometry(0.006, 0.006, 1.5, 8),
      new MeshStandardMaterial({ color: '#1b1a1c', roughness: 0.6, metalness: 0.4 })
    );
    cord.position.y = 0.75;
    pendantGroup.add(cord);

    this.lampShadeMat = new MeshPhysicalMaterial({
      color: '#2b241c',
      metalness: 0.85,
      roughness: 0.25,
      clearcoat: 0.4,
    });
    const shade = new Mesh(new CylinderGeometry(0.09, 0.26, 0.16, 28, 1, true), this.lampShadeMat);
    pendantGroup.add(shade);

    this.lampBulbMat = new MeshBasicMaterial({
      color: new Color(2.4, 1.95, 1.35),
      toneMapped: false,
    });
    const bulb = new Mesh(new SphereGeometry(0.048, 16, 16), this.lampBulbMat);
    bulb.position.y = -0.05;
    pendantGroup.add(bulb);
    this.group.add(pendantGroup);

    // 5. Soft contact AO plane under board and trays on tabletop
    const boardShadow = new Mesh(
      new PlaneGeometry(0.68, 0.68),
      new MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    boardShadow.rotation.x = -Math.PI / 2;
    boardShadow.position.y = TABLE_TOP_Y + 0.0012;
    this.group.add(boardShadow);

    // 6. Carved walnut captured-piece trays flanking the board
    this.buildCapturedTrays();

    // 7. Decorative tabletop analog-style chess clock prop off to the side
    this.buildTableClockProp();
  }

  private buildCapturedTrays(): void {
    const woodMat = new MeshPhysicalMaterial({
      color: '#3c2516',
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });
    const feltMat = new MeshStandardMaterial({
      color: '#1b3d2d',
      roughness: 0.95,
      metalness: 0.0,
    });

    for (const sideX of [-0.365, 0.365]) {
      const tray = new Group();
      tray.position.set(sideX, TABLE_TOP_Y, 0);

      const base = new Mesh(new BoxGeometry(0.115, 0.008, 0.49), woodMat);
      base.position.y = 0.004;
      base.castShadow = true;
      base.receiveShadow = true;
      tray.add(base);

      const felt = new Mesh(new BoxGeometry(0.098, 0.002, 0.47), feltMat);
      felt.position.y = 0.0085;
      felt.receiveShadow = true;
      tray.add(felt);

      const wallLongGeo = new BoxGeometry(0.009, 0.015, 0.49);
      const wallShortGeo = new BoxGeometry(0.115, 0.015, 0.009);
      for (const wx of [-0.053, 0.053]) {
        const w = new Mesh(wallLongGeo, woodMat);
        w.position.set(wx, 0.0075, 0);
        w.castShadow = true;
        w.receiveShadow = true;
        tray.add(w);
      }
      for (const wz of [-0.241, 0.241]) {
        const w = new Mesh(wallShortGeo, woodMat);
        w.position.set(0, 0.0075, wz);
        w.castShadow = true;
        w.receiveShadow = true;
        tray.add(w);
      }

      this.group.add(tray);
    }
  }

  private buildTableClockProp(): void {
    const clock = new Group();
    clock.position.set(-0.56, TABLE_TOP_Y, 0.0);
    clock.rotation.y = Math.PI / 2;

    const bodyMat = new MeshPhysicalMaterial({
      color: '#2e1d13',
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.45,
    });
    const brassMat = new MeshStandardMaterial({
      color: '#c9a255',
      roughness: 0.25,
      metalness: 0.9,
    });
    const faceMat = new MeshStandardMaterial({
      color: '#c8bda8',
      roughness: 0.88,
      metalness: 0.0,
    });

    const body = new Mesh(new BoxGeometry(0.165, 0.09, 0.058), bodyMat);
    body.position.y = 0.045;
    body.castShadow = true;
    body.receiveShadow = true;
    clock.add(body);

    for (const dx of [-0.04, 0.04]) {
      const bezel = new Mesh(new CylinderGeometry(0.031, 0.031, 0.008, 24), brassMat);
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(dx, 0.047, 0.029);
      clock.add(bezel);

      const face = new Mesh(new CylinderGeometry(0.027, 0.027, 0.009, 24), faceMat);
      face.rotation.x = Math.PI / 2;
      face.position.set(dx, 0.047, 0.0295);
      clock.add(face);

      const btn = new Mesh(new CylinderGeometry(0.012, 0.013, 0.014, 16), brassMat);
      btn.position.set(dx, 0.096, 0);
      clock.add(btn);
    }

    this.group.add(clock);
  }

  async loadFurniture(loader: GLTFLoader): Promise<void> {
    const [tableGltf, chairGltf] = await Promise.all([
      loader.loadAsync('./assets/models/dining_table/dining_table_1k.gltf'),
      loader.loadAsync('./assets/models/dining_chair_02/dining_chair_02_1k.gltf'),
    ]);

    // Dining table — hide loose tablecloth mesh so the chessboard rests flush on wood top (y = 0.786m)
    const table = tableGltf.scene;
    table.traverse((obj) => {
      if (/cloth/i.test(obj.name)) {
        obj.visible = false;
        return;
      }
      if (obj instanceof Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const m = obj.material;
        if (m instanceof MeshStandardMaterial) {
          const phys = new MeshPhysicalMaterial({
            map: m.map,
            normalMap: m.normalMap,
            roughnessMap: m.roughnessMap,
            metalnessMap: m.metalnessMap,
            aoMap: m.aoMap,
            color: m.color,
            roughness: 0.44,
            metalness: 0.04,
            clearcoat: 0.36,
            clearcoatRoughness: 0.28,
            envMapIntensity: 0.9,
          });
          obj.material = phys;
        }
      }
    });
    table.position.set(0, 0, 0);
    this.group.add(table);

    // Table floor contact shadow
    const tableAO = new Mesh(
      new PlaneGeometry(2.35, 1.48),
      new MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    tableAO.rotation.x = -Math.PI / 2;
    tableAO.position.y = 0.009;
    this.group.add(tableAO);

    // Two dining chairs facing each other across the table
    const chairConfigs: Array<{ z: number; rotY: number }> = [
      { z: -0.78, rotY: 0 }, // Opponent side (facing +Z toward board)
      { z: 0.78, rotY: Math.PI }, // Player side (facing -Z toward board)
    ];

    for (const cfg of chairConfigs) {
      const chair = chairGltf.scene.clone(true);
      chair.traverse((obj) => {
        if (obj instanceof Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      chair.position.set(0, 0.006, cfg.z);
      chair.rotation.y = cfg.rotY;
      this.group.add(chair);
      this.chairRefs.push(chair);

      const chairAO = new Mesh(
        new PlaneGeometry(0.75, 0.78),
        new MeshBasicMaterial({
          map: this.shadowTex,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      );
      chairAO.rotation.x = -Math.PI / 2;
      chairAO.position.set(0, 0.009, cfg.z);
      this.group.add(chairAO);
    }
  }

  applyTheme(theme: 'light' | 'dark'): void {
    if (theme === 'light') {
      this.floorMat.color.set('#b99c80');
      this.wallMat.color.set('#d9d0c1');
      this.rugMat.color.set('#968373');
      this.lampShadeMat.color.set('#b89b6a');
      this.lampBulbMat.color.setRGB(1.35, 1.15, 0.85);
    } else {
      this.floorMat.color.set('#5e4838');
      this.wallMat.color.set('#181a24');
      this.rugMat.color.set('#443b3a');
      this.lampShadeMat.color.set('#261e19');
      this.lampBulbMat.color.setRGB(1.65, 1.3, 0.9);
    }
  }

  dispose(): void {
    for (const t of this.disposedTextures) {
      t.dispose();
    }
    this.chairRefs = [];
  }
}
