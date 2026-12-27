import { createDragDropManager } from "dnd-core";
import { GripVertical } from "lucide-react";
import { useCallback, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { DndProvider, useDrag, useDrop } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";

// One manager for every list. Given only a backend, DndProvider keeps its manager in a global
// that its effect clears, which StrictMode's extra effect run does in development. The list's
// page then re-renders during a drag, the provider makes a new manager, and the drop never
// reaches `onDrop`, so the new order isn't saved.
const manager = createDragDropManager(HTML5Backend);

/**
 * Wraps a list whose rows use `useSortable`. It lives here, not at the app's root, so react-dnd
 * loads only with the pages that reorder. Lists share one manager, so several can be open at
 * once.
 */
export const SortableList = ({ children }: { children: ReactNode }) => (
  <DndProvider manager={manager}>{children}</DndProvider>
);

interface DragItem {
  index: number;
}

/**
 * Drag-to-reorder for one row of a list, with react-dnd. Rows move while the
 * pointer passes the middle of a neighbor, so the list shows the new order as
 * you drag; `onDrop` fires once, when the drag ends, to save it.
 */
export const useSortable = ({
  type,
  index,
  onMove,
  onDrop,
}: {
  /** Rows only swap with rows of the same type. */
  type: string;
  index: number;
  onMove: (from: number, to: number) => void;
  onDrop?: () => void;
}) => {
  const row = useRef<HTMLElement>(null);

  const [, drop] = useDrop<DragItem>({
    accept: type,
    hover: (item, monitor) => {
      const element = row.current;
      const pointer = monitor.getClientOffset();
      if (!element || !pointer || item.index === index) {
        return;
      }
      const box = element.getBoundingClientRect();
      const middle = (box.bottom - box.top) / 2;
      const offset = pointer.y - box.top;
      // Wait until the pointer is past the middle, so rows don't flicker back and forth.
      if (
        (item.index < index && offset < middle) ||
        (item.index > index && offset > middle)
      ) {
        return;
      }
      onMove(item.index, index);
      item.index = index;
    },
  });

  const [{ isDragging }, drag, preview] = useDrag({
    type,
    item: (): DragItem => ({ index }),
    collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    end: () => onDrop?.(),
  });

  // Callback refs, so react-dnd attaches when the elements mount.
  const rowRef = useCallback(
    (node: HTMLElement | null) => {
      row.current = node;
      drop(preview(node));
    },
    [drop, preview]
  );
  const handleRef = useCallback(
    (node: HTMLButtonElement | null) => {
      drag(node);
    },
    [drag]
  );

  return { row: rowRef, handle: handleRef, isDragging };
};

/**
 * The grip that starts a drag. With the keyboard, focus it and press the up or
 * down arrow to move the row.
 */
export const DragHandle = ({
  ref,
  label,
  index,
  count,
  onMove,
  onDrop,
}: {
  ref: React.Ref<HTMLButtonElement>;
  label: string;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  onDrop?: () => void;
}) => {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const to = by === undefined ? -1 : index + by;
    if (to < 0 || to >= count) {
      return;
    }
    event.preventDefault();
    onMove(index, to);
    onDrop?.();
    // The row re-renders in its new place; keep focus on its handle.
    const button = event.currentTarget;
    requestAnimationFrame(() => {
      button.focus();
    });
  };

  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${label}. Drag, or press the up and down arrows, to reorder.`}
      title="Drag to reorder"
      className="text-faint hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-md transition-colors focus-visible:ring-3 focus-visible:outline-none active:cursor-grabbing pointer-coarse:size-11"
      onKeyDown={onKeyDown}
    >
      <GripVertical aria-hidden className="size-4" />
    </button>
  );
};
