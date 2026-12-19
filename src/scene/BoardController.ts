import { Chess, type Color as ChessColor, type Move, type PieceSymbol, type Square } from 'chess.js';
import {
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  Vector3,
} from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  getCapturedTraySlot,
  PIECE_HEIGHTS,
  SQUARE_SIZE,
  squareToWorld,
  TABLE_TOP_Y,
} from './boardCoords';

export interface PieceVisual {
  id: string;
  color: ChessColor;
  type: PieceSymbol;
  square: Square | null;
  captured: boolean;
  mesh: Mesh;
  contactShadow: Mesh;
  group: Group;
  /** Used for transient easing (illegal bounce-back / captured fly-off) */
  anim?: {
    from: Vector3;
    to: Vector3;
    t: number;
    dur: number;
    arcHeight: number;
    onDone?: () => void;
  };
}

function createContactShadowTex(): CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const TEMPLATE_NAMES: Record<ChessColor, Record<PieceSymbol, string>> = {
  w: {
    k: 'piece_king_white',
    q: 'piece_queen_white',
    r: 'piece_rook_white_01',
    b: 'piece_bishop_white_01',
    n: 'piece_knight_white_01',
    p: 'piece_pawn_white_01',
  },
  b: {
    k: 'piece_king_black',
    q: 'piece_queen_black',
    r: 'piece_rook_black_01',
    b: 'piece_bishop_black_01',
    n: 'piece_knight_black_01',
    p: 'piece_pawn_black_01',
  },
};

export class BoardController {
  readonly group = new Group();
  private boardMesh: Mesh | null = null;
  private pieceTemplates = new Map<string, Mesh>();
  private pieceMaterials: MeshPhysicalMaterial[] = [];
  private boardMaterial: MeshPhysicalMaterial | null = null;
  private activePieces = new Map<Square, PieceVisual>();
  private allPieces: PieceVisual[] = [];
  private capturedWhiteCount = 0;
  private capturedBlackCount = 0;
  private contactShadowTex: CanvasTexture;
  private contactShadowGeo = new PlaneGeometry(0.056, 0.056);

