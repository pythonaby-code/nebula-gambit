import { Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';
import type { Move, Square } from 'chess.js';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BOARD_TOP_Y, squareToWorld, worldToSquare } from './boardCoords';
import type { BoardController, PieceVisual } from './BoardController';

export interface DragCallbacks {
  canInteract: () => boolean;
  getPlayerColor: () => 'w' | 'b';
  getLegalMovesFrom: (square: Square) => Move[];
  onPiecePickedUp: () => void;
  onIllegalDrop: () => void;
  onValidMoveIntended: (from: Square, to: Square) => void;
}

/**
 * Handles Variant A Drag & Drop (LMB on desktop, single-finger touch on mobile)
 * plus click-to-move fallback:
 *  - Dragging lifts the piece smoothly following the cursor via Raycaster.
 *  - Dropping on an illegal square smoothly returns the piece to its origin.
 *  - Dropping on a legal square smoothly returns the piece to its origin where it waits
 *    while the 3D rigged hand enters and physically moves it.
 */
export class DragController {
  private domElement: HTMLElement;
  private camera: PerspectiveCamera;
  private controls: OrbitControls;
  private board: BoardController;
  private callbacks: DragCallbacks;

  private raycaster = new Raycaster();
  private pointer = new Vector2();
  private boardPlane = new Plane(new Vector3(0, 1, 0), -BOARD_TOP_Y);
  private dragPlane = new Plane(new Vector3(0, 1, 0), -(BOARD_TOP_Y + 0.045));
  private hitPoint = new Vector3();

  private draggingPiece: PieceVisual | null = null;
  private dragOrigin: Square | null = null;
  private dragLegalMoves: Move[] = [];
  private selectedSquare: Square | null = null;
  private selectedLegalMoves: Move[] = [];
  private activePointerId: number | null = null;
  private pointerDownPos = new Vector2();
  private didMoveFar = false;

  constructor(
    domElement: HTMLElement,
    camera: PerspectiveCamera,
    controls: OrbitControls,
    board: BoardController,
    callbacks: DragCallbacks
  ) {
    this.domElement = domElement;
    this.camera = camera;
    this.controls = controls;
    this.board = board;
    this.callbacks = callbacks;

    this.domElement.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  clearSelection(): void {
    this.selectedSquare = null;
    this.selectedLegalMoves = [];
    this.board.showSelection(null, []);
    this.board.showHoverTarget(null);
  }

  private setPointerNdc(clientX: number, clientY: number): void {
    const rect = this.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private getSquareUnderPointer(plane: Plane): Square | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.raycaster.ray.intersectPlane(plane, this.hitPoint)) return null;
    return worldToSquare(this.hitPoint.x, this.hitPoint.z);
  }

  private onPointerDown = (e: PointerEvent): void => {
    // Desktop: only LMB (button 0). Touch: button is 0 / -1 and isPrimary.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.activePointerId !== null) return;
    if (!this.callbacks.canInteract()) return;

    this.setPointerNdc(e.clientX, e.clientY);
    this.pointerDownPos.set(e.clientX, e.clientY);
    this.didMoveFar = false;

    const myColor = this.callbacks.getPlayerColor();

    // Hit test against active pieces first
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.board.getAllPieceGroups(), true);
    let clickedPiece: PieceVisual | null = null;
    for (const h of hits) {
      const pv = h.object.userData.pieceVisual as PieceVisual | undefined;
      if (pv && pv.square && !pv.captured) {
        clickedPiece = pv;
        break;
      }
    }

    const clickedSquare = clickedPiece?.square ?? this.getSquareUnderPointer(this.boardPlane);
    if (!clickedSquare) {
      this.clearSelection();
      return;
    }

    // If a piece is already selected and user taps/clicks a legal destination square -> trigger move!
    if (
      this.selectedSquare &&
      this.selectedLegalMoves.some((m) => m.to === clickedSquare) &&
      (!clickedPiece || clickedPiece.color !== myColor)
    ) {
      const from = this.selectedSquare;
      this.clearSelection();
      this.board.showPendingTarget(clickedSquare);
      this.callbacks.onValidMoveIntended(from, clickedSquare);
      return;
    }

    // Otherwise, only allow grabbing own piece
    const ownPiece = this.board.getPieceAt(clickedSquare);
    if (!ownPiece || ownPiece.color !== myColor) {
      this.clearSelection();
      return;
    }

    e.preventDefault();
    this.activePointerId = e.pointerId;
    this.draggingPiece = ownPiece;
    this.dragOrigin = clickedSquare;
    this.dragLegalMoves = this.callbacks.getLegalMovesFrom(clickedSquare);
    this.selectedSquare = clickedSquare;
    this.selectedLegalMoves = this.dragLegalMoves;
    this.board.showSelection(clickedSquare, this.dragLegalMoves);
    this.board.showHoverTarget(null);

    // Disable OrbitControls while dragging a piece (important for touch screens!)
    this.controls.enabled = false;
    this.domElement.style.cursor = 'grabbing';

    // Lift immediately slightly on grab
    ownPiece.anim = undefined;
    const base = squareToWorld(clickedSquare);
    ownPiece.group.position.set(base.x, BOARD_TOP_Y + 0.042, base.z);
    ownPiece.contactShadow.visible = false;
    this.callbacks.onPiecePickedUp();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId || !this.draggingPiece || !this.dragOrigin) return;
    e.preventDefault();

    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) this.didMoveFar = true;

    this.setPointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.hitPoint)) {
      this.draggingPiece.group.position.set(this.hitPoint.x, BOARD_TOP_Y + 0.046, this.hitPoint.z);
    }

    const hoveredSq = this.getSquareUnderPointer(this.boardPlane);
    if (hoveredSq && this.dragLegalMoves.some((m) => m.to === hoveredSq)) {
      this.board.showHoverTarget(hoveredSq);
    } else {
      this.board.showHoverTarget(null);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    const piece = this.draggingPiece;
    const origin = this.dragOrigin;
    const legalMoves = this.dragLegalMoves;

    this.activePointerId = null;
    this.draggingPiece = null;
    this.dragOrigin = null;
    this.dragLegalMoves = [];
    this.controls.enabled = true;
    this.domElement.style.cursor = 'default';
    this.board.showHoverTarget(null);

    if (!piece || !origin) return;

    this.setPointerNdc(e.clientX, e.clientY);
    const targetSq = this.getSquareUnderPointer(this.boardPlane);
    const isLegal = Boolean(targetSq && legalMoves.some((m) => m.to === targetSq));

    // Simple click/tap in place keeps piece selected for click-to-move
    if (!this.didMoveFar && (!targetSq || targetSq === origin)) {
      void this.board.bounceBackPiece(piece, origin, 0.14).then(() => {
        piece.contactShadow.visible = true;
      });
      return;
    }

    if (isLegal && targetSq) {
      // Variant A: return piece gently to origin where it waits for the 3D rigged hand to pick it up!
      this.clearSelection();
      this.board.showPendingTarget(targetSq);
      void this.board.bounceBackPiece(piece, origin, 0.14).then(() => {
        piece.contactShadow.visible = true;
        this.callbacks.onValidMoveIntended(origin, targetSq);
      });
    } else {
      // Illegal drop: smooth elastic return + muted bump feedback
      this.clearSelection();
      this.callbacks.onIllegalDrop();
      void this.board.bounceBackPiece(piece, origin, 0.22).then(() => {
        piece.contactShadow.visible = true;
      });
    }
  };

  dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }
}
