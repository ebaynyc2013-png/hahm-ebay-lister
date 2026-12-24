"use client";

import { useState } from "react";
import type { ItemGroup, Photo } from "@/lib/types";
import type { WriteMode } from "@/lib/write-queue";
import { PhotoViewer, openOnKey } from "./PhotoViewer";
import { ConfirmWindow } from "./ConfirmWindow";
import { PhotoRemoveWindow } from "./PhotoRemoveWindow";

interface ReviewBoardProps {
  groups: ItemGroup[];
  orphanIds: string[];
  photoById: (id: string) => Photo | undefined;
  onRename: (groupId: string, name: string) => void;
  onRenameSku: (groupId: string, sku: string) => void;
  /** The item's Notes box: what the seller knows about it (12 Nov 2026). */
  onNotes: (groupId: string, notes: string) => void;
  /** "Now" or "By morning · half price" for one item (18 Nov 2026). */
  onWriteMode: (groupId: string, mode: WriteMode) => void;
  onMovePhoto: (photoId: string, toGroupId: string | "orphans") => void;
  onReorderPhoto: (groupId: string, fromIndex: number, toIndex: number) => void;
  onDeleteGroup: (groupId: string) => void;
  onAddGroup: () => void;
  onWriteAll: () => void;
  onBack: () => void;
  /** Erase loose (Needs review) photos forever; the page checks no draft uses them. */
  onErasePhotos?: (photoIds: string[]) => void;
  /** What the last × did, shown under Needs review. */
  photoNote?: string;
}

/**
 * How this item is written: now, or in the cheap queue — half price, usually
 * back within an hour, at most 24 hours (the seller, 18 Nov 2026).
 */
function WriteModeChoice({
  mode,
  onChange,
}: {
  mode: WriteMode;
  onChange: (mode: WriteMode) => void;
}) {
  return (
    <div className="board-mode" role="group" aria-label="When to write this listing">
      <span>Write</span>
      <button
        type="button"
        className={mode === "now" ? "picked" : ""}
        aria-pressed={mode === "now"}
        onClick={() => onChange("now")}
      >
        Now
      </button>
      <button
        type="button"
        className={mode === "morning" ? "picked" : ""}
        aria-pressed={mode === "morning"}
        onClick={() => onChange("morning")}
      >
        🌙 By morning · half price
      </button>
      <button
        type="button"
        className={mode === "later" ? "picked" : ""}
        aria-pressed={mode === "later"}
        onClick={() => onChange("later")}
      >
        ⏸ Not now
      </button>
      {mode === "morning" && (
        <small>Usually ready within an hour, at most 24 hours.</small>
      )}
      {mode === "later" && (
        <small>Stays here, not written. The Write button skips it until you pick Now or By morning.</small>
      )}
    </div>
  );
}

function MoveSelect({
  photoId,
  currentGroupId,
  groups,
  onMovePhoto,
}: {
  photoId: string;
  currentGroupId: string | "orphans";
  groups: ItemGroup[];
  onMovePhoto: ReviewBoardProps["onMovePhoto"];
}) {
  return (
    <select
      className="move-select"
      value={currentGroupId}
      aria-label="Move photo to a different item"
      onChange={(e) => onMovePhoto(photoId, e.target.value as string)}
      onClick={(e) => e.stopPropagation()}
    >
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
      <option value="orphans">Needs review</option>
    </select>
  );
}

interface DragState {
  draggable?: boolean;
  isCover?: boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnter?: () => void;
  onDragEnd?: () => void;
  onDrop?: () => void;
}

function Thumb({
  photoId,
  groupId,
  groups,
  photoById,
  onMovePhoto,
  drag,
  onOpen,
  onErase,
}: {
  photoId: string;
  groupId: string | "orphans";
  groups: ItemGroup[];
  photoById: ReviewBoardProps["photoById"];
  onMovePhoto: ReviewBoardProps["onMovePhoto"];
  drag?: DragState;
  /** Click on the photo opens it big (Olya, 13 Dec 2026). */
  onOpen?: () => void;
  /** The × that erases a loose photo forever, after a window asks (16 Dec 2026). */
  onErase?: () => void;
}) {
  const photo = photoById(photoId);
  if (!photo) return null;
  const cls = ["board-thumb"];
  if (drag?.draggable) cls.push("draggable");
  if (drag?.dragging) cls.push("dragging");
  if (drag?.dropTarget) cls.push("drop-target");
  return (
    <figure
      className={cls.join(" ")}
      draggable={drag?.draggable || undefined}
      onDragStart={drag?.onDragStart}
      onDragEnter={drag?.onDragEnter}
      onDragOver={drag?.draggable ? (e) => e.preventDefault() : undefined}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
    >
      <div className="board-thumb-img">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.previewUrl}
          alt="Item photo"
          className={onOpen ? "thumb-open" : undefined}
          role={onOpen ? "button" : undefined}
          tabIndex={onOpen ? 0 : undefined}
          title={onOpen ? "Open large" : undefined}
          onClick={onOpen}
          onKeyDown={onOpen ? openOnKey(onOpen) : undefined}
        />
        {drag?.isCover && <span className="thumb-cover-badge">Cover</span>}
        {onErase && (
          <button
            type="button"
            className="thumb-erase"
            aria-label="Стереть фото навсегда"
            title="Стереть навсегда"
            onClick={(e) => {
              e.stopPropagation();
              onErase();
            }}
          >
            ✕
          </button>
        )}
      </div>
      <MoveSelect
        photoId={photoId}
        currentGroupId={groupId}
        groups={groups}
        onMovePhoto={onMovePhoto}
      />
    </figure>
  );
}