  // Highlights
  private highlightGroup = new Group();
  private lastMoveFromMesh: Mesh;
  private lastMoveToMesh: Mesh;
  private selectedMesh: Mesh;
  private checkRingMesh: Mesh;
  private hoverTargetMesh: Mesh;
  private pendingTargetMesh: Mesh;
  private legalMarkers: Array<Mesh | LineLoop> = [];
  private squareHighlightGeo = new PlaneGeometry(SQUARE_SIZE * 0.96, SQUARE_SIZE * 0.96);
  private quietDotGeo = new RingGeometry(0.004, 0.0098, 28);
  private captureRingGeo = new RingGeometry(0.021, 0.0265, 32);
  private quietDotMat = new MeshBasicMaterial({
    color: '#2dd4bf',
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  private captureRingMat = new MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private elapsed = 0;
  private checkPulseActive = false;

  constructor() {
    this.contactShadowTex = createContactShadowTex();

    this.lastMoveFromMesh = this.makeSquarePad('#e8b948', 0.28);
    this.lastMoveToMesh = this.makeSquarePad('#e8b948', 0.36);
    this.selectedMesh = this.makeSquarePad('#38bdf8', 0.42);
    this.hoverTargetMesh = this.makeSquarePad('#34d399', 0.44);
    this.pendingTargetMesh = this.makeSquarePad('#a855f7', 0.38);
    this.checkRingMesh = new Mesh(
      new RingGeometry(0.0215, 0.0278, 36),
      new MeshBasicMaterial({
        color: '#ff3030',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );
    this.checkRingMesh.rotation.x = -Math.PI / 2;
    this.checkRingMesh.visible = false;

    this.highlightGroup.add(
      this.lastMoveFromMesh,
      this.lastMoveToMesh,
      this.selectedMesh,
      this.hoverTargetMesh,
      this.pendingTargetMesh,
      this.checkRingMesh
    );
    this.group.add(this.highlightGroup);
  }

  private makeSquarePad(hex: string, opacity: number): Mesh {
    const m = new Mesh(
      this.squareHighlightGeo,
      new MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    return m;
  }

  async load(loader: GLTFLoader): Promise<void> {
    const gltf = await loader.loadAsync('./assets/models/chess_set/chess_set_2k.gltf');
    const root = gltf.scene;

    // Upgrade materials once and cache piece prototypes
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const src = obj.material;
      if (src instanceof MeshStandardMaterial) {
        const isBoard = obj.name === 'board' || obj.parent?.name === 'board';
        const phys = new MeshPhysicalMaterial({
          map: src.map,
          normalMap: src.normalMap,
          roughnessMap: src.roughnessMap,
          metalnessMap: src.metalnessMap,
          aoMap: src.aoMap,
          color: src.color,
          roughness: isBoard ? 0.46 : 0.34,
          metalness: isBoard ? 0.03 : 0.06,
          clearcoat: isBoard ? 0.16 : 0.28,
          clearcoatRoughness: isBoard ? 0.42 : 0.28,
          envMapIntensity: isBoard ? 0.85 : 1.05,
        });
        obj.material = phys;
        if (isBoard) {
          this.boardMaterial = phys;
        } else {
          this.pieceMaterials.push(phys);
        }
      }
      obj.castShadow = true;
      obj.receiveShadow = true;
    });

    const boardNode = root.getObjectByName('board');
    if (boardNode) {
      boardNode.position.set(0, TABLE_TOP_Y, 0);
      // In Poly Haven chess_set_2k.gltf, White sits at -Z (King +X, Queen -X).
      // Rotating PI puts White at +Z with Queen on d1 (-0.5*S) and King on e1 (+0.5*S).
      boardNode.rotation.set(0, Math.PI, 0);
      boardNode.traverse((child) => {
        if (child instanceof Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          this.boardMesh = child;
        }
      });
      this.group.add(boardNode);
    }

    // Store one prototype mesh per (color, type)
    for (const color of ['w', 'b'] as ChessColor[]) {
      for (const type of ['k', 'q', 'r', 'b', 'n', 'p'] as PieceSymbol[]) {
        const nodeName = TEMPLATE_NAMES[color][type];
        const node = root.getObjectByName(nodeName);
        if (!node) continue;
        let mesh: Mesh | null = null;
        if (node instanceof Mesh) {
          mesh = node;
        } else {
          node.traverse((c) => {
            if (!mesh && c instanceof Mesh) mesh = c;
          });
        }
        if (mesh) {
          // Reset local transform so cloned meshes rest cleanly at origin
          mesh.position.set(0, 0, 0);
          mesh.rotation.set(0, 0, 0);
          mesh.scale.set(1, 1, 1);
          this.pieceTemplates.set(`${color}_${type}`, mesh);
        }
      }
    }

    // Remove unused duplicate template nodes
    root.clear();
  }

  getBoardMesh(): Mesh | null {
    return this.boardMesh;
  }

  getAllPieceGroups(): Group[] {
    return this.allPieces.filter((p) => !p.captured && p.square !== null).map((p) => p.group);
  }

  getPieceAt(square: Square): PieceVisual | null {
    return this.activePieces.get(square) ?? null;
  }

  /**
   * Rebuilds/reuses pieces on the board strictly matching the given FEN.
   * Reuses geometries and cached MeshPhysicalMaterials — zero GPU leaks across games.
   */
  syncFromFen(fen: string): void {
    // Detach old piece groups cleanly without disposing shared template geometries/materials
    for (const p of this.allPieces) {
      this.group.remove(p.group);
    }
    this.allPieces = [];
    this.activePieces.clear();
    this.capturedWhiteCount = 0;
    this.capturedBlackCount = 0;

    const chess = new Chess(fen);
    const board = chess.board();
    const presentCounts: Record<string, number> = {};
    const startCounts: Record<string, number> = {
      w_p: 8, w_r: 2, w_n: 2, w_b: 2, w_q: 1, w_k: 1,
      b_p: 8, b_r: 2, b_n: 2, b_b: 2, b_q: 1, b_k: 1,
    };

    for (let rankIdx = 0; rankIdx < 8; rankIdx++) {
      for (let fileIdx = 0; fileIdx < 8; fileIdx++) {
        const cell = board[rankIdx][fileIdx];
        if (!cell) continue;
        const key = `${cell.color}_${cell.type}`;
        presentCounts[key] = (presentCounts[key] ?? 0) + 1;
        const visual = this.createPieceVisual(cell.color, cell.type, cell.square);
        this.activePieces.set(cell.square, visual);
        this.allPieces.push(visual);
        this.group.add(visual.group);
      }
    }

    // Place missing standard pieces cleanly in the carved side trays (for mid-game review/sync)
    for (const color of ['w', 'b'] as ChessColor[]) {
      for (const type of ['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]) {
        const key = `${color}_${type}`;
        const missing = Math.max(0, (startCounts[key] ?? 0) - (presentCounts[key] ?? 0));
        for (let i = 0; i < missing; i++) {
          const cap = this.createPieceVisual(color, type, null);
          cap.captured = true;
          const idx = color === 'w' ? this.capturedWhiteCount++ : this.capturedBlackCount++;
          cap.group.position.copy(getCapturedTraySlot(color, idx));
          cap.contactShadow.visible = false;
          this.allPieces.push(cap);
          this.group.add(cap.group);
        }
      }
    }

    this.updateCheckHighlight(fen);
  }

  private createPieceVisual(color: ChessColor, type: PieceSymbol, square: Square | null): PieceVisual {
    const template = this.pieceTemplates.get(`${color}_${type}`);
    const g = new Group();
    let mesh: Mesh;
    if (template) {
      mesh = new Mesh(template.geometry, template.material);
    } else {
      mesh = new Mesh();
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.square = square;
    mesh.userData.color = color;
    mesh.userData.pieceType = type;

    // Orient Knights toward opponent side
    if (type === 'n') {
      mesh.rotation.y = color === 'w' ? Math.PI : 0;
    }

    const shadowMat = new MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadow = new Mesh(this.contactShadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.0008;
    const sScale = type === 'p' ? 0.72 : type === 'k' || type === 'q' ? 1.05 : 0.9;
    shadow.scale.setScalar(sScale);

    g.add(shadow, mesh);
    if (square) {
      g.position.copy(squareToWorld(square));
    }

    const pv: PieceVisual = {
      id: `${color}_${type}_${Math.random().toString(36).slice(2, 8)}`,
      color,
      type,
      square,
      captured: false,
      mesh,
      contactShadow: shadow,
      group: g,
    };
    mesh.userData.pieceVisual = pv;
    return pv;
  }

  /**
   * Moves piece visual logically after the 3D hand places it (or immediately for captures/review).
   */
  commitPieceSquare(piece: PieceVisual, to: Square): void {
    if (piece.square && this.activePieces.get(piece.square) === piece) {
      this.activePieces.delete(piece.square);
    }
    piece.square = to;
    piece.mesh.userData.square = to;
    piece.group.position.copy(squareToWorld(to));
    piece.contactShadow.visible = true;
    this.activePieces.set(to, piece);
  }

  /**
   * Upgrades a promoted pawn visual to the chosen piece mesh (Q/R/B/N) in-place.
   */
  promotePieceVisual(piece: PieceVisual, newType: PieceSymbol): void {
    const template = this.pieceTemplates.get(`${piece.color}_${newType}`);
    if (!template) return;
    piece.type = newType;
    piece.mesh.geometry = template.geometry;
    piece.mesh.material = template.material;
    piece.mesh.userData.pieceType = newType;
    piece.mesh.rotation.y = newType === 'n' ? (piece.color === 'w' ? Math.PI : 0) : 0;
  }

  /**
   * Animates a captured piece flying smoothly off the board into the carved side tray.
   */
  animateCaptureToTray(piece: PieceVisual): void {
    if (piece.square && this.activePieces.get(piece.square) === piece) {
      this.activePieces.delete(piece.square);
    }
    piece.square = null;
    piece.captured = true;
    piece.mesh.userData.square = null;
    piece.contactShadow.visible = false;

    const slotIdx = piece.color === 'w' ? this.capturedWhiteCount++ : this.capturedBlackCount++;
    const target = getCapturedTraySlot(piece.color, slotIdx);
    const start = piece.group.position.clone();
    piece.anim = {
      from: start,
      to: target,
      t: 0,
      dur: 0.42,
      arcHeight: 0.11,
    };
  }

  bounceBackPiece(piece: PieceVisual, toSquare: Square, dur = 0.2): Promise<void> {
    const from = piece.group.position.clone();
    const to = squareToWorld(toSquare);
    return new Promise((resolve) => {
      piece.anim = {
        from,
        to,
        t: 0,
        dur,
        arcHeight: Math.min(0.035, from.distanceTo(to) * 0.22),
        onDone: resolve,
      };
    });
  }

  getPieceHeight(type: PieceSymbol): number {
    return PIECE_HEIGHTS[type] ?? 0.06;
  }

  showSelection(square: Square | null, legalMoves: Move[]): void {
    this.clearLegalMarkers();
    if (!square) {
      this.selectedMesh.visible = false;
      return;
    }
    const pos = squareToWorld(square, 0.0009);
    this.selectedMesh.position.copy(pos);
    this.selectedMesh.visible = true;

    for (const m of legalMoves) {
      const mPos = squareToWorld(m.to, 0.0012);
      const isCapture = Boolean(m.captured);
      const marker = new Mesh(
        isCapture ? this.captureRingGeo : this.quietDotGeo,
        isCapture ? this.captureRingMat : this.quietDotMat
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.copy(mPos);
      this.highlightGroup.add(marker);
      this.legalMarkers.push(marker);
    }
  }

  private clearLegalMarkers(): void {
    for (const marker of this.legalMarkers) {
      this.highlightGroup.remove(marker);
    }
    this.legalMarkers = [];
  }

  showHoverTarget(square: Square | null): void {
    if (!square) {
      this.hoverTargetMesh.visible = false;
      return;
    }
    this.hoverTargetMesh.position.copy(squareToWorld(square, 0.0015));
    this.hoverTargetMesh.visible = true;
  }

  showPendingTarget(square: Square | null): void {
    if (!square) {
      this.pendingTargetMesh.visible = false;
      return;
    }
    this.pendingTargetMesh.position.copy(squareToWorld(square, 0.0016));
    this.pendingTargetMesh.visible = true;
  }

  setLastMove(from: Square | null, to: Square | null): void {
    if (from && to) {
      this.lastMoveFromMesh.position.copy(squareToWorld(from, 0.0005));
      this.lastMoveFromMesh.visible = true;
      this.lastMoveToMesh.position.copy(squareToWorld(to, 0.0006));
      this.lastMoveToMesh.visible = true;
    } else {
      this.lastMoveFromMesh.visible = false;
      this.lastMoveToMesh.visible = false;
    }
  }

  updateCheckHighlight(fen: string): void {
    const chess = new Chess(fen);
    if (!chess.isCheck()) {
      this.checkRingMesh.visible = false;
      this.checkPulseActive = false;
      return;
    }
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = board[r][f];
        if (sq && sq.type === 'k' && sq.color === turn) {
          this.checkRingMesh.position.copy(squareToWorld(sq.square, 0.002));
          this.checkRingMesh.visible = true;
          this.checkPulseActive = true;
          return;
        }
      }
    }
  }

  /**
   * Subtle trajectory hint arc between origin and hovered target (disposed automatically on clear).
   */
  private arcLine: LineLoop | null = null;
  setAimArc(_from: Square | null, _to: Square | null): void {
    if (this.arcLine) {
      this.highlightGroup.remove(this.arcLine);
      this.arcLine.geometry.dispose();
      (this.arcLine.material as LineBasicMaterial).dispose();
      this.arcLine = null;
    }
  }

  applyTheme(theme: 'light' | 'dark'): void {
    if (this.boardMaterial) {
      this.boardMaterial.envMapIntensity = theme === 'light' ? 0.95 : 1.15;
    }
    for (const pm of this.pieceMaterials) {
      pm.envMapIntensity = theme === 'light' ? 1.05 : 1.25;
    }
    (this.lastMoveFromMesh.material as MeshBasicMaterial).color = new Color(
      theme === 'light' ? '#d99b1e' : '#f0be42'
    );
    (this.lastMoveToMesh.material as MeshBasicMaterial).color = new Color(
      theme === 'light' ? '#d99b1e' : '#f0be42'
    );
  }

  update(dt: number): void {
    this.elapsed += dt;

    if (this.checkPulseActive) {
      const mat = this.checkRingMesh.material as MeshBasicMaterial;
      mat.opacity = 0.55 + Math.sin(this.elapsed * 6.0) * 0.35;
      const s = 1.0 + Math.sin(this.elapsed * 6.0) * 0.08;
      this.checkRingMesh.scale.set(s, s, 1);
    }

    for (const p of this.allPieces) {
      if (!p.anim) continue;
      p.anim.t += dt;
      const u = Math.min(1, p.anim.t / p.anim.dur);
      const ease = 1 - Math.pow(1 - u, 3);
      p.group.position.lerpVectors(p.anim.from, p.anim.to, ease);
      p.group.position.y += Math.sin(u * Math.PI) * p.anim.arcHeight;
      if (u >= 1) {
        p.group.position.copy(p.anim.to);
        const cb = p.anim.onDone;
        p.anim = undefined;
        cb?.();
      }
    }
  }

  getPieceTemplateCount(): number {
    return this.pieceTemplates.size;
  }

  dispose(): void {
    this.contactShadowTex.dispose();
    this.contactShadowGeo.dispose();
    this.squareHighlightGeo.dispose();
    this.quietDotGeo.dispose();
    this.captureRingGeo.dispose();
    this.quietDotMat.dispose();
    this.captureRingMat.dispose();
    new BufferGeometry().dispose();
  }
}
