import { useEffect } from "react";

// Apart from the menu itself, so the root route can listen for ⌘K without loading cmdk.

/** Opens and closes the menu with ⌘K or Ctrl+K. */
export const useCommandMenuShortcut = (toggle: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggle]);
};
