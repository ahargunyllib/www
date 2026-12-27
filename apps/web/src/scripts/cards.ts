// Cards that open next to a word. Hovering peeks at one, and clicking or tapping keeps it open
// until the next click, a click elsewhere, or Escape. The popover attribute handles closing and
// the top layer; this opens the cards and puts them next to their word.
//
// The words are spans with role="button", because a <button> can't break across lines like the
// text around it.

// Long enough that a pointer passing over a word doesn't open its card.
const OPEN_DELAY = 150;
// Once a card has been open, the next one opens almost at once, until this long after it closes.
const WARM_TIME = 300;
const WARM_DELAY = 50;
// Long enough to move the pointer from the word into its card.
const CLOSE_DELAY = 200;
const GAP = 8;
// The least space between a card and the edge of the window.
const EDGE = 12;
const MIN_HEIGHT = 160;
// Lines the card's text up with the word, less the card's padding.
const INDENT = 18;

// Shared by every word, so moving to another one cancels the first card's closing and the two
// swap without a gap.
let timer: number | undefined;
let pinned: HTMLElement | undefined;
let closedAt = Number.NEGATIVE_INFINITY;

const after = (delay: number, action: () => void) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(action, delay);
};

const isOpen = (card: HTMLElement) => card.matches(":popover-open");

const openCard = () =>
  document.querySelector<HTMLElement>(".card:popover-open");

const isWarm = () =>
  openCard() !== null || performance.now() - closedAt < WARM_TIME;

const place = (trigger: HTMLElement, card: HTMLElement) => {
  // The page's header is as wide as its text.
  const column = document
    .querySelector("main > header")
    ?.getBoundingClientRect();
  // Words that wrap have a box on each line.
  const lines = [...trigger.getClientRects()];
  const first = lines.at(0);
  const last = lines.at(-1);
  if (!(column && first && last)) {
    return;
  }

  card.style.maxHeight = "";
  card.style.width = "";
  card.style.maxWidth = `${column.width}px`;
  const above = first.top - GAP - EDGE;
  const below =
    document.documentElement.clientHeight - last.bottom - GAP - EDGE;
  // A wider card is shorter, which often saves it from scrolling.
  if (card.offsetHeight > Math.max(above, below)) {
    card.style.width = `${column.width}px`;
  }
  const goesAbove = card.offsetHeight > below && above > below;
  const room = Math.max(goesAbove ? above : below, MIN_HEIGHT);
  if (card.offsetHeight > room) {
    card.style.maxHeight = `${room}px`;
  }
  card.dataset.side = goesAbove ? "top" : "bottom";

  const word = goesAbove ? first : last;
  const top = goesAbove
    ? word.top - GAP - card.offsetHeight
    : word.bottom + GAP;
  const furthest = Math.max(column.left, column.right - card.offsetWidth);
  const left = Math.min(Math.max(word.left - INDENT, column.left), furthest);
  card.style.left = `${left + window.scrollX}px`;
  card.style.top = `${top + window.scrollY}px`;
};

const leave = (event: PointerEvent) => {
  if (event.pointerType === "mouse") {
    after(CLOSE_DELAY, () => {
      const card = openCard();
      if (card !== pinned) {
        card?.hidePopover();
      }
    });
  }
};

const connect = (trigger: HTMLElement, card: HTMLElement) => {
  let wasOpen = false;
  let wasPinned = false;

  const open = (instant: boolean) => {
    if (!isOpen(card)) {
      card.toggleAttribute("data-instant", instant);
      card.showPopover({ source: trigger });
      place(trigger, card);
    }
  };
  const toggle = (instant: boolean) => {
    window.clearTimeout(timer);
    if (wasPinned) {
      card.hidePopover();
      return;
    }
    open(instant || wasOpen || isWarm());
    pinned = card;
  };
  // The browser closes the card on the way to a click, so note how it was before that.
  const remember = () => {
    wasOpen = isOpen(card);
    wasPinned = pinned === card;
  };

  trigger.ariaExpanded = "false";
  card.addEventListener("beforetoggle", (event) => {
    const opening = event.newState === "open";
    trigger.ariaExpanded = String(opening);
    if (!opening) {
      closedAt = performance.now();
      if (pinned === card) {
        pinned = undefined;
      }
    }
  });

  trigger.addEventListener("pointerenter", (event) => {
    // A card kept open by a click stays until it's closed.
    if (event.pointerType === "mouse" && !pinned) {
      // Fading in where another card just was would look like a blink.
      const warm = isWarm();
      after(warm ? WARM_DELAY : OPEN_DELAY, () => {
        open(warm);
      });
    }
  });
  trigger.addEventListener("pointerleave", leave);
  card.addEventListener("pointerenter", () => {
    window.clearTimeout(timer);
  });
  card.addEventListener("pointerleave", leave);

  trigger.addEventListener("pointerdown", remember);
  trigger.addEventListener("click", (event) => {
    // Screen readers can click without a pointer.
    if (event.detail === 0) {
      remember();
    }
    toggle(false);
  });
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) {
        remember();
        toggle(true);
      }
    }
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

for (const trigger of document.querySelectorAll<HTMLElement>(".card-trigger")) {
  const card = document.querySelector<HTMLElement>(
    `#${trigger.getAttribute("aria-controls")}`
  );
  if (card) {
    connect(trigger, card);
  }
}
