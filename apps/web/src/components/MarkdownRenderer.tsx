import { Check, Copy } from 'lucide-react';
import { useRef, useState, type ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { cn } from '../lib/cn';

function CodeBlock({
  wrap = true,
  children,
  node: _node,
  ...props
}: ComponentProps<'pre'> & { wrap?: boolean; node?: unknown }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ref.current?.textContent ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? 'Copied' : 'Copy code'}
        className="absolute right-2 top-2 rounded-md border border-zinc-700 bg-zinc-800/90 p-1.5 text-zinc-300 opacity-0 transition-opacity hover:text-white focus:opacity-100 group-hover:opacity-100"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
      <pre
        {...props}
        ref={ref}
        className={cn(
          'rounded-lg border border-zinc-800 bg-zinc-900 p-3 font-mono text-[0.82rem] leading-snug',
          wrap ? 'whitespace-pre-wrap' : 'overflow-x-auto whitespace-pre',
        )}
      >
        {children}
      </pre>
    </div>
  );
}

/** Minimal hast shape for the small rehype plugin below. */
interface HastNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
  value?: string;
}

const HTML_ANCHOR_OPEN = /^<a\s+(?:id|name)="([^"]+)"\s*>$/i;
const HTML_ANCHOR_EMPTY = /^<a\s+(?:id|name)="([^"]+)"\s*><\/a>$/i;
const HTML_ANCHOR_CLOSE = /^<\/a>$/i;

function textOf(node: HastNode): string {
  return node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join('');
}

function slug(text: string): string {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s+/g, '-') || 'section'
  );
}

/**
 * Gives headings GitHub-style ids and turns bare inline anchor tags (`<a id="…"></a>`) into empty
 * anchors, so in-document links work without rendering arbitrary raw HTML. Other raw HTML stays
 * escaped, as before.
 */
function rehypeAnchors() {
  return (tree: unknown) => {
    const used = new Set<string>();
    const visit = (node: HastNode) => {
      if (node.children) {
        const children: HastNode[] = [];
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i]!;
          if (child.type === 'raw' && child.value) {
            const empty = HTML_ANCHOR_EMPTY.exec(child.value);
            const open = empty ? null : HTML_ANCHOR_OPEN.exec(child.value);
            const close = open ? node.children[i + 1] : undefined;
            if (
              empty ||
              (open && close?.type === 'raw' && HTML_ANCHOR_CLOSE.test(close.value ?? ''))
            ) {
              const id = (empty ?? open)![1]!;
              used.add(id);
              children.push({ type: 'element', tagName: 'a', properties: { id }, children: [] });
              if (open) i++;
              continue;
            }
          }
          visit(child);
          children.push(child);
        }
        node.children = children;
      }
      if (node.type === 'element' && node.tagName && /^h[1-6]$/.test(node.tagName)) {
        node.properties ??= {};
        if (!node.properties.id) {
          const base = slug(textOf(node));
          let id = base;
          for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
          node.properties.id = id;
        }
        used.add(String(node.properties.id));
      }
    };
    visit(tree as HastNode);
  };
}

/**
 * Renders Markdown. Raw HTML is escaped except for anchor-only tags used by docs cross-references.
 * Loaded on demand through ./Markdown, because the parser and syntax highlighter are most of the
 * bundle.
 */
export default function MarkdownRenderer({
  content,
  onLinkClick,
  scrollCode = false,
}: {
  content: string;
  /** Return true when the link was handled locally; otherwise it opens in a new tab. */
  onLinkClick?: (href: string) => boolean;
  /** Keep code lines unwrapped with horizontal scrolling (for documentation previews). */
  scrollCode?: boolean;
}) {
  return (
    <div className="prose-friday">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }], rehypeAnchors]}
        components={{
          pre: (props) => <CodeBlock {...props} wrap={!scrollCode} />,
          a: ({ href, children, node: _node, ...props }) => {
            const localAnchor = !!onLinkClick && !!href?.startsWith('#');
            return (
              <a
                {...props}
                href={href}
                {...(href
                  ? {
                      target: localAnchor ? undefined : '_blank',
                      rel: localAnchor ? undefined : 'noreferrer noopener',
                    }
                  : {})}
                onClick={(event) => {
                  if (href && onLinkClick?.(href)) event.preventDefault();
                }}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
