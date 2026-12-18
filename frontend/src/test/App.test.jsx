import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';

const table = vi.hoisted(() => ({ rows: [] }));
vi.mock('../supabaseClient', async (importOriginal) => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  const fake = createFakeSupabase({ getTable: name => (name === 'saved_reels' ? table.rows : undefined) });
  return { ...(await importOriginal()), supabase: fake.client, rowToRecord: (r) => r, __fake: fake };
});

import { __fake as fake } from '../supabaseClient';
import App from '../App';

const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();

beforeEach(() => {
  vi.restoreAllMocks();
  table.rows = [];
  fake.tables = { cluster_jobs: [], worker_status: [{ id: 1, last_seen: minutesAgo(1) }] };
  fake.defaults = { cluster_jobs: () => ({ id: crypto.randomUUID(), status: 'pending', created_at: new Date().toISOString() }) };
  fake.session = { user: { id: 'owner' } };
});

describe('App baseline', () => {
  it('does not reopen a dismissed reel when the source arrives', async () => {
    table.rows = [{ id: 'late', title: 'Late response', status: 'done', extracted_json: {} }];
    render(<App />);
    fireEvent.click(await screen.findByText('Late response'));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await act(() => Promise.resolve());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('picks up the first phone share and updates the open reel when it finishes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<App />);
      await screen.findByText(/Your library is empty/i);
      table.rows = [{ id: 'first', title: 'Phone share', status: 'pending', created_at: minutesAgo(1) }];
      await act(() => vi.advanceTimersByTimeAsync(5000));
      fireEvent.click(screen.getByText('Phone share'));
      table.rows = [{ ...table.rows[0], status: 'done', extracted_json: { core_topic: 'Templates' },
        post_caption: 'Download https://example.org/free' }];
      await act(() => vi.advanceTimersByTimeAsync(5000));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByRole('heading', { name: 'Templates' })).toBeInTheDocument();
      expect(dialog.getByRole('link', { name: /example.org/ })).toHaveAttribute('href', 'https://example.org/free');
    } finally {
      vi.useRealTimers();
    }
  });
  it('separates unsupported posts from failures and waiting jobs', async () => {
    table.rows = ['failed', 'cookies_expired', 'unsupported_format', 'done'].map((status, i) =>
      ({ id: String(i), title: 'Item ' + i, status, extracted_json: {} }));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: '2 failed' }));
    expect(screen.queryByText(/active/i)).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByText('Item 3')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1 unsupported' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('Item 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('returns to page one after deleting the only item on page two', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    table.rows = Array.from({ length: 26 }, (_, i) => ({
      id: String(i), created_at: minutesAgo(i), title: 'Item ' + i, status: 'done', extracted_json: {},
    }));
    render(<App />);
    fireEvent.click(await screen.findByLabelText('Next page'));
    fireEvent.click(screen.getByTitle('Delete reel'));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(25));
    expect(screen.getByText('Item 0')).toBeInTheDocument();
  });

  it('opens the source for an existing URL and keeps checked steps after reload', async () => {
    const url = 'https://www.instagram.com/reel/AAA/';
    table.rows = [{ id: 'a', url, title: 'Video by creator', status: 'done', post_caption: 'Exact source',
      extracted_json: { core_topic: 'Free templates', action_items: ['Get the file'] } }];
    const { unmount } = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    const input = screen.getByPlaceholderText(/instagram.com/);
    fireEvent.change(input, { target: { value: url } });
    fireEvent.submit(input.closest('form'));
    expect(await screen.findByText('Exact source')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Get the file' }));
    unmount();
    render(<App />);
    fireEvent.click(await screen.findByText('Free templates'));
    await screen.findByText('Exact source');
    expect(screen.getByRole('checkbox', { name: 'Get the file' })).toBeChecked();
  });

  it('renders the header', async () => {
    render(<App />);
    expect(await screen.findByText(/Transcriber/i)).toBeInTheDocument();
    await screen.findByText(/Your library is empty/i);
  });

  it('renders the four ingestion mode tabs', async () => {
    render(<App />);
    expect(screen.queryByText(/Reel URL/i)).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    expect(await screen.findByText(/Reel URL/i)).toBeInTheDocument();
    expect(screen.getByText(/Audio File/i)).toBeInTheDocument();
    expect(screen.getByText(/Transcript Text/i)).toBeInTheDocument();
    expect(screen.getByText(/Bulk Import/i)).toBeInTheDocument();
    await screen.findByText(/Your library is empty/i);
  });

  it('shows the empty state once fetch resolves with no reels', async () => {
    render(<App />);
    await waitFor(() =>
      expect(screen.getByText(/Your library is empty/i)).toBeInTheDocument()
    );
  });

  it('queues a pasted URL and opens it as queued', async () => {
    render(<App />);
    await screen.findByText(/Your library is empty/i);

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const input = screen.getByPlaceholderText(/instagram\.com\/reel/i);
    fireEvent.change(input, { target: { value: 'https://www.instagram.com/reel/QUEUED1/?igsh=1' } });
    fireEvent.submit(input.closest('form'));

    expect(within(await screen.findByRole('dialog')).getByText('Queued')).toBeInTheDocument();
    expect(screen.getAllByText('Queued')).toHaveLength(2);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toMatchObject({ url: 'https://www.instagram.com/reel/QUEUED1/', status: 'pending', source: 'dashboard' });
  });

  it('opens an already-saved URL instead of queuing it again', async () => {
    table.rows = [{ id: 'q1', url: 'https://www.instagram.com/reel/QUEUED1/', status: 'pending', extracted_json: {}, created_at: minutesAgo(3) }];
    render(<App />);
    await screen.findByText('Queued');

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const input = screen.getByPlaceholderText(/instagram\.com\/reel/i);
    fireEvent.change(input, { target: { value: 'https://www.instagram.com/reel/QUEUED1/' } });
    fireEvent.submit(input.closest('form'));

    expect(within(await screen.findByRole('dialog')).getByText('Queued')).toBeInTheDocument();
    expect(table.rows).toHaveLength(1);
  });

  it('retries a failed reel from the card', async () => {
    table.rows = [{ id: 'f1', title: 'Broken reel', url: 'https://www.instagram.com/reel/F1/', status: 'cookies_expired', error: '403', attempt_count: 3, extracted_json: {}, created_at: minutesAgo(5) }];
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: '1 failed' }));
    fireEvent.click(await screen.findByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(table.rows[0]).toMatchObject({ status: 'pending', attempt_count: 0, error: null }));
    expect(await screen.findByText('Queued')).toBeInTheDocument();
  });

  it('deletes a reel', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    table.rows = [{ id: 'd1', title: 'Doomed reel', url: 'https://www.instagram.com/reel/D1/', status: 'done', extracted_json: { core_topic: 'x' }, created_at: minutesAgo(5) }];
    render(<App />);
    fireEvent.click(await screen.findByTitle('Delete reel'));
    await waitFor(() => expect(screen.queryByText('Doomed reel')).toBeNull());
    expect(table.rows).toHaveLength(0);
  });

  it('recompute shows Queued, then refreshes when the job is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    table.rows = [{ id: 'r1', title: 'Some reel', url: 'https://www.instagram.com/reel/R1/', status: 'done', cluster: null, extracted_json: { core_topic: 'x' }, created_at: minutesAgo(5) }];
    try {
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Recompute clusters' }));
      expect(await screen.findByRole('button', { name: 'Queued…' })).toBeDisabled();
      expect(fake.tables.cluster_jobs).toHaveLength(1);

      Object.assign(fake.tables.cluster_jobs[0], { status: 'done', assigned: 1 });
      table.rows[0].cluster = 'Fresh Cluster';
      await act(() => vi.advanceTimersByTimeAsync(3000));

      expect(await screen.findByRole('button', { name: 'Recompute clusters' })).toBeEnabled();
      expect(await screen.findByRole('option', { name: /Fresh Cluster/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the worker banner when the worker is stale and something is queued', async () => {
    fake.tables.worker_status = [{ id: 1, last_seen: minutesAgo(120) }];
    table.rows = [{ id: 'p1', url: 'https://www.instagram.com/reel/P1/', status: 'pending', extracted_json: {}, created_at: minutesAgo(1) }];
    render(<App />);
    expect(await screen.findByText(/Your PC worker last ran 2 hours ago/)).toBeInTheDocument();
  });

  it('hides the worker banner when the worker ran a minute ago', async () => {
    table.rows = [{ id: 'p1', url: 'https://www.instagram.com/reel/P1/', status: 'pending', extracted_json: {}, created_at: minutesAgo(1) }];
    render(<App />);
    await screen.findByText('Queued');
    await waitFor(() => expect(screen.getByText(/WORKER RAN 1 MINUTE AGO/i)).toBeInTheDocument());
    expect(screen.queryByText(/Your PC worker/)).toBeNull();
  });

  it('polls for new reels, fills in queued ones, and drops queued ones deleted elsewhere', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const row = (id, title, status, day) => ({
      id, title, status, url: `https://www.instagram.com/reel/${id}/`, cluster: 'Unclustered',
      created_at: new Date(Date.UTC(2026, 5, day)).toISOString(),
      extracted_json: status === 'done' ? { core_topic: `${title} topic`, key_takeaway: '', action_items: [], tools_or_resources: [] } : {},
    });
    table.rows = [row('old', 'Old reel', 'done', 1), row('queued', null, 'pending', 2), row('gone', null, 'pending', 3)];
    try {
      render(<App />);
      await screen.findByText('Old reel');

      table.rows = [row('old', 'Old reel', 'done', 1), row('queued', 'Finished reel', 'done', 2), row('new', 'Shared from phone', 'pending', 4)];
      await act(() => vi.advanceTimersByTimeAsync(5000));

      expect(await screen.findByText('Finished reel')).toBeInTheDocument();
      expect(screen.getByText('Shared from phone')).toBeInTheDocument();
      expect(screen.getAllByText('Queued')).toHaveLength(1);  // only 'new'; 'gone' was dropped
    } finally {
      vi.useRealTimers();
    }
  });

  it('paginates reels list to 25 items and updates page on clicking Next/Prev', async () => {
    // Generate 30 mock reels
    const mockReels = Array.from({ length: 30 }, (_, i) => ({
      id: `reel_${i}`,
      title: `Reel Title ${i}`,
      url: `https://instagram.com/reel/abc_${i}/`,
      extracted_json: {
        core_topic: `Topic ${i}`,
        key_takeaway: `Takeaway ${i}`,
        action_items: [`Action ${i}`],
        tools_or_resources: [`Tool ${i}`]
      },
      created_at: new Date(2026, 5, 20 - i).toISOString(),
      cluster: 'Unclustered',
      status: 'done'
    }));
    table.rows = mockReels;

    render(<App />);

    // Wait for the reels to load and check that the first 25 titles are present
    await screen.findByText('Reel Title 0');
    expect(screen.getByText('Reel Title 24')).toBeInTheDocument();
    
    // The 26th title should NOT be present on page 1
    expect(screen.queryByText('Reel Title 25')).toBeNull();

    // Check pagination info
    expect(screen.getByText((content, node) => node.textContent === 'Showing 1–25 of 30 Reels')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    // Click 'Next' button
    const nextBtn = screen.getByRole('button', { name: /Next page/i });
    fireEvent.click(nextBtn);

    // Now Reel Title 25 (the 26th item) should be visible, but Reel Title 0 should be gone
    await screen.findByText('Reel Title 25');
    expect(screen.queryByText('Reel Title 0')).toBeNull();
    expect(screen.getByText((content, node) => node.textContent === 'Showing 26–30 of 30 Reels')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();

    // Click 'Prev' button
    const prevBtn = screen.getByRole('button', { name: /Previous page/i });
    fireEvent.click(prevBtn);

    // Page 1 items should be back
    await screen.findByText('Reel Title 0');
    expect(screen.queryByText('Reel Title 25')).toBeNull();
  });
});
