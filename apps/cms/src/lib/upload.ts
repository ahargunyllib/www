import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Media } from "@www/contracts";
import { toast } from "sonner";

import { client, errorMessage, orpc } from "./api";

export const isImage = (item: { contentType: string }) =>
  item.contentType.startsWith("image/");

/** An image's pixel size, or nothing for files the browser can't decode, such as most SVGs. */
const sizeOf = async (file: File) => {
  if (!file.type.startsWith("image/")) {
    return {};
  }
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return {};
  }
};

/** Uploads a file with its pixel size, and refreshes the media list. */
export const useUpload = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<Media> =>
      await client.media.upload({ file, ...(await sizeOf(file)) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
    },
    onError: (error, file) => {
      toast.error(`${file.name}: ${errorMessage(error)}`);
    },
  });
};
