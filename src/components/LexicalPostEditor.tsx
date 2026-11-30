'use client';

import { CodeHighlightNode, CodeNode } from '@lexical/code';
import { HashtagNode } from '@lexical/hashtag';
import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { AutoLinkNode, LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  TRANSFORMERS,
} from '@lexical/markdown';
import { AutoLinkPlugin, createLinkMatcherWithRegExp } from '@lexical/react/LexicalAutoLinkPlugin';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HashtagPlugin } from '@lexical/react/LexicalHashtagPlugin';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import {
  $createTextNode,
  $getRoot,
  $getSelection,
  $insertNodes,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_LOW,
  PASTE_COMMAND,
  type EditorState,
  type LexicalEditor,
} from 'lexical';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';

const URL_REGEX =
  /((https?:\/\/(www\.)?)|(www\.))[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/;
const EMAIL_REGEX =
  /(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))/;

const MATCHERS = [
  createLinkMatcherWithRegExp(URL_REGEX, (text) =>
    text.startsWith('http') ? text : `https://${text}`
  ),
  createLinkMatcherWithRegExp(EMAIL_REGEX, (text) => `mailto:${text}`),
];

function looksLikeMarkdownText(text: string): boolean {
  if (!text || text.trim().length < 3) return false;
  return (
    /^#{1,6}\s+\S/m.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /__[^_\n]+__/.test(text) ||
    /```[\s\S]*```/.test(text) ||
    /`[^`\n]+`/.test(text) ||
    /\[[^\]]+\]\([^)]+\)/.test(text) ||
    /^>\s+\S/m.test(text) ||
    /^(?:[-*+]|\d+\.)\s+\S/m.test(text) ||
    /^\|.+\|$/m.test(text)
  );
}

export interface LexicalPostEditorHandle {
  focus: () => void;
  insertMention: (handle: string) => void;
}

interface LexicalPostEditorProps {
  placeholder: string;
  initialContent?: string;
  initialIsHtml?: boolean;
  hydrationKey?: string | number;
  onChange: (payload: {
    html: string;
    plainText: string;
    markdown: string;
  }) => void;
  onMentionQueryChange?: (query: string | null) => void;
}

function EditorBridgePlugin({
  editorRefOut,
  initialContent,
  initialIsHtml,
  hydrationKey,
  onMentionQueryChange,
}: {
  editorRefOut: React.MutableRefObject<LexicalEditor | null>;
  initialContent?: string;
  initialIsHtml?: boolean;
  hydrationKey?: string | number;
  onMentionQueryChange?: (query: string | null) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const lastHydrationKeyRef = useRef<string | number | undefined>(undefined);

  useEffect(() => {
    editorRefOut.current = editor;
  }, [editor, editorRefOut]);

  // Hydrate initial content when reset or editing an existing post
  useEffect(() => {
    if (lastHydrationKeyRef.current === hydrationKey) return;
    lastHydrationKeyRef.current = hydrationKey;

    editor.update(() => {
      const root = $getRoot();
      root.clear();
      const raw = (initialContent || '').trim();
      if (!raw) return;

      if (initialIsHtml) {
        const parser = new DOMParser();
        const dom = parser.parseFromString(raw, 'text/html');
        const nodes = $generateNodesFromDOM(editor, dom);
        if (nodes.length > 0) {
          root.append(...nodes);
        }
      } else if (looksLikeMarkdownText(raw)) {
        $convertFromMarkdownString(raw, TRANSFORMERS);
      } else {
        const lines = raw.split('\n');
        for (const line of lines) {
          const parser = new DOMParser();
          const dom = parser.parseFromString(`<p>${line}</p>`, 'text/html');
          const nodes = $generateNodesFromDOM(editor, dom);
          if (nodes.length > 0) {
            root.append(...nodes);
          }
        }
      }
    });
  }, [editor, hydrationKey, initialContent, initialIsHtml]);

  // Convert pasted Markdown automatically into rich Lexical nodes
  useEffect(() => {
    return editor.registerCommand(
      PASTE_COMMAND,
      (event: ClipboardEvent) => {
        const clipboardData = event.clipboardData;
        if (!clipboardData) return false;
        const html = clipboardData.getData('text/html');
        const text = clipboardData.getData('text/plain');
        if (!html && text && looksLikeMarkdownText(text)) {
          event.preventDefault();
          editor.update(() => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection)) return;
            if (
              $getRoot().getTextContent().trim().length === 0 &&
              selection.isCollapsed()
            ) {
              $convertFromMarkdownString(text, TRANSFORMERS);
            } else {
              const lines = text.split('\n');
              const nodesToInsert = lines.map((line) => $createTextNode(line));
              $insertNodes(nodesToInsert);
            }
          });
          return true;
        }
        return false;
      },
      COMMAND_PRIORITY_LOW
    );
  }, [editor]);

  // Track @mention query at cursor
  useEffect(() => {
    if (!onMentionQueryChange) return;
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          onMentionQueryChange(null);
          return;
        }
        const anchorNode = selection.anchor.getNode();
        if (!$isTextNode(anchorNode)) {
          onMentionQueryChange(null);
          return;
        }
        const textBefore = anchorNode
          .getTextContent()
          .slice(0, selection.anchor.offset);
        const match = textBefore.match(/(?:^|\s)@([a-zA-Z0-9_-]{0,24})$/);
        onMentionQueryChange(match ? match[1] : null);
      });
    });
  }, [editor, onMentionQueryChange]);

  return null;
}

const LexicalPostEditor = forwardRef<LexicalPostEditorHandle, LexicalPostEditorProps>(
  function LexicalPostEditor(
    {
      placeholder,
      initialContent = '',
      initialIsHtml = false,
      hydrationKey = 'default',
      onChange,
      onMentionQueryChange,
    },
    ref
  ) {
    const editorRef = useRef<LexicalEditor | null>(null);

    useImperativeHandle(ref, () => ({
      focus: () => {
        editorRef.current?.focus();
      },
      insertMention: (handle: string) => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;
          const anchorNode = selection.anchor.getNode();
          if (!$isTextNode(anchorNode)) return;
          const fullText = anchorNode.getTextContent();
          const offset = selection.anchor.offset;
          const before = fullText.slice(0, offset);
          const after = fullText.slice(offset);
          const replaced = before.replace(/@([a-zA-Z0-9_-]{0,24})$/, `@${handle} `);
          anchorNode.setTextContent(replaced + after);
          anchorNode.select(replaced.length, replaced.length);
        });
        editor.focus();
      },
    }));

    const initialConfig = useMemo(
      () => ({
        namespace: 'BlozeePostComposer',
        theme: {
          paragraph: 'mb-1.5 last:mb-0',
          heading: {
            h1: 'text-xl font-bold text-stone-950 dark:text-stone-50 mb-2',
            h2: 'text-lg font-bold text-stone-950 dark:text-stone-50 mb-1.5',
            h3: 'text-base font-semibold text-stone-950 dark:text-stone-50 mb-1',
          },
          list: {
            ul: 'list-disc pl-5 mb-2 space-y-0.5',
            ol: 'list-decimal pl-5 mb-2 space-y-0.5',
          },
          quote:
            'border-l-2 border-[#9a3412] dark:border-[#ea8c55] pl-3 italic text-stone-700 dark:text-stone-300 my-2',
          code: 'block rounded-lg bg-stone-100 dark:bg-[#101216] p-3 font-mono text-xs my-2 overflow-x-auto',
          hashtag: 'font-bold text-stone-950 dark:text-white',
          link: 'text-[#9a3412] dark:text-[#ea8c55] underline underline-offset-2',
          text: {
            bold: 'font-bold',
            italic: 'italic',
            underline: 'underline',
            strikethrough: 'line-through',
            code: 'font-mono text-[13px] px-1 py-0.5 rounded bg-stone-100 dark:bg-stone-800',
          },
        },
        nodes: [
          HeadingNode,
          QuoteNode,
          ListNode,
          ListItemNode,
          CodeNode,
          CodeHighlightNode,
          LinkNode,
          AutoLinkNode,
          HashtagNode,
        ],
        onError: (error: Error) => {
          console.error('Lexical editor error:', error);
        },
      }),
      []
    );

    const handleLexicalChange = (
      editorState: EditorState,
      editor: LexicalEditor
    ) => {
      editorState.read(() => {
        const plainText = $getRoot().getTextContent();
        const html = $generateHtmlFromNodes(editor, null);
        const markdown = $convertToMarkdownString(TRANSFORMERS);
        onChange({ html, plainText, markdown });
      });
    };

    return (
      <LexicalComposer initialConfig={initialConfig}>
        <div className="relative min-h-12 max-h-72 overflow-y-auto">
          <RichTextPlugin
            contentEditable={
              <ContentEditable className="min-h-12 text-base leading-6 text-stone-950 dark:text-stone-50 outline-none focus:outline-none break-words" />
            }
            placeholder={
              <div className="pointer-events-none absolute top-0 left-0 text-base leading-6 text-stone-400 dark:text-stone-500 select-none">
                {placeholder}
              </div>
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
          <HistoryPlugin />
          <ListPlugin />
          <LinkPlugin />
          <AutoLinkPlugin matchers={MATCHERS} />
          <HashtagPlugin />
          <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
          <OnChangePlugin onChange={handleLexicalChange} ignoreSelectionChange />
          <EditorBridgePlugin
            editorRefOut={editorRef}
            initialContent={initialContent}
            initialIsHtml={initialIsHtml}
            hydrationKey={hydrationKey}
            onMentionQueryChange={onMentionQueryChange}
          />
        </div>
      </LexicalComposer>
    );
  }
);

export default LexicalPostEditor;
