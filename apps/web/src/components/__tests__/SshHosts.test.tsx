import type { SshHostDto } from '@friday/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api';
import { DevopsSettings } from '../DevopsSettings';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const host: SshHostDto = {
  id: 'h1',
  name: 'web-staging',
  hostname: '203.0.113.5',
  port: 22,
  username: 'deploy',
  identityFile: null,
  environment: 'staging',
  trustedFingerprints: ['SHA256:abc'],
  createdAt: '',
};

describe('SSH hosts in Settings', () => {
  it('untrusts a trusted host key after confirmation', async () => {
    vi.spyOn(api, 'sshHosts').mockResolvedValue({ hosts: [host] });
    vi.spyOn(api, 'logSources').mockResolvedValue({ sources: [] });
    const untrust = vi
      .spyOn(api, 'untrustSshHost')
      .mockResolvedValue({ ...host, trustedFingerprints: [] });
    render(<DevopsSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Untrust key' }));
    const ask = await screen.findByRole('alertdialog', { name: "Untrust web-staging's host key?" });
    fireEvent.click(within(ask).getByRole('button', { name: 'Untrust' }));
    await waitFor(() => expect(untrust).toHaveBeenCalledWith('h1'));
  });
});
