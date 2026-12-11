import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import type { Media } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import { Input } from "@www/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@www/ui/components/popover";
import { Separator } from "@www/ui/components/separator";
import { Tabs, TabsList, TabsTrigger } from "@www/ui/components/tabs";
import { Textarea } from "@www/ui/components/textarea";
import { Toggle } from "@www/ui/components/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { cn } from "@www/ui/lib/utils";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  TextQuote,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  SquareCode,
  Strikethrough,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { MOD } from "@/lib/keys";
import { isImage, useUpload } from "@/lib/upload";

import { MediaPicker } from "./media-picker";

type Mode = "rich" | "markdown";

// Raw HTML is the one thing the rich editor would drop, so those bodies open as Markdown.
// Code is left out, so `Array<string>` in a snippet doesn't count.
const HTML_TAG = /<\/?[a-z][^>]*>/iu;
const CODE = /```[\s\S]*?```|`[^`\n]*`/gu;
const hasRawHtml = (markdown: string) =>
  HTML_TAG.test(markdown.replaceAll(CODE, ""));

const markdownFor = (media: Media, alt: string) =>
  isImage(media)
    ? `![${alt}](${media.url})`
    : `[${media.filename}](${media.url})`;

// Images written as ![](url), outside code, have nothing for screen readers to say.
const IMAGE_WITHOUT_ALT = /!\[\s*\]\(/gu;
const imagesWithoutAlt = (markdown: string) =>
  markdown.replaceAll(CODE, "").match(IMAGE_WITHOUT_ALT)?.length ?? 0;

/** The files in a paste or drop, if any. */
const filesIn = (data: DataTransfer | null) => [...(data?.files ?? [])];

const ToolbarButton = ({
  label,
  shortcut,
  pressed,
  onPress,
  children,
}: {
  label: string;
  shortcut?: string;
  pressed: boolean;
  onPress: () => void;
  children: ReactNode;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Toggle
          size="sm"
          aria-label={label}
          pressed={pressed}
          onPressedChange={onPress}
        />
      }
    >
      {children}
    </TooltipTrigger>
    <TooltipContent>
      {label}
      {shortcut !== undefined && (
        <span className="text-background/60 ml-1.5">{shortcut}</span>
      )}
    </TooltipContent>
  </Tooltip>
);

const LinkButton = ({
  editor,
  active,
}: {
  editor: Editor;
  active: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState("");

  const apply = () => {
    const chain = editor.chain().focus().extendMarkRange("link");
    if (href.trim() === "") {
      chain.unsetLink().run();
    } else {
      chain.setLink({ href: href.trim() }).run();
    }
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setHref(String(editor.getAttributes("link").href ?? ""));
        }
        setOpen(next);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={<Toggle size="sm" aria-label="Link" pressed={active} />}
            />
          }
        >
          <Link2 />
        </TooltipTrigger>
        <TooltipContent>Link</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-80">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            apply();
          }}
        >
          <Input
            aria-label="Link address"
            type="url"
            placeholder="https://"
            value={href}
            autoFocus
            onChange={(event) => {
              setHref(event.target.value);
            }}
          />
          <Button type="submit" size="lg">
            {href.trim() === "" && active ? "Remove" : "Apply"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
};

/** Edits the alt text of the selected image. */
const AltTextButton = ({ editor }: { editor: Editor }) => {
  const [open, setOpen] = useState(false);
  const [alt, setAlt] = useState("");

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setAlt(String(editor.getAttributes("image").alt ?? ""));
        }
        setOpen(next);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Toggle size="sm" aria-label="Alt text" pressed={false} />
              }
            />
          }
        >
          <TextQuote />
        </TooltipTrigger>
        <TooltipContent>Alt text</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-80">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            editor
              .chain()
              .focus()
              .updateAttributes("image", { alt: alt.trim() })
              .run();
            setOpen(false);
          }}
        >
          <Input
            aria-label="Alt text"
            placeholder="What the image shows"
            value={alt}
            autoFocus
            onChange={(event) => {
              setAlt(event.target.value);
            }}
          />
          <Button type="submit" size="lg">
            Apply
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
};

const Toolbar = ({ editor }: { editor: Editor }) => {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      h2: current.isActive("heading", { level: 2 }),
      h3: current.isActive("heading", { level: 3 }),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      blockquote: current.isActive("blockquote"),
      codeBlock: current.isActive("codeBlock"),
      link: current.isActive("link"),
      image: current.isActive("image"),
    }),
  });
  const run = () => editor.chain().focus();

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5 border-b px-1.5 py-1"
    >
      <ToolbarButton
        label="Heading"
        pressed={state.h2}
        onPress={() => {
          run().toggleHeading({ level: 2 }).run();
        }}
      >
        <Heading2 />
      </ToolbarButton>
      <ToolbarButton
        label="Subheading"
        pressed={state.h3}
        onPress={() => {
          run().toggleHeading({ level: 3 }).run();
        }}
      >
        <Heading3 />
      </ToolbarButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolbarButton
        label="Bold"
        shortcut={`${MOD}B`}
        pressed={state.bold}
        onPress={() => {
          run().toggleBold().run();
        }}
      >
        <Bold />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        shortcut={`${MOD}I`}
        pressed={state.italic}
        onPress={() => {
          run().toggleItalic().run();
        }}
      >
        <Italic />
      </ToolbarButton>
      <ToolbarButton
        label="Strikethrough"
        pressed={state.strike}
        onPress={() => {
          run().toggleStrike().run();
        }}
      >
        <Strikethrough />
      </ToolbarButton>
      <ToolbarButton
        label="Inline code"
        shortcut={`${MOD}E`}
        pressed={state.code}
        onPress={() => {
          run().toggleCode().run();
        }}
      >
        <Code />
      </ToolbarButton>
      <LinkButton editor={editor} active={state.link} />
      {state.image && <AltTextButton editor={editor} />}
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolbarButton
        label="Bulleted list"
        pressed={state.bulletList}
        onPress={() => {
          run().toggleBulletList().run();
        }}
      >
        <List />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        pressed={state.orderedList}
        onPress={() => {
          run().toggleOrderedList().run();
        }}
      >
        <ListOrdered />
      </ToolbarButton>
      <ToolbarButton
        label="Quote"
        pressed={state.blockquote}
        onPress={() => {
          run().toggleBlockquote().run();
        }}
      >
        <Quote />
      </ToolbarButton>
      <ToolbarButton
        label="Code block"
        pressed={state.codeBlock}
        onPress={() => {
          run().toggleCodeBlock().run();
        }}
      >
        <SquareCode />
      </ToolbarButton>
    </div>
  );
};

/**
 * The post body: a Tiptap editor that reads and writes Markdown, with a
 * Markdown tab for anything the rich view can't show, such as raw HTML.
 */
export const RichTextEditor = ({
  id,
  value,
  onChange,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) => {
  const hasHtml = hasRawHtml(value);
  const [mode, setMode] = useState<Mode>(hasHtml ? "markdown" : "rich");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(0);
  const upload = useUpload();
  // The editor's handlers are set once, so they reach the current upload through this.
  const uploadFiles = useRef<((files: File[], at?: number) => void) | null>(
    null
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        underline: false,
        link: { openOnClick: false, autolink: true },
      }),
      // Markdown images sit inside paragraphs, so they're inline here too.
      Image.configure({ inline: true }),
      TableKit,
      Placeholder.configure({ placeholder: "Write the post…" }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      handlePaste: (_view, event) => {
        const files = filesIn(event.clipboardData);
        if (files.length === 0) {
          return false;
        }
        uploadFiles.current?.(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = filesIn(event.dataTransfer);
        if (moved || files.length === 0) {
          return false;
        }
        event.preventDefault();
        const at = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        })?.pos;
        uploadFiles.current?.(files, at);
        return true;
      },
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Body",
        ...(ariaInvalid === true && { "aria-invalid": "true" }),
        ...(ariaDescribedBy !== undefined && {
          "aria-describedby": ariaDescribedBy,
        }),
        class: "prose max-w-none min-h-[60vh] px-6 py-5 focus:outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getMarkdown());
    },
  });

  /** Puts a file in the post: at `at` in the rich view, else where the cursor is. */
  const insert = (media: Media, alt: string, at?: number) => {
    if (mode === "rich") {
      const content = isImage(media)
        ? { type: "image", attrs: { src: media.url, alt } }
        : {
            type: "text",
            text: media.filename,
            marks: [{ type: "link", attrs: { href: media.url } }],
          };
      const chain = editor.chain().focus();
      (at === undefined
        ? chain.insertContent(content)
        : chain.insertContentAt(at, content)
      ).run();
      return;
    }
    // In Markdown, the file goes where the cursor was when it was picked.
    const cursor = textarea.current?.selectionStart ?? value.length;
    const current = textarea.current?.value ?? value;
    onChange(
      `${current.slice(0, cursor)}${markdownFor(media, alt)}${current.slice(cursor)}`
    );
  };

  const uploadAll = (files: File[], at?: number) => {
    setUploading((count) => count + files.length);
    for (const file of files) {
      upload.mutate(file, {
        onSuccess: (media) => {
          insert(media, "", at);
        },
        onSettled: () => {
          setUploading((count) => count - 1);
        },
      });
    }
  };
  useLayoutEffect(() => {
    uploadFiles.current = uploadAll;
  });
  const missingAlt = imagesWithoutAlt(value);

  const switchTo = (next: Mode) => {
    if (next === "rich") {
      // Edits made as Markdown replace the rich document; this isn't a user edit.
      editor.commands.setContent(value, {
        contentType: "markdown",
        emitUpdate: false,
      });
    }
    setMode(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Tabs
          value={mode}
          onValueChange={(next) => {
            switchTo(next === "markdown" ? "markdown" : "rich");
          }}
        >
          <TabsList>
            <TabsTrigger value="rich">Rich text</TabsTrigger>
            <TabsTrigger value="markdown">Markdown</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-3">
          {hasHtml && mode === "markdown" && (
            <p className="text-faint hidden text-xs sm:block">
              Has HTML, which the rich view would drop.
            </p>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setPicking(true);
            }}
          >
            <ImagePlus />
            {uploading > 0 ? `Uploading ${uploading}…` : "Insert file"}
          </Button>
        </div>
      </div>
      <MediaPicker
        open={picking}
        onOpenChange={setPicking}
        onPick={(media, alt) => {
          insert(media, alt);
        }}
      />
      <div
        className={cn(
          "border-input bg-card overflow-hidden rounded-lg border transition-colors",
          "has-focus-visible:border-ring has-focus-visible:ring-ring/50 has-focus-visible:ring-3",
          ariaInvalid === true && "border-destructive",
          mode !== "rich" && "hidden"
        )}
      >
        <Toolbar editor={editor} />
        <EditorContent editor={editor} />
      </div>
      {mode === "markdown" && (
        <Textarea
          ref={textarea}
          id={id}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          value={value}
          spellCheck
          className="min-h-[60vh] px-4 py-3 font-mono leading-relaxed"
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onPaste={(event) => {
            const files = filesIn(event.clipboardData);
            if (files.length > 0) {
              event.preventDefault();
              uploadAll(files);
            }
          }}
          onDrop={(event) => {
            const files = filesIn(event.dataTransfer);
            if (files.length > 0) {
              event.preventDefault();
              uploadAll(files);
            }
          }}
        />
      )}
      {missingAlt > 0 && (
        <p className="text-muted-foreground text-xs">
          {missingAlt === 1
            ? "1 image has no alt text"
            : `${missingAlt} images have no alt text`}
          , so screen readers can’t describe {missingAlt === 1 ? "it" : "them"}.{" "}
          {mode === "rich"
            ? "Select an image and use Alt text in the toolbar."
            : "Write it between the brackets: ![What it shows](…)."}
        </p>
      )}
    </div>
  );
};
