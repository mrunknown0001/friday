import type { FileViewDto } from '@friday/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api';
import { FileViewer } from '../SidePanel';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockFile(path: string, content: string, extra: Partial<FileViewDto> = {}) {
  vi.spyOn(api, 'projectFile').mockResolvedValue({
    path,
    size: content.length,
    binary: false,
    tooLarge: false,
    content,
    language: 'markdown',
    ...extra,
  });
}

describe('file viewer', () => {
  it('renders Markdown in preview by default, follows local links, and switches to source', async () => {
    const content = [
      '# Roadmap',
      '',
      '- ✅ <a id="phase-1"></a>**Phase 1** — see [the phase](#phase-1), [security](SECURITY.md) and [notes](my%20notes.md).',
    ].join('\n');
    mockFile('docs/ROADMAP.md', content);
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    const onOpenFile = vi.fn();

    render(
      <FileViewer
        projectId="p1"
        path="docs/ROADMAP.md"
        onClose={vi.fn()}
        onOpenFile={onOpenFile}
      />,
    );

    const heading = await screen.findByRole('heading', { name: 'Roadmap', level: 1 });
    expect(heading.id).toBe('roadmap');
    expect(screen.getByRole('button', { name: 'Preview' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.queryByText(/<a id=/)).toBeNull();
    expect(document.getElementById('phase-1')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'the phase' }));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(onOpenFile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('link', { name: 'security' }));
    expect(onOpenFile).toHaveBeenCalledWith('docs/SECURITY.md', null);
    fireEvent.click(screen.getByRole('link', { name: 'notes' }));
    expect(onOpenFile).toHaveBeenCalledWith('docs/my notes.md', null);

    fireEvent.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.getByRole('button', { name: 'Source' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(document.querySelector('pre')?.textContent).toBe(content);
    expect(screen.queryByRole('heading', { name: 'Roadmap' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByRole('heading', { name: 'Roadmap', level: 1 })).toBeTruthy();

    Element.prototype.scrollIntoView = original;
  });

  it('opens a Markdown file at a line in source and can switch to preview', async () => {
    const content = '# Roadmap\n\nLine three.\n';
    mockFile('docs/ROADMAP.md', content);

    render(<FileViewer projectId="p1" path="docs/ROADMAP.md" line={2} onClose={vi.fn()} />);

    await waitFor(() => expect(document.querySelector('pre')?.textContent).toBe(content));
    expect(screen.getByRole('button', { name: 'Source' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(await screen.findByTestId('line-mark')).toBeTruthy();
    expect(screen.getByText('Line 2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByRole('heading', { name: 'Roadmap', level: 1 })).toBeTruthy();
    expect(screen.queryByTestId('line-mark')).toBeNull();
  });

  it('leaves non-Markdown files as source only', async () => {
    mockFile('src/app.ts', 'export const x = 1;\n', { language: 'typescript' });

    render(<FileViewer projectId="p1" path="src/app.ts" onClose={vi.fn()} />);

    await screen.findByText('export const x = 1;');
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });
});
