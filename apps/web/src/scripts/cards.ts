// Cards that open next to a word. Hovering peeks at one, and clicking or tapping keeps it open
// until the next click, a click elsewhere, or Escape. The popover attribute handles closing, the
// top layer, and keyboard order; this adds the hover and the position.

const OPEN_DELAY = 90;
// Long enough to move the pointer from the word into its card.
const CLOSE_DELAY = 200;
const GAP = 8;
// Lines the card's text up with the word, less the card's padding.
const INDENT = 18;

const isOpen = (card: HTMLElement) => card.matches(":popover-open");

const place = (trigger: HTMLElement, card: HTMLElement) => {
  // The page's header is as wide as its text.
  const column = document
    .querySelector("main > header")
    ?.getBoundingClientRect();
  if (!column) {
    return;
  }
  const word = trigger.getBoundingClientRect();
  const furthest = Math.max(column.left, column.right - card.offsetWidth);
  const left = Math.min(Math.max(word.left - INDENT, column.left), furthest);
  card.style.left = `${left + window.scrollX}px`;
  card.style.top = `${word.bottom + window.scrollY + GAP}px`;
};

const connect = (trigger: HTMLButtonElement, card: HTMLElement) => {
  let timer: number | undefined;
  let pinned = false;

  const open = () => {
    if (!isOpen(card)) {
      card.showPopover({ source: trigger });
      place(trigger, card);
    }
  };
  const after = (delay: number, action: () => void) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(action, delay);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      after(CLOSE_DELAY, () => {
        if (!pinned && isOpen(card)) {
          card.hidePopover();
        }
      });
    }
  };

  card.dataset.placed = "";
  trigger.ariaExpanded = "false";
  card.addEventListener("beforetoggle", (event) => {
    const opening = event.newState === "open";
    trigger.ariaExpanded = String(opening);
    pinned &&= opening;
  });

  trigger.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") {
      after(OPEN_DELAY, open);
    }
  });
  trigger.addEventListener("pointerleave", leave);
  card.addEventListener("pointerenter", () => {
    window.clearTimeout(timer);
  });
  card.addEventListener("pointerleave", leave);

  trigger.addEventListener("click", (event) => {
    event.preventDefault();
    window.clearTimeout(timer);
    if (pinned) {
      card.hidePopover();
      return;
    }
    open();
    pinned = true;
  });

  // A link to a section of this page leaves the card in the way of it.
  card.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest('a[href^="#"]')
    ) {
      card.hidePopover();
    }
  });

  window.addEventListener("resize", () => {
    if (isOpen(card)) {
      place(trigger, card);
    }
  });
};

for (const trigger of document.querySelectorAll<HTMLButtonElement>(
  ".card-trigger"
)) {
  const card = trigger.popoverTargetElement;
  if (card instanceof HTMLElement) {
    connect(trigger, card);
  }
}