// A group's ordered photo strip with drag-to-reorder. Order is the eBay photo
// order (first = cover), so reordering here flows straight through to publish.
function PhotoGrid({
  group,
  groups,
  photoById,
  onMovePhoto,
  onReorderPhoto,
}: {
  group: ItemGroup;
  groups: ItemGroup[];
  photoById: ReviewBoardProps["photoById"];
  onMovePhoto: ReviewBoardProps["onMovePhoto"];
  onReorderPhoto: ReviewBoardProps["onReorderPhoto"];
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const reset = () => {
    setDragIndex(null);
    setOverIndex(null);
  };
  const [big, setBig] = useState<number | null>(null);
  const shown = group.photoIds.map(photoById).filter((p): p is Photo => Boolean(p));

  return (
    <div className="board-thumbs">
      <PhotoViewer photos={shown} index={big} onIndex={setBig} onClose={() => setBig(null)} />
      {group.photoIds.map((pid, i) => (
        <Thumb
          key={pid}
          onOpen={() => {
            const at = shown.findIndex((p) => p.id === pid);
            if (at >= 0) setBig(at);
          }}
          photoId={pid}
          groupId={group.id}
          groups={groups}
          photoById={photoById}
          onMovePhoto={onMovePhoto}
          drag={{
            draggable: group.photoIds.length > 1,
            isCover: i === 0,
            dragging: dragIndex === i,
            dropTarget: overIndex === i && dragIndex !== null && dragIndex !== i,
            onDragStart: (e) => {
              setDragIndex(i);
              e.dataTransfer.effectAllowed = "move";
              // Firefox won't start a drag unless some data is set.
              e.dataTransfer.setData("text/plain", pid);
            },
            onDragEnter: () => setOverIndex(i),
            onDragEnd: reset,
            onDrop: () => {
              if (dragIndex !== null && dragIndex !== i) {
                onReorderPhoto(group.id, dragIndex, i);
              }
              reset();
            },
          }}
        />
      ))}
    </div>
  );
}

export function ReviewBoard({
  groups,
  orphanIds,
  photoById,
  onRename,
  onRenameSku,
  onNotes,
  onMovePhoto,
  onReorderPhoto,
  onDeleteGroup,
  onAddGroup,
  onWriteAll,
  onWriteMode,
  onBack,
  onErasePhotos,
  photoNote,
}: ReviewBoardProps) {
  // The × on a Needs review photo asks first: this one, all, or cancel (Olya, 23 Dec 2026).
  const [erasingPhoto, setErasingPhoto] = useState<string | null>(null);
  // Delete asks Да / Нет first (Olya, 16 Dec 2026: "if I press Delete by mistake").
  const [deleting, setDeleting] = useState<ItemGroup | null>(null);
  // Only photos that show are counted (Olya, 16 Dec 2026: "Needs review (44)"
  // showed no pictures). Photos named but not here yet are said apart.
  const shown = (id: string) => Boolean(photoById(id));
  const totalPhotos =
    groups.reduce((n, g) => n + g.photoIds.filter(shown).length, 0) + orphanIds.filter(shown).length;
  const usableGroups = groups.filter((g) => g.photoIds.length > 0);
  const byMorning = usableGroups.filter((g) => g.writeMode === "morning").length;
  // "Not now" items stay here and are not written (14 Dec 2026).
  const notNow = usableGroups.filter((g) => g.writeMode === "later" && g.status !== "done").length;
  const toWrite = usableGroups.length - notNow;
  const [bigOrphan, setBigOrphan] = useState<number | null>(null);
  const orphanPhotos = orphanIds.map(photoById).filter((p): p is Photo => Boolean(p));
  const orphansNotHere = orphanIds.length - orphanPhotos.length;

  return (
    <section className="panel" aria-labelledby="review-heading">
      <div className="result-head">
        <h3 id="review-heading">
          {groups.length} item{groups.length === 1 ? "" : "s"} found
        </h3>
        <span className="badge">{totalPhotos} photos sorted</span>
      </div>
      <p style={{ marginTop: 0, color: "var(--color-ink-soft)" }}>
        Check the groupings below. Rename an item, drag photos to reorder them
        (the first photo is the eBay cover), or use the menu under any photo to
        move it to another item. Then write all the listings at once.
      </p>

      <div className="board">
        {groups.map((group) => (
          <article className="board-item" key={group.id}>
            <header className="board-item-head">
              <input
                type="text"
                className="board-sku"
                value={group.sku}
                aria-label="Item SKU / bin code"
                placeholder="SKU"
                onChange={(e) => onRenameSku(group.id, e.target.value)}
              />
              <input
                type="text"
                className="board-name"
                value={group.name}
                aria-label="Item name"
                onChange={(e) => onRename(group.id, e.target.value)}
              />
              <button
                type="button"
                className="btn-ghost danger"
                aria-label={`Delete ${group.name}`}
                onClick={() => setDeleting(group)}
              >
                Delete
              </button>
            </header>
            <label className="board-notes">
              <span>Notes</span>
              <textarea
                rows={1}
                value={group.notes ?? ""}
                placeholder="What you know about this item — e.g. copper flower, bronze disc; zipper works"
                onChange={(e) => onNotes(group.id, e.target.value)}
              />
            </label>
            {group.status === "queued" ? (
              <p className="board-mode">
                <span>🌙 Waiting in the cheap queue — it finishes by itself.</span>
              </p>
            ) : (
              <WriteModeChoice
                mode={group.writeMode ?? "now"}
                onChange={(mode) => onWriteMode(group.id, mode)}
              />
            )}
            {group.photoIds.length === 0 ? (
              <p className="board-empty">
                Empty — move photos here using the menu under a photo.
              </p>
            ) : (
              <PhotoGrid
                group={group}
                groups={groups}
                photoById={photoById}
                onMovePhoto={onMovePhoto}
                onReorderPhoto={onReorderPhoto}
              />
            )}
          </article>
        ))}
      </div>

      {orphanIds.length > 0 && (
        <article className="board-item needs-review">
          <header className="board-item-head">
            <strong>⚠️ Needs review ({orphanPhotos.length})</strong>
            <span style={{ fontSize: "0.82rem", color: "var(--color-ink-faint)" }}>
              These didn&rsquo;t clearly belong to one item — assign each below.
            </span>
          </header>
          {photoNote && (
            <p className="hint" role="status">
              {photoNote}
            </p>
          )}
          {orphansNotHere > 0 && (
            <p className="hint photos-missing" role="status">
              {orphansNotHere} more photo{orphansNotHere > 1 ? "s are" : " is"} not on this computer
              yet. The lister is looking for {orphansNotHere > 1 ? "them" : "it"} in the cloud; they
              show here when found.
            </p>
          )}
          <div className="board-thumbs">
            <PhotoViewer
              photos={orphanPhotos}
              index={bigOrphan}
              onIndex={setBigOrphan}
              onClose={() => setBigOrphan(null)}
            />
            {orphanIds.map((pid) => (
              <Thumb
                key={pid}
                onOpen={() => {
                  const at = orphanPhotos.findIndex((p) => p.id === pid);
                  if (at >= 0) setBigOrphan(at);
                }}
                photoId={pid}
                groupId="orphans"
                groups={groups}
                photoById={photoById}
                onMovePhoto={onMovePhoto}
                onErase={onErasePhotos ? () => setErasingPhoto(pid) : undefined}
              />
            ))}
          </div>
        </article>
      )}

      <div className="result-actions">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          ← Back to photos
        </button>
        <button type="button" className="btn btn-ghost" onClick={onAddGroup}>
          ＋ New item
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onWriteAll}
          disabled={toWrite === 0}
        >
          ✍️ Write {toWrite} listing
          {toWrite === 1 ? "" : "s"}
          {byMorning ? ` (${byMorning} by morning)` : ""}
          {notNow ? ` · ${notNow} not now` : ""}
        </button>
      </div>
      {erasingPhoto && onErasePhotos && (
        <PhotoRemoveWindow
          kind="erase"
          count={orphanPhotos.length}
          onOne={() => {
            const id = erasingPhoto;
            setErasingPhoto(null);
            onErasePhotos([id]);
          }}
          onAll={() => {
            setErasingPhoto(null);
            onErasePhotos(orphanPhotos.map((p) => p.id));
          }}
          onCancel={() => setErasingPhoto(null)}
        />
      )}
      {deleting && (
        <ConfirmWindow
          question="Вы точно хотите удалить эту вещь?"
          detail={`«${deleting.name}». Её фото вернутся на первую страницу, в Needs review.`}
          onYes={() => {
            const id = deleting.id;
            setDeleting(null);
            onDeleteGroup(id);
          }}
          onNo={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
