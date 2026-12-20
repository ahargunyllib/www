import type { ImageSizes } from "@www/contracts";
import type { HastPluginDefinition } from "satteri";

const MEDIA_PATH = "/media/";

/** The media key (the path after /media/) of an image the api serves, or null for any other. */
const mediaKey = (src: string | undefined) => {
  if (src === undefined || !URL.canParse(src, "https://ahargunyllib.dev")) {
    return null;
  }
  const { pathname } = new URL(src, "https://ahargunyllib.dev");
  return pathname.startsWith(MEDIA_PATH)
    ? decodeURIComponent(pathname.slice(MEDIA_PATH.length))
    : null;
};

/**
 * The stored size of an image the api serves at /media/<key>, whichever host the URL uses.
 * Undefined for any other image, and for files uploaded before sizes were saved.
 */
export const sizeOf = (
  sizes: ImageSizes,
  src: string | undefined
): ImageSizes[string] | undefined => {
  const key = mediaKey(src);
  return key === null ? undefined : sizes[key];
};

/**
 * Sätteri plugin for posts: images uploaded in the CMS get their stored width and height, so
 * the text below them doesn't jump down when they load. An image that sets its own size keeps it.
 */
export const imageSizesPlugin = (
  loadSizes: () => Promise<ImageSizes>
): HastPluginDefinition => {
  let sizes: ImageSizes = {};
  return {
    name: "image-sizes",
    before: async () => {
      sizes = await loadSizes();
    },
    element: {
      filter: ["img"],
      visit(node, ctx) {
        const props = node.properties;
        if (props.width !== undefined || props.height !== undefined) {
          return;
        }
        const size = sizeOf(
          sizes,
          typeof props.src === "string" ? props.src : undefined
        );
        if (size) {
          ctx.setProperty(node, "width", size.width);
          ctx.setProperty(node, "height", size.height);
        }
      },
    },
  };
};
