import { lazy, memo, Suspense } from 'react';

const MarkdownRenderer = lazy(() => import('./MarkdownRenderer'));

/** Rendered Markdown. Until the renderer chunk has loaded, the raw text is shown. */
export const Markdown = memo(function Markdown({
  content,
  onLinkClick,
  scrollCode,
}: {
  content: string;
  /** Return true when the link was handled locally; otherwise it opens in a new tab. */
  onLinkClick?: (href: string) => boolean;
  /** Keep code lines unwrapped with horizontal scrolling (for documentation previews). */
  scrollCode?: boolean;
}) {
  return (
    <Suspense fallback={<div className="prose-friday whitespace-pre-wrap">{content}</div>}>
      <MarkdownRenderer content={content} onLinkClick={onLinkClick} scrollCode={scrollCode} />
    </Suspense>
  );
});
