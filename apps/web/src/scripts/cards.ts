// Cards that open next to a word. Hovering peeks at one, and clicking or tapping keeps it open
// until the next click, a click elsewhere, or Escape. The popover attribute handles closing and
// the top layer; this opens the cards and puts them next to their word.
//
// The words are spans with role="button", because a <button> can't break across lines like the
// text around it.

const OPEN_DELAY = 90;
// Long enough to move the pointer from the word into its card.
const CLOSE_DELAY = 200;
const GAP = 8;
// Lines the card's text up with the word, less the card's padding.
const INDENT = 18;

// Shared by every word, so moving to another one cancels the first card's closing and the two
// swap without a gap.
let timer: number | undefined;
let pinned: HTMLElement | undefined;

const after = (delay: number, action: () => void) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(action, delay);
};

const isOpen = (card: HTMLElement) => card.matches(":popover-open");

const openCard = () =>
  document.querySelector<HTMLElement>(".card:popover-open");

const place = (trigger: HTMLElement, card: HTMLElement) => {
  // The page's header is as wide as its text.
  const column = document
    .querySelector("main > header")
    ?.getBoundingClientRect();
  // Words that wrap have a box on each line. The card goes under the last one.
  const word = [...trigger.getClientRects()].at(-1);
  if (!(column && word)) {
    return;
  }
  const furthest = Math.max(column.left, column.right - card.offsetWidth);
  const left = Math.min(Math.max(word.left - INDENT, column.left), furthest);
  card.style.left = `${left + window.scrollX}px`;
  card.style.top = `${word.bottom + window.scrollY + GAP}px`;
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
  const toggle = () => {
    window.clearTimeout(timer);
    if (wasPinned) {
      card.hidePopover();
      return;
    }
    open(wasOpen);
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
    if (!opening && pinned === card) {
      pinned = undefined;
    }
  });

  trigger.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") {
      after(OPEN_DELAY, () => {
        // Fading in where another card just was would look like a blink.
        open(openCard() !== null);
      });
    }
  });
  trigger.addEventListener("pointerleave", leave);
  card.addEventListener("pointerenter", () => {
    window.clearTimeout(timer);
  });
  card.addEventListener("pointerleave", leave);

  trigger.addEventListener("pointerdown", remember);
  trigger.addEventListener("click", toggle);
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) {
        remember();
        toggle();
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
